import prisma from '../config/db.js';
import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from '../utils/timezone.js';
import { getBusinessConfig } from '../utils/businessConfig.js';
import { sanitizeTenDigitPhone } from '../utils/phoneSanitizer.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { emailService } from '../integrations/emailService.js';
import { logAudit } from '../middleware/auditLogger.js';

const MARATHI_MONTHS = [
  'जानेवारी',
  'फेब्रुवारी',
  'मार्च',
  'एप्रिल',
  'मे',
  'जून',
  'जुलै',
  'ऑगस्ट',
  'सप्टेंबर',
  'ऑक्टोबर',
  'नोव्हेंबर',
  'डिसेंबर',
];

export const toISTDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

export const addDaysToDateKey = (dateKey, deltaDays) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utcDate.toISOString().split('T')[0];
};

export const diffISTCalendarDays = (targetDate, baseDateKey = getTodayIST()) => {
  const targetKey = typeof targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
    ? targetDate
    : toISTDateKey(targetDate);
  if (!targetKey) return null;

  const [ty, tm, td] = targetKey.split('-').map(Number);
  const [by, bm, bd] = baseDateKey.split('-').map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  const baseMs = Date.UTC(by, bm - 1, bd);
  return Math.round((targetMs - baseMs) / 86400000);
};

export const buildUpiPaymentLink = ({ upiId, upiName, amount, note }) => {
  const cleanUpi = String(upiId || '').trim();
  if (!cleanUpi) return '';
  const cleanName = String(upiName || 'Baramati Messwala').trim();
  const numericAmount = Math.max(0, Number(amount || 0));
  const params = new URLSearchParams({
    pa: cleanUpi,
    pn: cleanName,
    cu: 'INR',
  });
  if (numericAmount > 0) {
    params.set('am', numericAmount.toFixed(2).replace(/\.00$/, ''));
  }
  if (note) {
    params.set('tn', String(note).trim().slice(0, 60));
  }
  return `upi://pay?${params.toString()}`;
};

export const buildOverdueMarathiMessage = ({
  customerName,
  balanceDue,
  billingMonth,
  billingYear,
  invoiceNumber,
  upiLink,
}) => {
  const monthLabel = billingMonth && billingMonth >= 1 && billingMonth <= 12
    ? `${MARATHI_MONTHS[billingMonth - 1]} ${billingYear || ''}`.trim()
    : 'मासिक';
  const amountFormatted = Number(balanceDue || 0).toLocaleString('en-IN');

  return [
    `नमस्कार ${customerName || 'सभासद'} जी,`,
    '',
    `बारामती मेसवाला तर्फे आपले *${monthLabel}* चे मेस बिल थकीत आहे:`,
    invoiceNumber ? `📄 इनव्हॉइस: ${invoiceNumber}` : null,
    `⚠️ बाकी रक्कम: *₹${amountFormatted}*`,
    upiLink ? `💳 UPI ने त्वरित भरा: ${upiLink}` : null,
    '',
    'कृपया आपले मेस बिल लवकरात लवकर जमा करावे. धन्यवाद!',
    '- बारामती मेसवाला',
  ]
    .filter((line) => line !== null)
    .join('\n');
};

export const buildWaMeLink = (rawPhone, messageText) => {
  const clean10 = sanitizeTenDigitPhone(rawPhone);
  if (!clean10) return null;
  return `https://wa.me/91${clean10}?text=${encodeURIComponent(messageText)}`;
};

/**
 * Fetch outstanding/overdue invoices enriched with Marathi wa.me links, UPI links,
 * and whether a reminder was already sent today (Asia/Kolkata).
 */
