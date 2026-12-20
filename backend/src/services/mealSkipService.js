/**
 * One-Tap Meal Skip & Subscription Extension Service
 * Baramati Messwala (MessMate) — Asia/Kolkata (IST)
 *
 * Confirmed Business Policy:
 *  - Extension-only skips (policy: 'EXTENSION_ONLY') never generate billing rebates.
 *  - M-LUNCH-ONLY (1-meal plan): 1 eligible Lunch skip = +1 day extension.
 *  - M-FULL-2MEAL (2-meal plan): Lunch only = 0 days, Dinner only = 0 days,
 *    both Lunch AND Dinner on the same IST date = +1 day (recorded once per date).
 *  - Monthly limit: maximum 4 completed extension days per Asia/Kolkata calendar month.
 *    Beyond 4 days, eligible skips are recorded without further endDate extension or rebate.
 *  - Same-day skips: Lunch before 10:00 AM IST, Dinner before 05:00 PM IST -> auto-APPROVED.
 *  - Future-date skips: >= 24 hours advance notice before meal start & within active sub -> PENDING (admin approval).
 */

import prisma from '../config/db.js';
import { getBusinessConfig, checkMealCutoffPassed } from '../utils/businessConfig.js';
import {
  getStartOfDayIST,
  getEndOfDayIST,
  getCurrentHoursMinutesIST,
} from '../utils/timezone.js';
import {
  toISTDateKey,
  addDaysToISTKey,
  formatDateDDMMYYYYIST,
} from '../utils/whatsappReminder.js';

export const MONTHLY_EXTENSION_LIMIT = 4;
export const ADVANCE_NOTICE_HOURS = 24;
export const ADVANCE_NOTICE_MS = ADVANCE_NOTICE_HOURS * 60 * 60 * 1000;
export const EXTENSION_POLICY = 'EXTENSION_ONLY';

// Per-process serialization fallback when running against mock DBs without PostgreSQL advisory locks
const inProcessCustomerLocks = new Map();

async function withCustomerLock(db, customerId, fn) {
  const key = String(customerId || 'global');
  const prev = inProcessCustomerLocks.get(key) || Promise.resolve();
  let releaseCurrent;
  const currentGate = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  inProcessCustomerLocks.set(key, prev.then(() => currentGate));

  await prev;
  try {
    if (typeof db.$transaction === 'function') {
      return await db.$transaction(
        async (tx) => {
          if (typeof tx.$executeRaw === 'function') {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`meal_skip_${key}`}));`;
          } else if (typeof tx.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`meal_skip_${key}`}));`;
          }
          return await fn(tx);
        },
        { maxWait: 10000, timeout: 25000 }
      );
    }
    return await fn(db);
  } finally {
    releaseCurrent();
    if (inProcessCustomerLocks.get(key) === currentGate) {
      inProcessCustomerLocks.delete(key);
    }
  }
}

export class MealSkipError extends Error {
  constructor(message, statusCode = 400, extra = {}) {
    super(message);
    this.name = 'MealSkipError';
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

export function isValidDateKey(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

/**
 * Safely parses MealRequest.adminNotes to distinguish extension-policy skips from legacy rebate skips.
 */
export function parseMealRequestMeta(adminNotes) {
  if (!adminNotes || typeof adminNotes !== 'string') {
    return { policy: 'LEGACY_REBATE', note: adminNotes || null };
  }
  const trimmed = adminNotes.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && parsed.policy === EXTENSION_POLICY) {
        return parsed;
      }
    } catch {
      // Fall through as legacy text note
    }
  }
  return { policy: 'LEGACY_REBATE', note: adminNotes };
}

export function serializeMealRequestMeta(meta) {
  return JSON.stringify({
    policy: EXTENSION_POLICY,
    ...meta,
  });
}

/**
 * Legacy MEAL_SKIP records retain their existing rebate deduction;
 * EXTENSION_ONLY skips (whether 0 or 1 extension days applied) MUST NOT double-credit invoices/balances.
 */
export function isRebateEligibleMealSkip(mealRequest) {
  if (!mealRequest || mealRequest.requestType !== 'MEAL_SKIP') return false;
  return parseMealRequestMeta(mealRequest.adminNotes).policy !== EXTENSION_POLICY;
}

export function getIncludedCanonicalMeals(plan) {
  const raw = Array.isArray(plan?.includedMeals) ? plan.includedMeals : [];
  return raw.filter((m) => m === 'LUNCH' || m === 'DINNER');
}

export function getMealServiceStartTimestampIST(dateKey, mealType, config) {
  const hhmm =
    mealType === 'LUNCH'
      ? config?.lunchStartTime || '12:00'
      : config?.dinnerStartTime || '19:30';
  const normalized = /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : mealType === 'LUNCH' ? '12:00' : '19:30';
  return new Date(`${dateKey}T${normalized}:00.000+05:30`);
}

export function addDaysToISTTimestamp(dateInput, days) {
  const base = new Date(dateInput);
  return new Date(base.getTime() + Number(days || 0) * 24 * 60 * 60 * 1000);
}

