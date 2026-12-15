import { Prisma } from '@prisma/client';
import prisma from '../config/db.js';
import { getTodayIST, getCurrentHoursMinutesIST } from '../utils/timezone.js';
import { verifyCustomerQrInput, getQrTokenDigest } from '../utils/qrToken.js';
import { logAudit } from '../middleware/auditLogger.js';
import { publishAttendanceEvent } from '../utils/realtimeHub.js';

export const MAX_SYNC_BATCH_SIZE = 25;
export const MAX_OFFLINE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

const VALID_MEAL_TYPES = new Set(['BREAKFAST', 'LUNCH', 'DINNER']);
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_.:-]{8,128}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

const ELIGIBILITY_ERROR_CODES = new Set([
  'CUSTOMER_PENDING_APPROVAL',
  'CUSTOMER_SUSPENDED',
  'CUSTOMER_REJECTED',
  'CUSTOMER_INACTIVE',
  'SUBSCRIPTION_NOT_FOUND',
  'SUBSCRIPTION_EXPIRED',
  'SUBSCRIPTION_PAUSED',
  'SUBSCRIPTION_PENDING',
  'SUBSCRIPTION_CANCELLED',
  'SUBSCRIPTION_NOT_STARTED',
  'MEAL_NOT_INCLUDED',
  'MEAL_SKIPPED',
]);

const QR_VALIDATION_ERROR_CODES = new Set([
  'INVALID_QR',
  'EXPIRED_QR',
  'TAMPERED_QR',
  'REVOKED_QR',
  'CUSTOMER_NOT_FOUND',
  'INVALID_SCAN_TIME',
  'INVALID_MEAL_TYPE',
  'INVALID_SYNC_ITEM',
]);

export const toISTDateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
};

const CUSTOMER_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
    },
  },
};

const validateScannedAt = (rawTimestamp, now = new Date()) => {
  if (rawTimestamp === undefined || rawTimestamp === null || rawTimestamp === '') {
    return { valid: false, code: 'INVALID_SCAN_TIME', reason: 'Original scan timestamp is required.' };
  }
  const date = rawTimestamp instanceof Date ? rawTimestamp : new Date(rawTimestamp);
  if (Number.isNaN(date.getTime())) {
    return { valid: false, code: 'INVALID_SCAN_TIME', reason: 'Invalid scan timestamp format.' };
  }
  const delta = date.getTime() - now.getTime();
  if (delta > MAX_FUTURE_SKEW_MS) {
    return { valid: false, code: 'INVALID_SCAN_TIME', reason: 'Scan timestamp cannot be in the future.' };
  }
  if (now.getTime() - date.getTime() > MAX_OFFLINE_AGE_MS) {
    return {
      valid: false,
      code: 'EXPIRED_QR',
      reason: 'Offline scan exceeded maximum 7-day synchronization window.',
    };
  }
  const dateStr = toISTDateKey(date);
  if (!dateStr) {
    return { valid: false, code: 'INVALID_SCAN_TIME', reason: 'Unable to derive IST calendar date.' };
  }
  return { valid: true, date, dateStr, unixSec: Math.floor(date.getTime() / 1000) };
};

const resolveCustomerByQrHash = async (qrTokenHash, db) => {
  if (!SHA256_HEX_RE.test(String(qrTokenHash || ''))) {
    return { ok: false, code: 'INVALID_QR', reason: 'अवैध QR संदर्भ. (Invalid QR reference hash.)' };
  }
  const normalizedHash = String(qrTokenHash).toLowerCase();
  if (typeof db.$queryRaw === 'function') {
    const rows = await db.$queryRaw(Prisma.sql`
      SELECT "id"
      FROM "Customer"
      WHERE encode(sha256(convert_to("qrToken", 'UTF8')), 'hex') = ${normalizedHash}
      LIMIT 1
    `);
    const matchedId = Array.isArray(rows) && rows[0]?.id ? rows[0].id : null;
    if (!matchedId) {
      return { ok: false, code: 'INVALID_QR', reason: 'अवैध QR कोड. (Customer QR not recognized.)' };
    }
    const customer = await db.customer.findUnique({
      where: { id: matchedId },
      include: CUSTOMER_INCLUDE,
    });
    if (!customer) {
      return { ok: false, code: 'INVALID_QR', reason: 'अवैध QR कोड.' };
    }
    return { ok: true, customer };
  }

  return { ok: false, code: 'INVALID_QR', reason: 'QR hash lookup unavailable.' };
};