export const getOverduePaymentReminders = async () => {
  const todayStr = getTodayIST();
  const todayStartIST = getStartOfDayIST(todayStr);

  const [invoices, config, todaysNotifs, todaysAudits] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
        balanceDue: { gt: 0 },
      },
      orderBy: [{ dueDate: 'asc' }, { balanceDue: 'desc' }],
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            customerCode: true,
            phone: true,
          },
        },
      },
    }),
    getBusinessConfig(),
    prisma.notification.findMany({
      where: {
        type: 'PAYMENT_REMINDER',
        createdAt: { gte: todayStartIST },
      },
      select: { customerId: true, metadata: true, deliveryStatus: true, createdAt: true },
    }),
    prisma.auditLog.findMany({
      where: {
        action: 'OVERDUE_PAYMENT_REMINDER_SENT',
        createdAt: { gte: todayStartIST },
      },
      select: { entityId: true, details: true, createdAt: true },
    }),
  ]);

  const remindedInvoiceIds = new Set();
  for (const n of todaysNotifs) {
    if (n.deliveryStatus === 'FAILED') continue;
    if (n.metadata?.invoiceId) {
      remindedInvoiceIds.add(String(n.metadata.invoiceId));
    }
  }
  for (const a of todaysAudits) {
    if (a.entityId) remindedInvoiceIds.add(String(a.entityId));
    if (a.details?.invoiceId) remindedInvoiceIds.add(String(a.details.invoiceId));
  }

  const items = invoices.map((inv) => {
    const cleanPhone = sanitizeTenDigitPhone(inv.customer?.phone);
    const balanceDue = Number(inv.balanceDue || 0);
    const upiLink = buildUpiPaymentLink({
      upiId: config.ownerUpiId,
      upiName: config.ownerUpiName,
      amount: balanceDue,
      note: `Mess Bill ${inv.invoiceNumber}`,
    });
    const message = buildOverdueMarathiMessage({
      customerName: inv.customer?.name,
      balanceDue,
      billingMonth: inv.billingMonth,
      billingYear: inv.billingYear,
      invoiceNumber: inv.invoiceNumber,
      upiLink,
    });
    const waMeUrl = buildWaMeLink(inv.customer?.phone, message);
    const daysOverdue = Math.max(0, -(diffISTCalendarDays(inv.dueDate, todayStr) ?? 0));

    return {
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: inv.customer?.name || 'Customer',
      customerCode: inv.customer?.customerCode || '',
      sanitizedPhone: cleanPhone,
      balanceDue,
      billingMonth: inv.billingMonth,
      billingYear: inv.billingYear,
      dueDate: inv.dueDate,
      daysOverdue,
      upiLink,
      message,
      waMeUrl,
      remindedToday: remindedInvoiceIds.has(inv.id),
    };
  });

  return {
    date: todayStr,
    whatsappAutoDeliveryEnabled: Boolean(whatsappService.isEnabled),
    totalOverdueInvoices: items.length,
    totalPendingAmount: items.reduce((sum, i) => sum + i.balanceDue, 0),
    reminders: items,
  };
};

/**
 * Send or log overdue payment reminders (single or bulk) with same-day deduplication per customer+invoice.
 * Never triggers automated Meta WhatsApp messages unless whatsappService.isEnabled is true.
 */
