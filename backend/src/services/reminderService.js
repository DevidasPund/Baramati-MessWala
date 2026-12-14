import prisma from '../config/db.js';
import {
  addDaysToISTKey,
  buildExpiryReminderMessage,
  buildPendingDueReminderMessage,
  buildWaMeUrl,
  formatDateDDMMYYYYIST,
  toISTDateKey,
} from '../utils/whatsappReminder.js';

export const REMINDER_CATEGORY = {
  SUBSCRIPTION_EXPIRY_3D: 'SUBSCRIPTION_EXPIRY_3D',
  PENDING_PAYMENT_DUE: 'PENDING_PAYMENT_DUE',
};

/**
 * Prepares daily owner WhatsApp reminder lists without ever sending automatic WhatsApp messages.
 * Identifies:
 *  1) Active customers whose ACTIVE subscription expires in exactly 3 calendar days (Asia/Kolkata IST)
 *  2) Customers with a positive outstanding invoice balance (> 0, excluding PAID / CANCELLED invoices)
 * Deduplicates strictly against existing Notification records via metadata.dedupeKey.
 */
export async function generateDailyOwnerReminders({
  db = prisma,
  referenceDate = new Date(),
  expiryDaysAhead = 3,
} = {}) {
  const todayKey = toISTDateKey(referenceDate);
  const targetExpiryDateKey = addDaysToISTKey(todayKey, expiryDaysAhead);

  const [existingNotifications, activeSubscriptions, unpaidInvoices] = await Promise.all([
    db.notification.findMany({
      where: {
        type: { in: ['EXPIRY_REMINDER', 'PAYMENT_REMINDER'] },
      },
      select: {
        id: true,
        customerId: true,
        type: true,
        metadata: true,
        createdAt: true,
      },
    }),
    db.subscription.findMany({
      where: { status: 'ACTIVE' },
      include: {
        customer: {
          include: {
            user: { select: { isActive: true } },
          },
        },
        plan: true,
      },
    }),
    db.invoice.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
        balanceDue: { gt: 0 },
      },
      include: {
        customer: {
          include: {
            user: { select: { isActive: true } },
          },
        },
      },
    }),
  ]);

  const existingDedupeKeys = new Set();
  for (const n of existingNotifications || []) {
    if (n.metadata?.dedupeKey) {
      existingDedupeKeys.add(n.metadata.dedupeKey);
    }
    const createdKey = n.createdAt ? toISTDateKey(n.createdAt) : null;
    if (createdKey === todayKey && n.customerId && n.type === 'PAYMENT_REMINDER') {
      existingDedupeKeys.add(`PAYMENT_DUE:${n.customerId}:${todayKey}`);
    }
  }

  const generatedReminders = [];
  let skippedDuplicatesCount = 0;
  let expiryCount = 0;
  let paymentCount = 0;

  // 1. Subscription expiry reminders (strictly expiring in exactly `expiryDaysAhead` = 3 days in IST)
  for (const sub of activeSubscriptions || []) {
    if (sub.status !== 'ACTIVE') continue;
    const customer = sub.customer;
    if (!customer) continue;
    if (!['ACTIVE', 'APPROVED'].includes(customer.status)) continue;
    if (customer.user && customer.user.isActive === false) continue;

    const expiryKey = toISTDateKey(sub.endDate);
    if (!expiryKey || expiryKey !== targetExpiryDateKey) continue;

    const dedupeKey = `EXPIRY_3D:${customer.id}:${sub.id}:${expiryKey}`;
    if (existingDedupeKeys.has(dedupeKey)) {
      skippedDuplicatesCount++;
      continue;
    }

    const expiryDateDisplay = formatDateDDMMYYYYIST(expiryKey);
    const message = buildExpiryReminderMessage({
      customerName: customer.name,
      expiryDateDisplay,
    });
    const waLink = buildWaMeUrl(customer.phone, message);

    const notification = await db.notification.create({
      data: {
        customerId: customer.id,
        title: `सदस्यता समाप्ती स्मरणपत्र (${expiryDateDisplay})`,
        message,
        type: 'EXPIRY_REMINDER',
        channel: 'WHATSAPP',
        deliveryStatus: 'PENDING',
        isRead: false,
        metadata: {
          reminderCategory: REMINDER_CATEGORY.SUBSCRIPTION_EXPIRY_3D,
          reminderDateKey: todayKey,
          dedupeKey,
          customerName: customer.name,
          customerCode: customer.customerCode,
          phone: customer.phone || null,
          phoneValid: waLink.valid,
          waNumber: waLink.waNumber,
          waUrl: waLink.waUrl,
          expiryDateKey: expiryKey,
          expiryDateDisplay,
          subscriptionId: sub.id,
          planName: sub.plan?.name || '',
          handledByOwner: false,
          handledAt: null,
          handledById: null,
        },
      },
    });

    existingDedupeKeys.add(dedupeKey);
    generatedReminders.push(notification);
    expiryCount++;
  }

  // 2. Pending Payment Dues reminders (aggregate positive balances from unpaid invoices per customer)
  const duesByCustomer = new Map();
  for (const inv of unpaidInvoices || []) {
    if (inv.status === 'PAID' || inv.status === 'CANCELLED') continue;
    const balance = Number(inv.balanceDue || 0);
    if (!(balance > 0)) continue;
    const customer = inv.customer;
    if (!customer) continue;
    if (customer.status === 'REJECTED') continue;
    if (customer.user && customer.user.isActive === false) continue;

    if (!duesByCustomer.has(customer.id)) {
      duesByCustomer.set(customer.id, {
        customer,
        totalDue: 0,
        invoiceNumbers: [],
      });
    }
    const entry = duesByCustomer.get(customer.id);
    entry.totalDue += balance;
    if (inv.invoiceNumber) {
      entry.invoiceNumbers.push(inv.invoiceNumber);
    }
  }

  for (const [customerId, entry] of duesByCustomer.entries()) {
    const pendingAmount = Math.round(entry.totalDue * 100) / 100;
    if (!(pendingAmount > 0)) continue;

    const dedupeKey = `PAYMENT_DUE:${customerId}:${todayKey}`;
    if (existingDedupeKeys.has(dedupeKey)) {
      skippedDuplicatesCount++;
      continue;
    }

    const message = buildPendingDueReminderMessage({
      customerName: entry.customer.name,
      pendingAmount,
    });
    const waLink = buildWaMeUrl(entry.customer.phone, message);

    const notification = await db.notification.create({
      data: {
        customerId,
        title: `थकबाकी पेमेंट स्मरणपत्र (₹${pendingAmount.toLocaleString('en-IN')})`,
        message,
        type: 'PAYMENT_REMINDER',
        channel: 'WHATSAPP',
        deliveryStatus: 'PENDING',
        isRead: false,
        metadata: {
          reminderCategory: REMINDER_CATEGORY.PENDING_PAYMENT_DUE,
          reminderDateKey: todayKey,
          dedupeKey,
          customerName: entry.customer.name,
          customerCode: entry.customer.customerCode,
          phone: entry.customer.phone || null,
          phoneValid: waLink.valid,
          waNumber: waLink.waNumber,
          waUrl: waLink.waUrl,
          pendingAmount,
          invoiceNumbers: entry.invoiceNumbers,
          handledByOwner: false,
          handledAt: null,
          handledById: null,
        },
      },
    });

    existingDedupeKeys.add(dedupeKey);
    generatedReminders.push(notification);
    paymentCount++;
  }

  return {
    dateKey: todayKey,
    targetExpiryDateKey,
    generatedCount: generatedReminders.length,
    skippedDuplicatesCount,
    expiryCount,
    paymentCount,
    generatedReminders,
  };
}