const resolveMessQrSession = async ({ sessionToken, sessionTokenHash }, db) => {
  if (typeof sessionToken === 'string' && sessionToken.trim()) {
    const session = await db.messQrSession.findUnique({
      where: { token: sessionToken.trim() },
    });
    if (!session) {
      return {
        ok: false,
        code: 'EXPIRED_QR',
        reason: 'मेस QR कोड कालबाह्य किंवा अवैध आहे. (Mess QR session not found or expired.)',
      };
    }
    return { ok: true, session };
  }

  if (SHA256_HEX_RE.test(String(sessionTokenHash || ''))) {
    const normalizedHash = String(sessionTokenHash).toLowerCase();
    if (typeof db.$queryRaw === 'function') {
      const rows = await db.$queryRaw(Prisma.sql`
        SELECT "id", "mealType", "date", "expiresAt", "createdAt"
        FROM "MessQrSession"
        WHERE encode(sha256(convert_to("token", 'UTF8')), 'hex') = ${normalizedHash}
        LIMIT 1
      `);
      const session = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!session) {
        return {
          ok: false,
          code: 'EXPIRED_QR',
          reason: 'मेस QR कोड कालबाह्य किंवा अवैध आहे. (Mess QR session not found or expired.)',
        };
      }
      return { ok: true, session };
    }
  }

  return {
    ok: false,
    code: 'INVALID_QR',
    reason: 'मेस QR कोड अवैध आहे. (Invalid Mess QR session reference.)',
  };
};

const resolveSignedOfflinePass = async (signedInput, scannedAtSec, db) => {
  const parsed = verifyCustomerQrInput(signedInput, { scannedAtSec });
  if (!parsed.valid || parsed.mode !== 'signed') {
    return {
      ok: false,
      code: parsed.code || 'INVALID_QR',
      reason: parsed.reason || 'अवैध QR कोड.',
    };
  }
  const customer = await db.customer.findUnique({
    where: { id: parsed.customerId },
    include: CUSTOMER_INCLUDE,
  });
  if (!customer) {
    return { ok: false, code: 'INVALID_QR', reason: 'अवैध QR कोड.' };
  }
  if (parsed.tokenDigest && getQrTokenDigest(customer.qrToken) !== parsed.tokenDigest) {
    return {
      ok: false,
      code: 'REVOKED_QR',
      reason: 'हा QR पास रद्द झाला आहे. कृपया नवीन रिफ्रेश केलेला QR कोड स्कॅन करा.',
    };
  }
  return { ok: true, customer };
};