export const sendOverduePaymentReminders = async ({
  invoiceIds = null,
  actorId = null,
  req = null,
} = {}) => {
  const overview = await getOverduePaymentReminders();
  const idFilter = Array.isArray(invoiceIds) && invoiceIds.length > 0 ? new Set(invoiceIds) : null;
  const candidates = idFilter
    ? overview.reminders.filter((r) => idFilter.has(r.invoiceId))
    : overview.reminders;

  const sent = [];
  const skippedDuplicates = [];
  const invalidPhones = [];

  for (const item of candidates) {
    if (item.remindedToday) {
      skippedDuplicates.push({
        invoiceId: item.invoiceId,
        customerId: item.customerId,
        customerName: item.customerName,
        reason: 'Reminder already sent today',
      });
      continue;
    }

    if (!item.sanitizedPhone) {
      invalidPhones.push({
        invoiceId: item.invoiceId,
        customerId: item.customerId,
        customerName: item.customerName,
        reason: 'Valid 10-digit mobile number unavailable',
      });
      continue;
    }

    const notification = await whatsappService.sendNotification({
      customerId: item.customerId,
      phone: item.sanitizedPhone,
      templateType: 'PAYMENT_REMINDER',
      data: {
        title: `Payment Reminder - ${item.invoiceNumber}`,
        customerName: item.customerName,
        balanceDue: item.balanceDue,
        invoiceNumber: item.invoiceNumber,
        billingMonth: item.billingMonth,
        billingYear: item.billingYear,
        invoiceId: item.invoiceId,
        dateKey: overview.date,
        upiLink: item.upiLink,
        message: item.message,
      },
      channel: 'BOTH',
    });

    await logAudit(
      actorId,
      'OVERDUE_PAYMENT_REMINDER_SENT',
      'Invoice',
      item.invoiceId,
      {
        customerId: item.customerId,
        invoiceId: item.invoiceId,
        invoiceNumber: item.invoiceNumber,
        amountDue: item.balanceDue,
        dateKey: overview.date,
        deliveryStatus: notification?.deliveryStatus || 'MOCKED',
        notificationId: notification?.id || null,
      },
      req
    );

    sent.push({
      invoiceId: item.invoiceId,
      invoiceNumber: item.invoiceNumber,
      customerId: item.customerId,
      customerName: item.customerName,
      balanceDue: item.balanceDue,
      waMeUrl: item.waMeUrl,
      upiLink: item.upiLink,
      deliveryStatus: notification?.deliveryStatus || 'MOCKED',
    });
  }

  return {
    date: overview.date,
    whatsappAutoDeliveryEnabled: overview.whatsappAutoDeliveryEnabled,
    sentCount: sent.length,
    skippedCount: skippedDuplicates.length,
    invalidPhoneCount: invalidPhones.length,
    sent,
    skippedDuplicates,
    invalidPhones,
  };
};

/**
 * Subscription Expiry Reminder Engine (3 days & 1 day ahead in Asia/Kolkata).
 * Deduplicates per (subscriptionId, thresholdDays) using existing Notification metadata
 * without touching schema, allowing retries when deliveryStatus === 'FAILED'.
 */