/**
 * Formats Notification rows created by generateDailyOwnerReminders for the Admin Dashboard.
 */
export function formatOwnerReminderRecord(notification) {
  const meta = notification?.metadata && typeof notification.metadata === 'object'
    ? notification.metadata
    : {};
  const customerName = meta.customerName || notification.customer?.name || 'ग्राहक';
  const phone = meta.phone ?? notification.customer?.phone ?? null;
  const waCheck = buildWaMeUrl(phone, notification.message);
  const waUrl = meta.waUrl || waCheck.waUrl;
  const phoneValid = Boolean(waUrl && (meta.phoneValid ?? waCheck.valid));
  const category =
    meta.reminderCategory ||
    (notification.type === 'EXPIRY_REMINDER'
      ? REMINDER_CATEGORY.SUBSCRIPTION_EXPIRY_3D
      : REMINDER_CATEGORY.PENDING_PAYMENT_DUE);

  return {
    id: notification.id,
    customerId: notification.customerId,
    customerName,
    customerCode: meta.customerCode || notification.customer?.customerCode || '',
    phone,
    phoneValid,
    waNumber: meta.waNumber || waCheck.waNumber,
    waUrl,
    category,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    expiryDateDisplay: meta.expiryDateDisplay || null,
    planName: meta.planName || null,
    pendingAmount: meta.pendingAmount !== undefined ? Number(meta.pendingAmount) : null,
    invoiceNumbers: Array.isArray(meta.invoiceNumbers) ? meta.invoiceNumbers : [],
    reminderDateKey: meta.reminderDateKey || toISTDateKey(notification.createdAt),
    generatedAt: notification.createdAt,
    deliveryStatus: notification.deliveryStatus,
    handledByOwner: Boolean(meta.handledByOwner),
    handledAt: meta.handledAt || null,
  };
}

export async function listOwnerReminders({
  db = prisma,
  category = 'ALL',
  status = 'ALL',
  limit = 100,
} = {}) {
  const rows = await db.notification.findMany({
    where: {
      type: { in: ['EXPIRY_REMINDER', 'PAYMENT_REMINDER'] },
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(250, Math.max(1, Number(limit) || 100)),
    include: {
      customer: {
        select: { id: true, name: true, customerCode: true, phone: true },
      },
    },
  });

  const formatted = rows
    .filter((row) => Boolean(row.metadata?.reminderCategory))
    .map(formatOwnerReminderRecord)
    .filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (status === 'PENDING' && item.handledByOwner) return false;
      if (status === 'HANDLED' && !item.handledByOwner) return false;
      return true;
    });

  return formatted;
}

export async function markOwnerReminderHandled({
  db = prisma,
  notificationId,
  ownerUserId,
  handled = true,
}) {
  const existing = await db.notification.findUnique({
    where: { id: notificationId },
    include: {
      customer: { select: { id: true, name: true, customerCode: true, phone: true } },
    },
  });
  if (!existing) {
    return null;
  }

  const prevMeta =
    existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
  const nextMeta = {
    ...prevMeta,
    handledByOwner: Boolean(handled),
    handledAt: handled ? new Date().toISOString() : null,
    handledById: handled ? ownerUserId || null : null,
  };

  const updated = await db.notification.update({
    where: { id: notificationId },
    data: {
      isRead: Boolean(handled),
      metadata: nextMeta,
    },
    include: {
      customer: { select: { id: true, name: true, customerCode: true, phone: true } },
    },
  });

  return formatOwnerReminderRecord(updated);
}