const findExistingIdempotentAudit = async (idempotencyKey, actorUserId, db) => {
  if (!db.auditLog || typeof db.auditLog.findFirst !== 'function') {
    return null;
  }
  try {
    return await db.auditLog.findFirst({
      where: {
        userId: actorUserId,
        action: 'OFFLINE_ATTENDANCE_SYNC',
        entity: 'Attendance',
        details: {
          path: ['idempotencyKey'],
          equals: idempotencyKey,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  } catch {
    return null;
  }
};

export const classifyFailureOutcome = (code) => {
  if (code === 'ALREADY_MARKED') return 'ALREADY_RECORDED';
  if (ELIGIBILITY_ERROR_CODES.has(code)) return 'NOT_ELIGIBLE';
  if (QR_VALIDATION_ERROR_CODES.has(code)) return 'INVALID_QR';
  if (code === 'FORBIDDEN') return 'FORBIDDEN';
  return 'INVALID_QR';
};

export const syncOfflineAttendanceBatch = async ({
  scans,
  actorUser,
  req = null,
  db = prisma,
  processRecord,
  resolveQrInput,
  now = new Date(),
}) => {
  if (!actorUser?.id) {
    const err = new Error('Authentication required.');
    err.statusCode = 401;
    throw err;
  }

  if (!Array.isArray(scans) || scans.length === 0) {
    const err = new Error('No scans provided for offline synchronization.');
    err.statusCode = 400;
    err.code = 'EMPTY_SYNC_BATCH';
    throw err;
  }

  if (scans.length > MAX_SYNC_BATCH_SIZE) {
    const err = new Error(`Maximum ${MAX_SYNC_BATCH_SIZE} queued scans can be synced per batch.`);
    err.statusCode = 400;
    err.code = 'BATCH_LIMIT_EXCEEDED';
    throw err;
  }

  const results = [];
  let syncedCount = 0;
  let alreadyRecordedCount = 0;
  let failedCount = 0;
  const seenKeysInRequest = new Set();

  const isStaffOrAdmin = ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(actorUser.role);
  const isCustomerUser = actorUser.role === 'CUSTOMER';

  for (const item of scans) {
    const rawKey = item?.idempotencyKey || item?.offlineId || '';
    const idempotencyKey = typeof rawKey === 'string' ? rawKey.trim() : '';

    if (!IDEMPOTENCY_KEY_RE.test(idempotencyKey)) {
      failedCount++;
      results.push({
        idempotencyKey: idempotencyKey || null,
        offlineId: item?.offlineId || null,
        outcome: 'INVALID_QR',
        status: 'REJECTED',
        code: 'INVALID_SYNC_ITEM',
        reason: 'Missing or invalid idempotency key.',
        retryable: false,
      });
      continue;
    }

    if (seenKeysInRequest.has(idempotencyKey)) {
      alreadyRecordedCount++;
      results.push({
        idempotencyKey,
        offlineId: item?.offlineId || idempotencyKey,
        outcome: 'ALREADY_RECORDED',
        status: 'ALREADY_RECORDED',
        code: 'ALREADY_MARKED',
        reason: 'Duplicate scan key within batch.',
        retryable: false,
      });
      continue;
    }
    seenKeysInRequest.add(idempotencyKey);

    try {
      const existingAudit = await findExistingIdempotentAudit(idempotencyKey, actorUser.id, db);
      if (existingAudit) {
        alreadyRecordedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'ALREADY_RECORDED',
          status: 'ALREADY_RECORDED',
          code: 'ALREADY_MARKED',
          attendanceId: existingAudit.entityId || null,
          reason: 'Attendance sync already completed previously.',
          retryable: false,
        });
        continue;
      }

      const scanTimeCheck = validateScannedAt(item?.scannedAt ?? item?.timestamp, now);
      if (!scanTimeCheck.valid) {
        failedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'INVALID_QR',
          status: 'REJECTED',
          code: scanTimeCheck.code,
          reason: scanTimeCheck.reason,
          retryable: false,
        });
        continue;
      }

      const scanMethod =
        item?.scanMethod ||
        (isCustomerUser ? 'CUSTOMER_SCANS_MESS' : 'STAFF_SCANS_CUSTOMER');

      if (isCustomerUser && scanMethod !== 'CUSTOMER_SCANS_MESS') {
        failedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'FORBIDDEN',
          status: 'REJECTED',
          code: 'FORBIDDEN',
          reason: 'Customers can only synchronize their own Mess QR scans.',
          retryable: false,
        });
        continue;
      }

      if (!['STAFF_SCANS_CUSTOMER', 'CUSTOMER_SCANS_MESS'].includes(scanMethod)) {
        failedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'INVALID_QR',
          status: 'REJECTED',
          code: 'INVALID_SYNC_ITEM',
          reason: 'Unsupported offline scan method.',
          retryable: false,
        });
        continue;
      }

      let customer = null;
      let targetMealType = item?.mealType ? String(item.mealType).trim().toUpperCase() : null;
      let targetDateStr = scanTimeCheck.dateStr || getTodayIST();

      if (scanMethod === 'CUSTOMER_SCANS_MESS') {
        if (!actorUser.customer) {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'FORBIDDEN',
            status: 'REJECTED',
            code: 'FORBIDDEN',
            reason: 'Only verified customer profiles can sync Mess QR scans.',
            retryable: false,
          });
          continue;
        }

        const sessionRes = await resolveMessQrSession(
          {
            sessionToken: item?.sessionToken,
            sessionTokenHash: item?.scanReference || item?.sessionTokenHash,
          },
          db
        );
        if (!sessionRes.ok) {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'INVALID_QR',
            status: 'REJECTED',
            code: sessionRes.code,
            reason: sessionRes.reason,
            retryable: false,
          });
          continue;
        }

        const sessionExpiresMs = new Date(sessionRes.session.expiresAt).getTime();
        if (Number.isFinite(sessionExpiresMs) && scanTimeCheck.date.getTime() > sessionExpiresMs + 5000) {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'INVALID_QR',
            status: 'REJECTED',
            code: 'EXPIRED_QR',
            reason: 'मेस QR सेशन ऑफलाइन स्कॅनपूर्वीच कालबाह्य झाले होते. (Mess QR session was already expired when scanned.)',
            retryable: false,
          });
          continue;
        }

        customer = actorUser.customer.user ? actorUser.customer : { ...actorUser.customer, user: actorUser };
        targetMealType = sessionRes.session.mealType;
        targetDateStr = sessionRes.session.date || targetDateStr;
      } else {
        // STAFF_SCANS_CUSTOMER
        if (!isStaffOrAdmin) {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'FORBIDDEN',
            status: 'REJECTED',
            code: 'FORBIDDEN',
            reason: 'Staff or Admin role required.',
            retryable: false,
          });
          continue;
        }

        if (!VALID_MEAL_TYPES.has(targetMealType)) {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'INVALID_QR',
            status: 'REJECTED',
            code: 'INVALID_MEAL_TYPE',
            reason: 'Valid mealType (BREAKFAST, LUNCH, DINNER) is required.',
            retryable: false,
          });
          continue;
        }

        const subjectType = item?.subjectType || (item?.qrToken ? 'LEGACY_QR' : item?.customerId ? 'CUSTOMER_ID' : '');
        if (subjectType === 'SIGNED_PASS' && item?.passPayload && item?.passSig) {
          const resolved = await resolveSignedOfflinePass(
            `bmw_sqr_${item.passPayload}.${item.passSig}`,
            scanTimeCheck.unixSec,
            db
          );
          if (!resolved.ok) {
            failedCount++;
            results.push({
              idempotencyKey,
              offlineId: item?.offlineId || idempotencyKey,
              outcome: 'INVALID_QR',
              status: 'REJECTED',
              code: resolved.code,
              reason: resolved.reason,
              retryable: false,
            });
            continue;
          }
          customer = resolved.customer;
        } else if (subjectType === 'STATIC_QR_HASH') {
          const resolved = await resolveCustomerByQrHash(item?.scanReference || item?.qrTokenHash, db);
          if (!resolved.ok) {
            failedCount++;
            results.push({
              idempotencyKey,
              offlineId: item?.offlineId || idempotencyKey,
              outcome: 'INVALID_QR',
              status: 'REJECTED',
              code: resolved.code,
              reason: resolved.reason,
              retryable: false,
            });
            continue;
          }
          customer = resolved.customer;
        } else if (subjectType === 'CUSTOMER_ID' && typeof item?.customerId === 'string' && item.customerId.trim()) {
          customer = await db.customer.findUnique({
            where: { id: item.customerId.trim() },
            include: CUSTOMER_INCLUDE,
          });
          if (!customer) {
            failedCount++;
            results.push({
              idempotencyKey,
              offlineId: item?.offlineId || idempotencyKey,
              outcome: 'INVALID_QR',
              status: 'REJECTED',
              code: 'CUSTOMER_NOT_FOUND',
              reason: 'ग्राहक सापडला नाही.',
              retryable: false,
            });
            continue;
          }
        } else if (typeof item?.qrToken === 'string' && item.qrToken.trim()) {
          const resolved = await resolveQrInput(item.qrToken.trim(), { scannedAtSec: scanTimeCheck.unixSec });
          if (!resolved.ok) {
            failedCount++;
            results.push({
              idempotencyKey,
              offlineId: item?.offlineId || idempotencyKey,
              outcome: 'INVALID_QR',
              status: 'REJECTED',
              code: resolved.code,
              reason: resolved.reason,
              retryable: false,
            });
            continue;
          }
          customer = resolved.customer;
        } else {
          failedCount++;
          results.push({
            idempotencyKey,
            offlineId: item?.offlineId || idempotencyKey,
            outcome: 'INVALID_QR',
            status: 'REJECTED',
            code: 'INVALID_QR',
            reason: 'अवैध QR संदर्भ. (No verifiable offline scan reference supplied.)',
            retryable: false,
          });
          continue;
        }
      }

      const staffId = scanMethod === 'STAFF_SCANS_CUSTOMER' ? actorUser.staff?.id || null : null;
      const attendanceResult = await processRecord({
        customer,
        mealType: targetMealType,
        dateStr: targetDateStr,
        method: scanMethod,
        staffId,
        scanTime: scanTimeCheck.date,
        notes: 'ऑफलाइन स्कॅन सिंक (Offline Synced)',
        db,
      });

      if (attendanceResult.allowed) {
        syncedCount++;
        await logAudit(
          actorUser.id,
          'OFFLINE_ATTENDANCE_SYNC',
          'Attendance',
          attendanceResult.attendance.id,
          {
            idempotencyKey,
            customerId: customer.id,
            mealType: targetMealType,
            date: targetDateStr,
            scanMethod,
            scannedAt: scanTimeCheck.date.toISOString(),
            outcome: 'SYNCED',
          },
          req
        );

        publishAttendanceEvent('ATTENDANCE_RECORDED', {
          attendanceId: attendanceResult.attendance.id,
          customerId: customer.id,
          customerName: customer.name,
          customerCode: customer.customerCode,
          mealType: targetMealType,
          date: targetDateStr,
          method: scanMethod,
          scanTime: attendanceResult.attendance.scanTime,
          planName: attendanceResult.planName,
        });

        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'SYNCED',
          status: 'SYNCED',
          attendanceId: attendanceResult.attendance.id,
          customerCode: customer.customerCode,
          customerName: customer.name,
          mealType: targetMealType,
          date: targetDateStr,
          markedAt: getCurrentHoursMinutesIST(scanTimeCheck.date),
          planName: attendanceResult.planName,
          retryable: false,
        });
      } else if (attendanceResult.code === 'ALREADY_MARKED') {
        alreadyRecordedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: 'ALREADY_RECORDED',
          status: 'ALREADY_RECORDED',
          code: 'ALREADY_MARKED',
          customerCode: customer.customerCode,
          customerName: customer.name,
          mealType: targetMealType,
          date: targetDateStr,
          markedAt: attendanceResult.markedAt || null,
          reason: attendanceResult.reason,
          retryable: false,
        });
      } else {
        failedCount++;
        results.push({
          idempotencyKey,
          offlineId: item?.offlineId || idempotencyKey,
          outcome: classifyFailureOutcome(attendanceResult.code),
          status: 'REJECTED',
          code: attendanceResult.code,
          customerCode: customer.customerCode,
          customerName: customer.name,
          mealType: targetMealType,
          date: targetDateStr,
          reason: attendanceResult.reason,
          retryable: false,
        });
      }
    } catch (itemError) {
      failedCount++;
      results.push({
        idempotencyKey,
        offlineId: item?.offlineId || idempotencyKey,
        outcome: 'TEMPORARY_ERROR',
        status: 'RETRYABLE_ERROR',
        code: 'SERVER_TEMPORARY',
        reason: 'Temporary server error during synchronization. Please retry.',
        retryable: true,
      });
    }
  }

  return {
    total: scans.length,
    syncedCount,
    alreadyRecordedCount,
    skippedCount: alreadyRecordedCount,
    failedCount,
    results,
  };
};