export const runSubscriptionExpiryReminders = async ({
  baseDateKey = getTodayIST(),
  targetDays = [3, 1],
} = {}) => {
  const activeSubscriptions = await prisma.subscription.findMany({
    where: { status: 'ACTIVE' },
    include: {
      customer: { select: { id: true, name: true, phone: true, status: true } },
      plan: { select: { id: true, name: true } },
    },
  });

  const existingNotifications = await prisma.notification.findMany({
    where: {
      type: { in: ['EXPIRY_REMINDER', 'RENEWAL_REMINDER'] },
    },
    select: {
      customerId: true,
      type: true,
      deliveryStatus: true,
      metadata: true,
    },
  });

  const completedThresholds = new Set();
  for (const n of existingNotifications) {
    if (n.deliveryStatus === 'FAILED') continue;
    const subId = n.metadata?.subscriptionId;
    const days = n.metadata?.thresholdDays;
    if (subId && days !== undefined && days !== null) {
      completedThresholds.add(`${subId}::${days}`);
    }
  }

  const frontendUrl = (process.env.FRONTEND_URL || 'https://baramatimesswala.com')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');

  const summary = {
    date: baseDateKey,
    checked: activeSubscriptions.length,
    sent3Day: 0,
    sent1Day: 0,
    skippedDuplicate: 0,
    retriedOrFailed: 0,
    results: [],
  };

  for (const sub of activeSubscriptions) {
    if (!sub.customer || !['ACTIVE', 'APPROVED'].includes(sub.customer.status)) continue;

    const daysLeft = diffISTCalendarDays(sub.endDate, baseDateKey);
    if (daysLeft === null || !targetDays.includes(daysLeft)) continue;

    const dedupeKey = `${sub.id}::${daysLeft}`;
    if (completedThresholds.has(dedupeKey)) {
      summary.skippedDuplicate += 1;
      continue;
    }

    const endKey = toISTDateKey(sub.endDate);
    const planName = sub.plan?.name || 'Mess Plan';
    const templateType = daysLeft === 1 ? 'RENEWAL_REMINDER' : 'EXPIRY_REMINDER';
    const messageBody =
      daysLeft === 1
        ? `🔄 उद्या सबस्क्रिप्शन संपत आहे! प्रिय ${sub.customer.name}, आपला "${planName}" प्लॅन ${endKey} रोजी संपेल. अखंड सेवा सुरू ठेवण्यासाठी आजच नूतनीकरण करा: ${frontendUrl}/login`
        : `⚠️ सबस्क्रिप्शन स्मरणपत्र: प्रिय ${sub.customer.name}, आपला "${planName}" प्लॅन ${endKey} रोजी (${daysLeft} दिवसांत) संपत आहे. कृपया ${frontendUrl}/login वरून वेळेत नूतनीकरण करा.`;

    const cleanPhone = sanitizeTenDigitPhone(sub.customer.phone);
    let deliveryStatus = 'IN_APP';
    let whatsappMessageId = null;

    if (whatsappService.isEnabled && cleanPhone) {
      const waResult = await whatsappService.sendDirectText({
        phone: cleanPhone,
        message: messageBody,
        label: `SUB_EXPIRY_${daysLeft}D`,
      });
      deliveryStatus = waResult.status === 'SENT' ? 'SENT' : waResult.status === 'FAILED' ? 'FAILED' : 'MOCKED';
      whatsappMessageId = waResult.whatsappMessageId || null;
    } else {
      console.log(`[Expiry Reminder - ${daysLeft}d] In-app notification queued for ${sub.customer.name} (${planName}, ends ${endKey})`);
      deliveryStatus = 'MOCKED';
    }

    const notification = await prisma.notification.create({
      data: {
        customerId: sub.customerId,
        title:
          daysLeft === 1
            ? `नूतनीकरण स्मरणपत्र: ${planName} उद्या संपेल`
            : `प्लॅन मुदत स्मरणपत्र: ${planName} (${daysLeft} दिवस बाकी)`,
        message: messageBody,
        type: templateType,
        channel: whatsappService.isEnabled && cleanPhone ? 'BOTH' : 'IN_APP',
        deliveryStatus,
        whatsappMessageId,
        metadata: {
          subscriptionId: sub.id,
          thresholdDays: daysLeft,
          planName,
          endDate: endKey,
          renewalUrl: `${frontendUrl}/login`,
        },
      },
    });

    if (deliveryStatus !== 'FAILED') {
      completedThresholds.add(dedupeKey);
      if (daysLeft === 3) summary.sent3Day += 1;
      if (daysLeft === 1) summary.sent1Day += 1;
    } else {
      summary.retriedOrFailed += 1;
    }

    summary.results.push({
      notificationId: notification.id,
      customerId: sub.customerId,
      subscriptionId: sub.id,
      daysLeft,
      planName,
      endDate: endKey,
      deliveryStatus,
    });
  }

  return summary;
};

/**
 * Generates full Nightly Owner Summary metrics + Tomorrow cooking forecast using IST boundaries.
 */