function getSkipTargetDateKey(mealRequest) {
  const meta = parseMealRequestMeta(mealRequest?.adminNotes);
  if (meta.targetDate && isValidDateKey(meta.targetDate)) {
    return meta.targetDate;
  }
  return toISTDateKey(mealRequest?.startDate);
}

function doesMealRequestCoverDate(mealRequest, targetDateKey) {
  const meta = parseMealRequestMeta(mealRequest?.adminNotes);
  if (meta.targetDate) {
    return meta.targetDate === targetDateKey;
  }
  const sKey = toISTDateKey(mealRequest?.startDate);
  const eKey = toISTDateKey(mealRequest?.endDate || mealRequest?.startDate);
  return Boolean(sKey && eKey && sKey <= targetDateKey && eKey >= targetDateKey);
}

/**
 * Counts completed extension days granted for a customer within the given YYYY-MM IST month.
 * Deduplicates by extendedDateKey so duplicate/concurrent entries can never count twice.
 */
export async function countMonthlyExtensionDays(tx, customerId, monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return { usedDays: 0, extendedDates: [] };
  }
  const allApprovedSkips = await tx.mealRequest.findMany({
    where: {
      customerId,
      requestType: 'MEAL_SKIP',
      status: 'APPROVED',
    },
    select: {
      id: true,
      startDate: true,
      mealType: true,
      adminNotes: true,
    },
  });

  const extendedDatesSet = new Set();
  for (const row of allApprovedSkips || []) {
    const meta = parseMealRequestMeta(row.adminNotes);
    if (meta.policy !== EXTENSION_POLICY) continue;
    if (Number(meta.extensionDaysApplied || 0) <= 0) continue;
    const extDate = meta.extendedDateKey || meta.targetDate || toISTDateKey(row.startDate);
    const extMonth = meta.extensionMonthKey || (extDate ? extDate.slice(0, 7) : null);
    if (extMonth === monthKey && extDate) {
      extendedDatesSet.add(extDate);
    }
  }

  return {
    usedDays: extendedDatesSet.size,
    extendedDates: Array.from(extendedDatesSet).sort(),
  };
}

/**
 * Evaluates subscription ownership, status, active date window, and plan meal inclusion.
 */