export const generateDailyOwnerSummary = async (targetDateStr = getTodayIST()) => {
  const startOfToday = getStartOfDayIST(targetDateStr);
  const endOfToday = getEndOfDayIST(targetDateStr);

  const tomorrowDateStr = addDaysToDateKey(targetDateStr, 1);
  const startOfTomorrow = getStartOfDayIST(tomorrowDateStr);
  const endOfTomorrow = getEndOfDayIST(tomorrowDateStr);

  const in3DaysDateStr = addDaysToDateKey(targetDateStr, 3);
  const endOf3Days = getEndOfDayIST(in3DaysDateStr);

  const [
    todayAttendances,
    todayActiveSubs,
    todaySkips,
    todayExtras,
    todayVerifiedPayments,
    openInvoices,
    expiringSoonCount,
    newRegistrationsToday,
    pendingRegistrationsTotal,
    tomorrowActiveSubs,
    tomorrowSkips,
    tomorrowExtras,
  ] = await Promise.all([
    prisma.attendance.groupBy({
      by: ['mealType'],
      where: { date: targetDateStr },
      _count: { id: true },
    }),
    prisma.subscription.findMany({
      where: { status: 'ACTIVE', startDate: { lte: endOfToday }, endDate: { gte: startOfToday } },
      include: { plan: { select: { includedMeals: true } } },
    }),
    prisma.mealRequest.groupBy({
      by: ['mealType'],
      where: {
        status: 'APPROVED',
        requestType: 'MEAL_SKIP',
        startDate: { lte: endOfToday },
        endDate: { gte: startOfToday },
      },
      _count: { id: true },
    }),
    prisma.extraMeal.groupBy({
      by: ['mealType'],
      where: { status: 'APPROVED', date: targetDateStr },
      _sum: { count: true },
    }),
    prisma.payment.findMany({
      where: {
        status: 'VERIFIED',
        createdAt: { gte: startOfToday, lte: endOfToday },
      },
      select: { amount: true, paymentMethod: true, notes: true },
    }),
    prisma.invoice.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
        balanceDue: { gt: 0 },
      },
      select: { customerId: true, balanceDue: true, dueDate: true },
    }),
    prisma.subscription.count({
      where: {
        status: 'ACTIVE',
        endDate: { gte: startOfToday, lte: endOf3Days },
      },
    }),
    prisma.customer.count({
      where: { createdAt: { gte: startOfToday, lte: endOfToday } },
    }),
    prisma.customer.count({
      where: { status: 'PENDING_APPROVAL' },
    }),
    prisma.subscription.findMany({
      where: { status: 'ACTIVE', startDate: { lte: endOfTomorrow }, endDate: { gte: startOfTomorrow } },
      include: { plan: { select: { includedMeals: true } } },
    }),
    prisma.mealRequest.groupBy({
      by: ['mealType'],
      where: {
        status: 'APPROVED',
        requestType: 'MEAL_SKIP',
        startDate: { lte: endOfTomorrow },
        endDate: { gte: startOfTomorrow },
      },
      _count: { id: true },
    }),
    prisma.extraMeal.groupBy({
      by: ['mealType'],
      where: { status: 'APPROVED', date: tomorrowDateStr },
      _sum: { count: true },
    }),
  ]);

  const servedMap = Object.fromEntries(todayAttendances.map((a) => [a.mealType, a._count.id]));
  const todaySkipMap = Object.fromEntries(todaySkips.map((s) => [s.mealType, s._count.id]));
  const todayExtraMap = Object.fromEntries(todayExtras.map((e) => [e.mealType, Number(e._sum.count || 0)]));

  let todayActiveLunch = 0;
  let todayActiveDinner = 0;
  for (const s of todayActiveSubs) {
    const meals = s.plan?.includedMeals || ['LUNCH', 'DINNER'];
    if (meals.includes('LUNCH')) todayActiveLunch += 1;
    if (meals.includes('DINNER')) todayActiveDinner += 1;
  }

  const lunchExpected = Math.max(0, todayActiveLunch - (todaySkipMap.LUNCH || 0) + (todayExtraMap.LUNCH || 0));
  const dinnerExpected = Math.max(0, todayActiveDinner - (todaySkipMap.DINNER || 0) + (todayExtraMap.DINNER || 0));

  let cashTotal = 0;
  let upiTotal = 0;
  let onlineOtherTotal = 0;
  for (const p of todayVerifiedPayments) {
    const amt = Number(p.amount || 0);
    if (p.paymentMethod === 'CASH') {
      cashTotal += amt;
    } else if (String(p.notes || '').includes('[Bank Transfer]')) {
      onlineOtherTotal += amt;
    } else {
      upiTotal += amt;
    }
  }
  const totalCollectedToday = cashTotal + upiTotal + onlineOtherTotal;

  let totalOutstanding = 0;
  const overdueCustomerIds = new Set();
  const unpaidCustomerIds = new Set();
  for (const inv of openInvoices) {
    totalOutstanding += Number(inv.balanceDue || 0);
    unpaidCustomerIds.add(inv.customerId);
    const dueDays = diffISTCalendarDays(inv.dueDate, targetDateStr);
    if (dueDays !== null && dueDays < 0) {
      overdueCustomerIds.add(inv.customerId);
    }
  }

  const tomorrowSkipMap = Object.fromEntries(tomorrowSkips.map((s) => [s.mealType, s._count.id]));
  const tomorrowExtraMap = Object.fromEntries(tomorrowExtras.map((e) => [e.mealType, Number(e._sum.count || 0)]));

  let tomorrowActiveLunch = 0;
  let tomorrowActiveDinner = 0;
  for (const s of tomorrowActiveSubs) {
    const meals = s.plan?.includedMeals || ['LUNCH', 'DINNER'];
    if (meals.includes('LUNCH')) tomorrowActiveLunch += 1;
    if (meals.includes('DINNER')) tomorrowActiveDinner += 1;
  }

  const tomorrowLunchEst = Math.max(0, tomorrowActiveLunch - (tomorrowSkipMap.LUNCH || 0) + (tomorrowExtraMap.LUNCH || 0));
  const tomorrowDinnerEst = Math.max(0, tomorrowActiveDinner - (tomorrowSkipMap.DINNER || 0) + (tomorrowExtraMap.DINNER || 0));
  const tomorrowTotalEst = tomorrowLunchEst + tomorrowDinnerEst;

  return {
    date: targetDateStr,
    tomorrowDate: tomorrowDateStr,
    mealsToday: {
      lunch: { served: servedMap.LUNCH || 0, expected: lunchExpected },
      dinner: { served: servedMap.DINNER || 0, expected: dinnerExpected },
      breakfast: { served: servedMap.BREAKFAST || 0 },
    },
    collectionsToday: {
      total: totalCollectedToday,
      cash: cashTotal,
      upi: upiTotal,
      bankTransferOrOnline: onlineOtherTotal,
    },
    dues: {
      totalOutstanding,
      overdueCustomersCount: overdueCustomerIds.size,
      unpaidCustomersCount: unpaidCustomerIds.size,
    },
    subscriptions: {
      expiringWithin3Days: expiringSoonCount,
    },
    registrations: {
      newToday: newRegistrationsToday,
      pendingApprovalTotal: pendingRegistrationsTotal,
    },
    tomorrowCooking: {
      lunchEstimated: tomorrowLunchEst,
      dinnerEstimated: tomorrowDinnerEst,
      totalMealsEstimated: tomorrowTotalEst,
      ingredients: {
        attaKg: Number((tomorrowTotalEst * 0.1).toFixed(2)),
        riceKg: Number((tomorrowTotalEst * 0.12).toFixed(2)),
        dalKg: Number((tomorrowTotalEst * 0.05).toFixed(2)),
        veggiesKg: Number((tomorrowTotalEst * 0.15).toFixed(2)),
        oilLiters: Number((tomorrowTotalEst * 0.025).toFixed(2)),
      },
    },
  };
};

/**
 * Formats nightly owner summary strictly under 15 lines.
 */
export const formatOwnerSummaryWhatsApp = (s) => {
  const lines = [
    `📊 *Baramati Messwala (${s.date})*`,
    `🍱 Lunch: ${s.mealsToday.lunch.served}/${s.mealsToday.lunch.expected} | Dinner: ${s.mealsToday.dinner.served}/${s.mealsToday.dinner.expected}`,
    `💰 Today: ₹${s.collectionsToday.total.toLocaleString('en-IN')} (Cash ₹${s.collectionsToday.cash.toLocaleString('en-IN')}, UPI ₹${s.collectionsToday.upi.toLocaleString('en-IN')}${s.collectionsToday.bankTransferOrOnline > 0 ? `, Bank ₹${s.collectionsToday.bankTransferOrOnline.toLocaleString('en-IN')}` : ''})`,
    `⚠️ Dues: ₹${s.dues.totalOutstanding.toLocaleString('en-IN')} (${s.dues.overdueCustomersCount} overdue, ${s.dues.unpaidCustomersCount} unpaid)`,
    `⏳ Expiring ≤3d: ${s.subscriptions.expiringWithin3Days} | 🆕 Reg: ${s.registrations.newToday} (${s.registrations.pendingApprovalTotal} pending)`,
    `🥘 Tomorrow (${s.tomorrowDate}): L=${s.tomorrowCooking.lunchEstimated}, D=${s.tomorrowCooking.dinnerEstimated} (Total ${s.tomorrowCooking.totalMealsEstimated})`,
    `🌾 Est Ration: Atta ${s.tomorrowCooking.ingredients.attaKg}kg, Rice ${s.tomorrowCooking.ingredients.riceKg}kg, Dal ${s.tomorrowCooking.ingredients.dalKg}kg`,
  ];
  return lines.join('\n');
};