async function validateCustomerAndSubscription(tx, customerId, targetDateKey, mealType) {
  const customer = await tx.customer.findUnique({
    where: { id: customerId },
    include: {
      user: { select: { id: true, isActive: true, role: true } },
      subscriptions: {
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!customer) {
    throw new MealSkipError('Customer profile not found.', 404, { code: 'CUSTOMER_NOT_FOUND' });
  }
  if (customer.user && customer.user.isActive === false) {
    throw new MealSkipError('Customer account is inactive.', 403, { code: 'ACCOUNT_INACTIVE' });
  }
  if (!['ACTIVE', 'APPROVED'].includes(customer.status)) {
    throw new MealSkipError(
      'आपले खाते सध्या सक्रिय नाही त्यामुळे जेवण स्किप करता येणार नाही. (Account is not active.)',
      400,
      { code: 'CUSTOMER_NOT_ACTIVE' }
    );
  }

  const activeSubs = (customer.subscriptions || []).filter((s) => s.status === 'ACTIVE');
  if (activeSubs.length === 0) {
    throw new MealSkipError(
      'कोणतेही सक्रिय सबस्क्रिप्शन उपलब्ध नाही. (No active subscription found.)',
      400,
      { code: 'INACTIVE_SUBSCRIPTION' }
    );
  }

  const dateMatchingSub = activeSubs.find((sub) => {
    const startKey = toISTDateKey(sub.startDate);
    const endKey = toISTDateKey(sub.endDate);
    return Boolean(startKey && endKey && startKey <= targetDateKey && endKey >= targetDateKey);
  });

  if (!dateMatchingSub) {
    throw new MealSkipError(
      'निवडलेली तारीख आपल्या सक्रिय सबस्क्रिप्शन कालावधीबाहेर आहे. (Date is outside your active subscription period.)',
      400,
      { code: 'DATE_OUTSIDE_SUBSCRIPTION' }
    );
  }

  const includedMeals = getIncludedCanonicalMeals(dateMatchingSub.plan);
  if (!includedMeals.includes(mealType)) {
    const planLabel = dateMatchingSub.plan?.name || 'Active Plan';
    const mealLabel = mealType === 'LUNCH' ? 'दुपारचे जेवण (Lunch)' : 'रात्रीचे जेवण (Dinner)';
    throw new MealSkipError(
      `आपल्या प्लॅन (${planLabel}) मध्ये ${mealLabel} समाविष्ट नाही. (Meal not included in plan.)`,
      400,
      { code: 'MEAL_NOT_INCLUDED' }
    );
  }

  return {
    customer,
    subscription: dateMatchingSub,
    includedMeals,
  };
}

/**
 * Checks whether attendance or dabba delivery has already occurred for (customerId, targetDateKey, mealType).
 */
async function ensureNotAttendedAndNotDuplicate(tx, customerId, targetDateKey, mealType, excludeRequestId = null) {
  const [existingAttendance, existingDabba, existingSkips] = await Promise.all([
    tx.attendance.findFirst({
      where: { customerId, date: targetDateKey, mealType },
    }),
    tx.dailyDabba.findFirst({
      where: { customerId, date: targetDateKey, mealType, status: 'GIVEN' },
    }),
    tx.mealRequest.findMany({
      where: {
        customerId,
        requestType: 'MEAL_SKIP',
        status: { in: ['PENDING', 'APPROVED'] },
      },
      select: {
        id: true,
        mealType: true,
        startDate: true,
        endDate: true,
        status: true,
        adminNotes: true,
      },
    }),
  ]);

  if (existingAttendance || existingDabba) {
    throw new MealSkipError(
      'हजेरी आधीच नोंदवली गेली आहे; घेतलेले जेवण स्किप करता येत नाही. (Already attended or delivered meals cannot be skipped.)',
      400,
      { code: 'ALREADY_ATTENDED' }
    );
  }

  const duplicate = (existingSkips || []).find(
    (req) =>
      req.id !== excludeRequestId &&
      (req.mealType === mealType || req.mealType === null) &&
      doesMealRequestCoverDate(req, targetDateKey)
  );

  if (duplicate) {
    throw new MealSkipError(
      `${formatDateDDMMYYYYIST(targetDateKey)} साठी ${
        mealType === 'LUNCH' ? 'दुपारचे जेवण (Lunch)' : 'रात्रीचे जेवण (Dinner)'
      } स्किप विनंती आधीच नोंदवली आहे. (Duplicate skip request rejected.)`,
      409,
      { code: 'DUPLICATE_MEAL_SKIP', existingRequestId: duplicate.id, existingStatus: duplicate.status }
    );
  }
}

/**
 * Applies a 1-day extension transactionally iff:
 *  - Full-day eligibility is met for `targetDateKey` (1 meal on 1-meal plan; BOTH Lunch & Dinner on 2-meal plan on same date)
 *  - `targetDateKey` has not already been extended
 *  - Monthly completed extension days for `targetDateKey`'s IST month < 4
 */
async function applyFullDayExtensionIfEligible({
  tx,
  customerId,
  subscription,
  includedMeals,
  targetDateKey,
  triggeringRequest,
  actorUserId,
  humanNote = null,
}) {
  const monthKey = targetDateKey.slice(0, 7);
  const approvedSkips = await tx.mealRequest.findMany({
    where: {
      customerId,
      requestType: 'MEAL_SKIP',
      status: 'APPROVED',
    },
    select: {
      id: true,
      mealType: true,
      startDate: true,
      endDate: true,
      adminNotes: true,
    },
  });

  const approvedForTargetDate = (approvedSkips || []).filter(
    (r) =>
      parseMealRequestMeta(r.adminNotes).policy === EXTENSION_POLICY &&
      doesMealRequestCoverDate(r, targetDateKey)
  );

  const alreadyExtendedForDate = approvedForTargetDate.some((r) => {
    const m = parseMealRequestMeta(r.adminNotes);
    return (
      m.policy === EXTENSION_POLICY &&
      Number(m.extensionDaysApplied || 0) > 0 &&
      (m.extendedDateKey === targetDateKey || m.targetDate === targetDateKey)
    );
  });

  const coveredMeals = new Set(
    approvedForTargetDate.map((r) => r.mealType).filter((m) => includedMeals.includes(m))
  );
  const isFullDayEligible =
    includedMeals.length > 0 && includedMeals.every((requiredMeal) => coveredMeals.has(requiredMeal));

  const monthlyStats = await countMonthlyExtensionDays(tx, customerId, monthKey);
  const triggerMeta = parseMealRequestMeta(triggeringRequest.adminNotes);

  if (alreadyExtendedForDate) {
    const updatedMeta = serializeMealRequestMeta({
      ...triggerMeta,
      targetDate: targetDateKey,
      extensionMonthKey: monthKey,
      subscriptionId: subscription.id,
      planCode: subscription.plan?.code || '',
      extensionDaysApplied: 0,
      monthlyCapReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
      ...(humanNote !== null ? { note: humanNote } : {}),
    });
    const updatedReq = await tx.mealRequest.update({
      where: { id: triggeringRequest.id },
      data: { adminNotes: updatedMeta },
    });
    return {
      updatedRequest: updatedReq,
      daysExtended: 0,
      extended: false,
      monthlyLimitReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
      extensionsUsedThisMonth: monthlyStats.usedDays,
      monthlyLimit: MONTHLY_EXTENSION_LIMIT,
      newEndDate: subscription.endDate,
      reasonCode: 'ALREADY_EXTENDED_FOR_DATE',
    };
  }

  if (!isFullDayEligible) {
    const updatedMeta = serializeMealRequestMeta({
      ...triggerMeta,
      targetDate: targetDateKey,
      extensionMonthKey: monthKey,
      subscriptionId: subscription.id,
      planCode: subscription.plan?.code || '',
      extensionDaysApplied: 0,
      awaitingSecondMealForDay: includedMeals.length > 1,
      monthlyCapReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
      ...(humanNote !== null ? { note: humanNote } : {}),
    });
    const updatedReq = await tx.mealRequest.update({
      where: { id: triggeringRequest.id },
      data: { adminNotes: updatedMeta },
    });
    return {
      updatedRequest: updatedReq,
      daysExtended: 0,
      extended: false,
      monthlyLimitReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
      extensionsUsedThisMonth: monthlyStats.usedDays,
      monthlyLimit: MONTHLY_EXTENSION_LIMIT,
      newEndDate: subscription.endDate,
      reasonCode: 'PARTIAL_DAY_ON_TWO_MEAL_PLAN',
    };
  }

  if (monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT) {
    const updatedMeta = serializeMealRequestMeta({
      ...triggerMeta,
      targetDate: targetDateKey,
      extensionMonthKey: monthKey,
      subscriptionId: subscription.id,
      planCode: subscription.plan?.code || '',
      extensionDaysApplied: 0,
      monthlyCapReached: true,
      ...(humanNote !== null ? { note: humanNote } : {}),
    });
    const updatedReq = await tx.mealRequest.update({
      where: { id: triggeringRequest.id },
      data: { adminNotes: updatedMeta },
    });
    return {
      updatedRequest: updatedReq,
      daysExtended: 0,
      extended: false,
      monthlyLimitReached: true,
      extensionsUsedThisMonth: monthlyStats.usedDays,
      monthlyLimit: MONTHLY_EXTENSION_LIMIT,
      newEndDate: subscription.endDate,
      reasonCode: 'MONTHLY_EXTENSION_LIMIT_REACHED',
    };
  }

  // Grant +1 full extension day inside transaction
  const previousEndDate = new Date(subscription.endDate);
  const newEndDate = addDaysToISTTimestamp(previousEndDate, 1);
  const prevEndDisplay = formatDateDDMMYYYYIST(previousEndDate);
  const newEndDisplay = formatDateDDMMYYYYIST(newEndDate);
  const noteLine = `[Skip Extension +1d for ${targetDateKey}: ${prevEndDisplay} -> ${newEndDisplay}]`;
  const nextSubNotes = subscription.notes ? `${subscription.notes}\n${noteLine}` : noteLine;

  await tx.subscription.update({
    where: { id: subscription.id },
    data: {
      endDate: newEndDate,
      notes: nextSubNotes,
    },
  });

  const updatedMeta = serializeMealRequestMeta({
    ...triggerMeta,
    targetDate: targetDateKey,
    extendedDateKey: targetDateKey,
    extensionMonthKey: monthKey,
    subscriptionId: subscription.id,
    planCode: subscription.plan?.code || '',
    extensionDaysApplied: 1,
    monthlyCapReached: false,
    previousEndDate: previousEndDate.toISOString(),
    newEndDate: newEndDate.toISOString(),
    ...(humanNote !== null ? { note: humanNote } : {}),
  });

  const updatedReq = await tx.mealRequest.update({
    where: { id: triggeringRequest.id },
    data: { adminNotes: updatedMeta },
  });

  await tx.auditLog.create({
    data: {
      userId: actorUserId || null,
      action: 'EXTEND_SUBSCRIPTION_BY_MEAL_SKIP',
      entity: 'Subscription',
      entityId: subscription.id,
      details: {
        mealRequestId: triggeringRequest.id,
        customerId,
        targetDate: targetDateKey,
        mealType: triggeringRequest.mealType,
        planCode: subscription.plan?.code || null,
        previousEndDate: previousEndDate.toISOString(),
        newEndDate: newEndDate.toISOString(),
        daysExtended: 1,
        monthKey,
        monthlyExtensionsUsedAfter: monthlyStats.usedDays + 1,
      },
    },
  });

  return {
    updatedRequest: updatedReq,
    daysExtended: 1,
    extended: true,
    monthlyLimitReached: false,
    extensionsUsedThisMonth: monthlyStats.usedDays + 1,
    monthlyLimit: MONTHLY_EXTENSION_LIMIT,
    previousEndDate,
    newEndDate,
    reasonCode: 'EXTENDED_ONE_DAY',
  };
}

/**
 * Formats a MealRequest safely for customer and admin UI consumption without leaking raw JSON strings.
 */
export function formatMealRequestForClient(req) {
  const meta = parseMealRequestMeta(req?.adminNotes);
  const targetDate = getSkipTargetDateKey(req);
  return {
    ...req,
    targetDate,
    targetDateDisplay: targetDate ? formatDateDDMMYYYYIST(targetDate) : null,
    policy: meta.policy,
    extensionDaysApplied: Number(meta.extensionDaysApplied || 0),
    monthlyCapReached: Boolean(meta.monthlyCapReached),
    isFutureRequest: Boolean(meta.isFuture),
    humanNote: meta.note || null,
    previousEndDate: meta.previousEndDate || null,
    newEndDate: meta.newEndDate || null,
  };
}

/**
 * Submits a customer meal skip request (same-day before cutoff -> auto-APPROVED, future >= 24h -> PENDING).
 */
export async function submitMealSkipRequest({
  db = prisma,
  customerId,
  actorUserId,
  actorRole = 'CUSTOMER',
  requestedCustomerId = null,
  mealType,
  targetDate = null,
  reason = '',
  referenceNow = new Date(),
  configOverride = null,
}) {
  if (!customerId) {
    throw new MealSkipError('Customer profile not found.', 403, { code: 'CUSTOMER_NOT_FOUND' });
  }

  // Strict ownership check against payload tampering
  if (
    actorRole === 'CUSTOMER' &&
    requestedCustomerId &&
    String(requestedCustomerId) !== String(customerId)
  ) {
    throw new MealSkipError(
      'Access denied. You can only skip meals for your own account.',
      403,
      { code: 'UNAUTHORIZED_CUSTOMER' }
    );
  }

  if (!['LUNCH', 'DINNER'].includes(mealType)) {
    throw new MealSkipError('Invalid meal type (must be LUNCH or DINNER).', 400, {
      code: 'INVALID_MEAL_TYPE',
    });
  }

  const now = referenceNow instanceof Date ? referenceNow : new Date(referenceNow);
  const todayIST = toISTDateKey(now);
  const targetDateKey = targetDate ? String(targetDate).trim() : todayIST;

  if (!isValidDateKey(targetDateKey)) {
    throw new MealSkipError('Invalid meal date format (must be valid YYYY-MM-DD).', 400, {
      code: 'INVALID_DATE',
    });
  }

  if (targetDateKey < todayIST) {
    throw new MealSkipError(
      'मागील तारखेचे जेवण स्किप करता येत नाही. (Past meal dates cannot be skipped.)',
      400,
      { code: 'PAST_DATE_NOT_ALLOWED' }
    );
  }

  const config = configOverride || (await getBusinessConfig());
  const isSameDay = targetDateKey === todayIST;

  if (isSameDay) {
    const cutoffPassed = checkMealCutoffPassed(mealType, config, now);
    if (cutoffPassed) {
      const cutoffTime = mealType === 'LUNCH' ? config.lunchCutoffTime : config.dinnerCutoffTime;
      throw new MealSkipError('Cutoff passed, call the owner', 400, {
        code: 'CUTOFF_PASSED',
        cutoffPassed: true,
        cutoffTime,
      });
    }
  } else {
    const mealStartAt = getMealServiceStartTimestampIST(targetDateKey, mealType, config);
    const msAhead = mealStartAt.getTime() - now.getTime();
    if (msAhead < ADVANCE_NOTICE_MS) {
      throw new MealSkipError(
        'पुढील तारखेसाठी किमान २४ तास आधी जेवण बंद विनंती पाठवणे आवश्यक आहे. (Future-date skips require at least 24 hours advance notice.)',
        400,
        { code: 'NOTICE_PERIOD_INSUFFICIENT', minimumHours: ADVANCE_NOTICE_HOURS }
      );
    }
  }

  const start = getStartOfDayIST(targetDateKey);
  const end = getEndOfDayIST(targetDateKey);
  const monthKey = targetDateKey.slice(0, 7);

  return withCustomerLock(db, customerId, async (tx) => {
    const { subscription, includedMeals } = await validateCustomerAndSubscription(
      tx,
      customerId,
      targetDateKey,
      mealType
    );

    await ensureNotAttendedAndNotDuplicate(tx, customerId, targetDateKey, mealType);

    const initialStatus = isSameDay ? 'APPROVED' : 'PENDING';
    const initialMeta = serializeMealRequestMeta({
      targetDate: targetDateKey,
      extensionMonthKey: monthKey,
      subscriptionId: subscription.id,
      planCode: subscription.plan?.code || '',
      isFuture: !isSameDay,
      extensionDaysApplied: 0,
      monthlyCapReached: false,
      note: null,
    });

    let createdReq = await tx.mealRequest.create({
      data: {
        customerId,
        requestType: 'MEAL_SKIP',
        startDate: start,
        endDate: end,
        mealType,
        reason:
          String(reason || '').trim() ||
          (isSameDay ? 'One-tap meal skip (same-day)' : 'Future meal skip request (24h notice)'),
        status: initialStatus,
        adminNotes: initialMeta,
      },
      include: {
        customer: { select: { id: true, name: true, customerCode: true, phone: true } },
      },
    });

    let extensionOutcome = {
      daysExtended: 0,
      extended: false,
      monthlyLimitReached: false,
      extensionsUsedThisMonth: (await countMonthlyExtensionDays(tx, customerId, monthKey)).usedDays,
      monthlyLimit: MONTHLY_EXTENSION_LIMIT,
      newEndDate: subscription.endDate,
      reasonCode: isSameDay ? 'PENDING_EVALUATION' : 'FUTURE_PENDING_ADMIN_APPROVAL',
    };

    if (initialStatus === 'APPROVED') {
      const outcome = await applyFullDayExtensionIfEligible({
        tx,
        customerId,
        subscription,
        includedMeals,
        targetDateKey,
        triggeringRequest: createdReq,
        actorUserId,
      });
      createdReq = { ...createdReq, ...outcome.updatedRequest };
      extensionOutcome = outcome;
    }

    await tx.auditLog.create({
      data: {
        userId: actorUserId || null,
        action: isSameDay ? 'CUSTOMER_ONE_TAP_MEAL_SKIP' : 'CUSTOMER_FUTURE_MEAL_SKIP_REQUEST',
        entity: 'MealRequest',
        entityId: createdReq.id,
        details: {
          customerId,
          mealType,
          targetDate: targetDateKey,
          status: createdReq.status,
          daysExtended: extensionOutcome.daysExtended,
          monthlyLimitReached: extensionOutcome.monthlyLimitReached,
          extensionsUsedThisMonth: extensionOutcome.extensionsUsedThisMonth,
        },
      },
    });

    const mealLabelEn = mealType === 'LUNCH' ? 'Lunch' : 'Dinner';
    let message;
    if (!isSameDay) {
      message = `${mealLabelEn} skip request for ${formatDateDDMMYYYYIST(
        targetDateKey
      )} submitted for admin approval (Pending).`;
    } else if (extensionOutcome.daysExtended > 0) {
      message = `${mealLabelEn} skipped successfully. Subscription extended by 1 day until ${formatDateDDMMYYYYIST(
        extensionOutcome.newEndDate
      )}.`;
    } else if (extensionOutcome.monthlyLimitReached) {
      message = `${mealLabelEn} skipped successfully. Monthly extension limit (4 of 4 days) reached — no further extension or bill rebate applied.`;
    } else {
      message = `${mealLabelEn} skipped successfully. Full-day extension applies once both Lunch & Dinner on ${formatDateDDMMYYYYIST(
        targetDateKey
      )} are skipped.`;
    }

    return {
      request: formatMealRequestForClient(createdReq),
      statusCode: isSameDay ? 200 : 201,
      message,
      extension: {
        daysExtended: extensionOutcome.daysExtended,
        extended: extensionOutcome.extended,
        monthlyLimitReached: extensionOutcome.monthlyLimitReached,
        extensionsUsedThisMonth: extensionOutcome.extensionsUsedThisMonth,
        monthlyLimit: MONTHLY_EXTENSION_LIMIT,
        subscriptionEndDate: toISTDateKey(extensionOutcome.newEndDate),
        subscriptionEndDateDisplay: formatDateDDMMYYYYIST(extensionOutcome.newEndDate),
        reasonCode: extensionOutcome.reasonCode,
      },
    };
  });
}

/**
 * Admin review (APPROVED / REJECTED) for PENDING MEAL_SKIP requests.
 * Revalidates all eligibility conditions at approval time and is strictly idempotent.
 */
export async function reviewMealSkipRequest({
  db = prisma,
  requestId,
  status,
  adminUserId,
  adminNotes = '',
  referenceNow = new Date(),
}) {
  if (!['APPROVED', 'REJECTED'].includes(status)) {
    throw new MealSkipError('Invalid status (must be APPROVED or REJECTED).', 400, {
      code: 'INVALID_STATUS',
    });
  }

  const initialRow = await db.mealRequest.findUnique({
    where: { id: requestId },
    select: { id: true, customerId: true, requestType: true },
  });

  if (!initialRow) {
    throw new MealSkipError('Meal request not found.', 404, { code: 'REQUEST_NOT_FOUND' });
  }

  const now = referenceNow instanceof Date ? referenceNow : new Date(referenceNow);
  const todayIST = toISTDateKey(now);

  return withCustomerLock(db, initialRow.customerId, async (tx) => {
    const existing = await tx.mealRequest.findUnique({
      where: { id: requestId },
      include: {
        customer: { select: { id: true, name: true, customerCode: true, phone: true } },
      },
    });

    if (!existing) {
      throw new MealSkipError('Meal request not found.', 404, { code: 'REQUEST_NOT_FOUND' });
    }

    const prevMeta = parseMealRequestMeta(existing.adminNotes);
    const targetDateKey = getSkipTargetDateKey(existing);
    const humanNote = String(adminNotes || '').trim() || prevMeta.note || null;

    // Idempotent repeat call on already decided request
    if (existing.status === status) {
      const monthKey = (targetDateKey || todayIST).slice(0, 7);
      const monthlyStats = await countMonthlyExtensionDays(tx, existing.customerId, monthKey);
      return {
        request: formatMealRequestForClient(existing),
        alreadyProcessed: true,
        extension: {
          daysExtended: 0,
          extended: false,
          monthlyLimitReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
          extensionsUsedThisMonth: monthlyStats.usedDays,
          monthlyLimit: MONTHLY_EXTENSION_LIMIT,
        },
        message: `Request is already ${status}.`,
      };
    }

    if (existing.status !== 'PENDING') {
      throw new MealSkipError(
        `Cannot change status from ${existing.status} to ${status}.`,
        409,
        { code: 'INVALID_STATUS_TRANSITION' }
      );
    }

    if (status === 'REJECTED') {
      const rejectedMeta =
        prevMeta.policy === EXTENSION_POLICY
          ? serializeMealRequestMeta({
              ...prevMeta,
              extensionDaysApplied: 0,
              note: humanNote,
            })
          : humanNote;

      const updated = await tx.mealRequest.update({
        where: { id: requestId },
        data: { status: 'REJECTED', adminNotes: rejectedMeta },
        include: {
          customer: { select: { id: true, name: true, customerCode: true, phone: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminUserId || null,
          action: 'MEAL_REQUEST_REJECTED',
          entity: 'MealRequest',
          entityId: requestId,
          details: { status: 'REJECTED', targetDate: targetDateKey, humanNote },
        },
      });

      return {
        request: formatMealRequestForClient(updated),
        alreadyProcessed: false,
        extension: { daysExtended: 0, extended: false },
        message: 'Request marked as REJECTED.',
      };
    }

    // Revalidate ALL eligibility conditions at admin approval time
    if (!targetDateKey || !isValidDateKey(targetDateKey)) {
      throw new MealSkipError('Request has invalid target meal date.', 400, { code: 'INVALID_DATE' });
    }
    if (targetDateKey < todayIST) {
      throw new MealSkipError(
        'मागील तारखेची स्किप विनंती आता मंजूर करता येत नाही. (Past meal date cannot be approved.)',
        400,
        { code: 'PAST_DATE_NOT_ALLOWED' }
      );
    }
    if (!['LUNCH', 'DINNER'].includes(existing.mealType)) {
      throw new MealSkipError('Only LUNCH or DINNER skips can be approved under extension policy.', 400, {
        code: 'INVALID_MEAL_TYPE',
      });
    }

    const { subscription, includedMeals } = await validateCustomerAndSubscription(
      tx,
      existing.customerId,
      targetDateKey,
      existing.mealType
    );

    await ensureNotAttendedAndNotDuplicate(
      tx,
      existing.customerId,
      targetDateKey,
      existing.mealType,
      existing.id
    );

    const approvedMeta = serializeMealRequestMeta({
      ...prevMeta,
      targetDate: targetDateKey,
      extensionMonthKey: targetDateKey.slice(0, 7),
      subscriptionId: subscription.id,
      planCode: subscription.plan?.code || '',
      extensionDaysApplied: 0,
      note: humanNote,
    });

    const approvedRow = await tx.mealRequest.update({
      where: { id: requestId },
      data: {
        status: 'APPROVED',
        adminNotes: approvedMeta,
      },
      include: {
        customer: { select: { id: true, name: true, customerCode: true, phone: true } },
      },
    });

    const outcome = await applyFullDayExtensionIfEligible({
      tx,
      customerId: existing.customerId,
      subscription,
      includedMeals,
      targetDateKey,
      triggeringRequest: approvedRow,
      actorUserId: adminUserId,
      humanNote,
    });

    await tx.auditLog.create({
      data: {
        userId: adminUserId || null,
        action: 'MEAL_REQUEST_APPROVED',
        entity: 'MealRequest',
        entityId: requestId,
        details: {
          status: 'APPROVED',
          targetDate: targetDateKey,
          daysExtended: outcome.daysExtended,
          monthlyLimitReached: outcome.monthlyLimitReached,
          humanNote,
        },
      },
    });

    return {
      request: formatMealRequestForClient({ ...approvedRow, ...outcome.updatedRequest }),
      alreadyProcessed: false,
      extension: {
        daysExtended: outcome.daysExtended,
        extended: outcome.extended,
        monthlyLimitReached: outcome.monthlyLimitReached,
        extensionsUsedThisMonth: outcome.extensionsUsedThisMonth,
        monthlyLimit: MONTHLY_EXTENSION_LIMIT,
        subscriptionEndDate: toISTDateKey(outcome.newEndDate),
        subscriptionEndDateDisplay: formatDateDDMMYYYYIST(outcome.newEndDate),
        reasonCode: outcome.reasonCode,
      },
      message:
        outcome.daysExtended > 0
          ? `Request approved and subscription extended by 1 day until ${formatDateDDMMYYYYIST(outcome.newEndDate)}.`
          : outcome.monthlyLimitReached
          ? 'Request approved. Monthly 4-day extension limit already reached; no further extension applied.'
          : 'Request approved.',
    };
  });
}

/**
 * Computes authoritative server-side skip eligibility, cutoff times, monthly quota, and skip history for UI.
 */
export async function getCustomerMealSkipOverview({
  db = prisma,
  customerId,
  referenceNow = new Date(),
  configOverride = null,
}) {
  const now = referenceNow instanceof Date ? referenceNow : new Date(referenceNow);
  const todayIST = toISTDateKey(now);
  const currentMonthKey = todayIST.slice(0, 7);
  const config = configOverride || (await getBusinessConfig());

  const [customer, attendancesToday, dabbasToday, allSkipRequests] = await Promise.all([
    db.customer.findUnique({
      where: { id: customerId },
      include: {
        user: { select: { isActive: true } },
        subscriptions: {
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    }),
    db.attendance.findMany({
      where: { customerId, date: todayIST },
    }),
    db.dailyDabba.findMany({
      where: { customerId, date: todayIST, status: 'GIVEN' },
    }),
    db.mealRequest.findMany({
      where: {
        customerId,
        requestType: 'MEAL_SKIP',
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
  ]);

  const activeSub = (customer?.subscriptions || []).find((s) => s.status === 'ACTIVE') || null;
  const subStartKey = activeSub ? toISTDateKey(activeSub.startDate) : null;
  const subEndKey = activeSub ? toISTDateKey(activeSub.endDate) : null;
  const subCoversToday = Boolean(
    activeSub &&
      ['ACTIVE', 'APPROVED'].includes(customer?.status) &&
      customer?.user?.isActive !== false &&
      subStartKey &&
      subEndKey &&
      subStartKey <= todayIST &&
      subEndKey >= todayIST
  );

  const includedMeals = activeSub ? getIncludedCanonicalMeals(activeSub.plan) : [];
  const monthlyStats = await countMonthlyExtensionDays(db, customerId, currentMonthKey);

  const lunchCutoffPassed = checkMealCutoffPassed('LUNCH', config, now);
  const dinnerCutoffPassed = checkMealCutoffPassed('DINNER', config, now);

  const resolveTodayMealStatus = (mealType, cutoffPassed) => {
    if (!subCoversToday) {
      return { eligible: false, status: 'INACTIVE_SUBSCRIPTION', reason: 'No active subscription for today' };
    }
    if (!includedMeals.includes(mealType)) {
      return { eligible: false, status: 'NOT_INCLUDED', reason: 'Meal not included in active plan' };
    }
    const existingSkip = (allSkipRequests || []).find(
      (r) =>
        ['PENDING', 'APPROVED'].includes(r.status) &&
        (r.mealType === mealType || r.mealType === null) &&
        doesMealRequestCoverDate(r, todayIST)
    );
    if (existingSkip) {
      return {
        eligible: false,
        status: existingSkip.status === 'APPROVED' ? 'SKIPPED_APPROVED' : 'SKIPPED_PENDING',
        requestId: existingSkip.id,
      };
    }
    const attended =
      (attendancesToday || []).some((a) => a.mealType === mealType) ||
      (dabbasToday || []).some((d) => d.mealType === mealType && d.status === 'GIVEN');
    if (attended) {
      return { eligible: false, status: 'ALREADY_ATTENDED', reason: 'Already attended/delivered today' };
    }
    if (cutoffPassed) {
      return { eligible: false, status: 'CUTOFF_PASSED', reason: 'Same-day cutoff has passed' };
    }
    return { eligible: true, status: 'ELIGIBLE' };
  };

  return {
    todayIST,
    currentMonthKey,
    minFutureDateIST: addDaysToISTKey(todayIST, 1),
    advanceNoticeHours: ADVANCE_NOTICE_HOURS,
    subscription: activeSub
      ? {
          id: activeSub.id,
          status: activeSub.status,
          planCode: activeSub.plan?.code || '',
          planName: activeSub.plan?.name || '',
          includedMeals,
          startDateKey: subStartKey,
          endDateKey: subEndKey,
          endDateDisplay: formatDateDDMMYYYYIST(subEndKey),
          coversToday: subCoversToday,
        }
      : null,
    cutoff: {
      lunchCutoffTime: config.lunchCutoffTime,
      dinnerCutoffTime: config.dinnerCutoffTime,
      lunchCutoffPassed,
      dinnerCutoffPassed,
      lunchStartTime: config.lunchStartTime || '12:00',
      dinnerStartTime: config.dinnerStartTime || '19:30',
      currentTimeIST: getCurrentHoursMinutesIST(now),
    },
    monthlyExtension: {
      monthKey: currentMonthKey,
      usedDays: monthlyStats.usedDays,
      limit: MONTHLY_EXTENSION_LIMIT,
      remainingDays: Math.max(0, MONTHLY_EXTENSION_LIMIT - monthlyStats.usedDays),
      limitReached: monthlyStats.usedDays >= MONTHLY_EXTENSION_LIMIT,
      extendedDates: monthlyStats.extendedDates,
    },
    todayMeals: {
      LUNCH: resolveTodayMealStatus('LUNCH', lunchCutoffPassed),
      DINNER: resolveTodayMealStatus('DINNER', dinnerCutoffPassed),
    },
    requests: (allSkipRequests || []).map(formatMealRequestForClient),
  };
}