/**
 * Delivers nightly owner summary at 21:30 IST with DB-level deduplication per day.
 */
export const sendNightlyOwnerSummary = async ({ targetDateStr = getTodayIST(), force = false } = {}) => {
  const startOfDay = getStartOfDayIST(targetDateStr);

  if (!force) {
    const alreadySent = await prisma.auditLog.findFirst({
      where: {
        action: 'NIGHTLY_OWNER_SUMMARY_SENT',
        createdAt: { gte: startOfDay },
      },
      select: { id: true, details: true },
    });

    if (alreadySent && alreadySent.details?.date === targetDateStr) {
      return { skipped: true, reason: 'Nightly summary already sent today', date: targetDateStr };
    }
  }

  const summary = await generateDailyOwnerSummary(targetDateStr);
  const messageText = formatOwnerSummaryWhatsApp(summary);
  const config = await getBusinessConfig();
  const ownerPhone = config?.ownerPhone;
  const ownerEmail = process.env.OWNER_EMAIL || null;

  let deliveryChannel = 'LOG';
  if (whatsappService.isEnabled && ownerPhone) {
    const waRes = await whatsappService.sendDirectText({
      phone: ownerPhone,
      message: messageText,
      label: 'NIGHTLY_SUMMARY',
    });
    if (waRes.status === 'SENT') {
      deliveryChannel = 'WHATSAPP';
    }
  }

  if (deliveryChannel === 'LOG' && emailService.isEnabled && ownerEmail) {
    const emailRes = await emailService.sendEmail({
      to: ownerEmail,
      subject: `📊 MessMate Daily Summary (${summary.date})`,
      text: messageText,
      html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${messageText}</pre>`,
    });
    if (emailRes.status === 'SENT') {
      deliveryChannel = 'EMAIL';
    }
  }

  if (deliveryChannel === 'LOG') {
    console.log(`[Nightly Summary 21:30 IST - ${summary.date}]\n${messageText}`);
  }

  await prisma.auditLog
    .create({
      data: {
        action: 'NIGHTLY_OWNER_SUMMARY_SENT',
        entity: 'SystemReport',
        details: {
          date: summary.date,
          channel: deliveryChannel,
          mealsToday: summary.mealsToday,
          collectionsToday: summary.collectionsToday,
          overdueCustomersCount: summary.dues.overdueCustomersCount,
        },
      },
    })
    .catch(() => null);

  return {
    skipped: false,
    channel: deliveryChannel,
    messageLines: messageText.split('\n').length,
    summary,
  };
};
