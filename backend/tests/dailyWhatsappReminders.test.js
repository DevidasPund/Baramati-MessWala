import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REMINDER_CATEGORY,
  generateDailyOwnerReminders,
  listOwnerReminders,
  markOwnerReminderHandled,
} from '../src/services/reminderService.js';
import {
  normalizeIndianWhatsAppNumber,
  buildWaMeUrl,
  toISTDateKey,
  addDaysToISTKey,
  formatDateDDMMYYYYIST,
  buildExpiryReminderMessage,
  buildPendingDueReminderMessage,
} from '../src/utils/whatsappReminder.js';
import { runDailyRemindersJob, withAdvisoryLock } from '../src/jobs/cronJobs.js';
import { authorize } from '../src/middleware/auth.js';

function createReminderMockDb({
  subscriptions = [],
  invoices = [],
  notifications = [],
  lockAcquired = true,
} = {}) {
  const store = {
    subscriptions: subscriptions.map((s) => ({ ...s })),
    invoices: invoices.map((i) => ({ ...i })),
    notifications: notifications.map((n) => ({ ...n })),
    seq: 1,
    unlockCalls: 0,
  };

  const db = {
    $queryRaw: async (strings) => {
      const sql = Array.isArray(strings) ? strings.join(' ') : String(strings);
      if (sql.includes('pg_try_advisory_lock')) {
        return [{ acquired: lockAcquired }];
      }
      if (sql.includes('pg_advisory_unlock')) {
        store.unlockCalls++;
        return [{ pg_advisory_unlock: true }];
      }
      return [];
    },
    notification: {
      findMany: async ({ where, orderBy, take } = {}) => {
        let rows = [...store.notifications];
        if (where?.type?.in) {
          rows = rows.filter((r) => where.type.in.includes(r.type));
        }
        if (orderBy?.createdAt === 'desc') {
          rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        if (take) {
          rows = rows.slice(0, take);
        }
        return rows.map((r) => ({
          ...r,
          customer: r.customer || null,
        }));
      },
      findUnique: async ({ where }) => {
        const found = store.notifications.find((r) => r.id === where.id);
        return found ? { ...found, customer: found.customer || null } : null;
      },
      create: async ({ data }) => {
        const record = {
          id: `notif-${store.seq++}`,
          createdAt: new Date('2026-12-14T02:30:00.000Z'), // 08:00 AM IST on 2026-12-14
          ...data,
        };
        store.notifications.push(record);
        return record;
      },
      update: async ({ where, data }) => {
        const idx = store.notifications.findIndex((r) => r.id === where.id);
        if (idx === -1) return null;
        store.notifications[idx] = {
          ...store.notifications[idx],
          ...data,
        };
        return { ...store.notifications[idx], customer: store.notifications[idx].customer || null };
      },
    },
    subscription: {
      findMany: async ({ where } = {}) => {
        return store.subscriptions.filter((s) => (!where?.status ? true : s.status === where.status));
      },
    },
    invoice: {
      findMany: async ({ where } = {}) => {
        return store.invoices.filter((inv) => {
          if (where?.status?.in && !where.status.in.includes(inv.status)) return false;
          if (where?.balanceDue?.gt !== undefined && !(Number(inv.balanceDue) > Number(where.balanceDue.gt))) {
            return false;
          }
          return true;
        });
      },
    },
  };

  return { db, store };
}

test('Cases 1-4: Strictly identifies ACTIVE subscriptions expiring in exactly 3 days IST and excludes 2-day, 4-day, and non-ACTIVE', async () => {
  // Reference: 2026-12-14 08:00 AM IST -> 2026-12-14T02:30:00Z; +3 days IST = 2026-12-17
  const refDate = new Date('2026-12-14T02:30:00.000Z');
  assert.equal(toISTDateKey(refDate), '2026-12-14');
  assert.equal(addDaysToISTKey('2026-12-14', 3), '2026-12-17');

  const customerActive = (id, name, phone) => ({
    id,
    name,
    customerCode: `BMW-${id}`,
    phone,
    status: 'ACTIVE',
    user: { isActive: true },
  });

  const subscriptions = [
    {
      id: 'sub-3d-exact',
      status: 'ACTIVE',
      // 2026-12-17 23:55 IST (18:25 UTC on Dec 17)
      endDate: new Date('2026-12-17T18:25:00.000Z'),
      customer: customerActive('c1', 'राहुल पाटील', '9876543210'),
      plan: { name: '2 Time Meal Plan' },
    },
    {
      id: 'sub-2d-excluded',
      status: 'ACTIVE',
      endDate: new Date('2026-12-16T10:00:00.000Z'),
      customer: customerActive('c2', 'दोन दिवस बाकी', '9876543211'),
      plan: { name: '1 Time Meal Plan' },
    },
    {
      id: 'sub-4d-excluded',
      status: 'ACTIVE',
      endDate: new Date('2026-12-18T10:00:00.000Z'),
      customer: customerActive('c3', 'चार दिवस बाकी', '9876543212'),
      plan: { name: '1 Time Meal Plan' },
    },
    {
      id: 'sub-expired-excluded',
      status: 'EXPIRED',
      endDate: new Date('2026-12-17T10:00:00.000Z'),
      customer: customerActive('c4', 'संपलेली सदस्यता', '9876543213'),
      plan: { name: '1 Time Meal Plan' },
    },
    {
      id: 'sub-cancelled-excluded',
      status: 'CANCELLED',
      endDate: new Date('2026-12-17T10:00:00.000Z'),
      customer: customerActive('c5', 'रद्द सदस्यता', '9876543214'),
      plan: { name: '1 Time Meal Plan' },
    },
    {
      id: 'sub-paused-excluded',
      status: 'PAUSED',
      endDate: new Date('2026-12-17T10:00:00.000Z'),
      customer: customerActive('c6', 'थांबवलेली सदस्यता', '9876543215'),
      plan: { name: '1 Time Meal Plan' },
    },
    {
      id: 'sub-inactive-user-excluded',
      status: 'ACTIVE',
      endDate: new Date('2026-12-17T10:00:00.000Z'),
      customer: {
        id: 'c7',
        name: 'बंद खाते',
        customerCode: 'BMW-c7',
        phone: '9876543216',
        status: 'ACTIVE',
        user: { isActive: false },
      },
      plan: { name: '1 Time Meal Plan' },
    },
  ];

  const { db } = createReminderMockDb({ subscriptions });
  const summary = await generateDailyOwnerReminders({ db, referenceDate: refDate });

  assert.equal(summary.targetExpiryDateKey, '2026-12-17');
  assert.equal(summary.expiryCount, 1);
  assert.equal(summary.generatedCount, 1);
  assert.equal(summary.generatedReminders[0].customerId, 'c1');
  assert.equal(
    summary.generatedReminders[0].metadata.reminderCategory,
    REMINDER_CATEGORY.SUBSCRIPTION_EXPIRY_3D
  );
  assert.equal(summary.generatedReminders[0].deliveryStatus, 'PENDING');
});

test('Cases 5-7: Aggregates unpaid invoice balances accurately and excludes PAID, CANCELLED, and zero-balance invoices', async () => {
  const refDate = new Date('2026-12-14T02:30:00.000Z');
  const custA = {
    id: 'c-due-multi',
    name: 'संदीप मोरे',
    customerCode: 'BMW-201',
    phone: '+91 98220 11223',
    status: 'ACTIVE',
    user: { isActive: true },
  };
  const custPaid = {
    id: 'c-paid-only',
    name: 'प्रियांका देशमुख',
    customerCode: 'BMW-202',
    phone: '9822011224',
    status: 'ACTIVE',
    user: { isActive: true },
  };

  const invoices = [
    {
      id: 'inv-1',
      invoiceNumber: 'INV-101',
      customerId: custA.id,
      status: 'PARTIALLY_PAID',
      balanceDue: 1250.5,
      customer: custA,
    },
    {
      id: 'inv-2',
      invoiceNumber: 'INV-102',
      customerId: custA.id,
      status: 'OVERDUE',
      balanceDue: 1800,
      customer: custA,
    },
    {
      id: 'inv-3-paid-ignored',
      invoiceNumber: 'INV-103',
      customerId: custA.id,
      status: 'PAID',
      balanceDue: 500, // Even if stale number exists, PAID must be ignored
      customer: custA,
    },
    {
      id: 'inv-4-cancelled-ignored',
      invoiceNumber: 'INV-104',
      customerId: custA.id,
      status: 'CANCELLED',
      balanceDue: 900,
      customer: custA,
    },
    {
      id: 'inv-5-zero-excluded',
      invoiceNumber: 'INV-105',
      customerId: custPaid.id,
      status: 'PENDING',
      balanceDue: 0,
      customer: custPaid,
    },
  ];

  const { db } = createReminderMockDb({ invoices });
  const summary = await generateDailyOwnerReminders({ db, referenceDate: refDate });

  assert.equal(summary.paymentCount, 1);
  assert.equal(summary.generatedCount, 1);
  const dueReminder = summary.generatedReminders[0];
  assert.equal(dueReminder.customerId, 'c-due-multi');
  assert.equal(dueReminder.metadata.pendingAmount, 3050.5);
  assert.deepEqual(dueReminder.metadata.invoiceNumbers, ['INV-101', 'INV-102']);
  assert.match(dueReminder.message, /₹3,050\.5/);
});

test('Cases 8-10: Indian phone normalization, missing/invalid phone exclusion, Marathi text & safe wa.me encoding', () => {
  assert.equal(normalizeIndianWhatsAppNumber('9876543210'), '919876543210');
  assert.equal(normalizeIndianWhatsAppNumber('+91 98765-43210'), '919876543210');
  assert.equal(normalizeIndianWhatsAppNumber('09876543210'), '919876543210');
  assert.equal(normalizeIndianWhatsAppNumber('00919876543210'), '919876543210');

  // Missing or invalid numbers never invented
  assert.equal(normalizeIndianWhatsAppNumber(null), null);
  assert.equal(normalizeIndianWhatsAppNumber('12345'), null);
  assert.equal(normalizeIndianWhatsAppNumber('1234567890'), null); // Starts with 1 (invalid Indian mobile)

  const invalidLink = buildWaMeUrl('12345', 'नमस्कार');
  assert.deepEqual(invalidLink, { valid: false, waNumber: null, waUrl: null });

  const expiryMsg = buildExpiryReminderMessage({
    customerName: 'अजय शिंदे',
    expiryDateDisplay: formatDateDDMMYYYYIST('2026-12-17'),
  });
  assert.match(expiryMsg, /अजय शिंदे/);
  assert.match(expiryMsg, /17\/12\/2026/);
  assert.match(expiryMsg, /बारामती मेसवाल्याशी संपर्क साधावा/);

  const dueMsg = buildPendingDueReminderMessage({
    customerName: 'अजय शिंदे',
    pendingAmount: 1800,
  });
  assert.match(dueMsg, /₹1,800/);

  const validLink = buildWaMeUrl('09876543210', expiryMsg);
  assert.equal(validLink.valid, true);
  assert.equal(validLink.waNumber, '919876543210');
  assert.ok(validLink.waUrl.startsWith('https://wa.me/919876543210?text='));
  assert.equal(decodeURIComponent(validLink.waUrl.split('?text=')[1]), expiryMsg);
});

test('Cases 11-12: Duplicate prevention & idempotency preserve original records without altering subscriptions or invoices', async () => {
  const refDate = new Date('2026-12-14T02:30:00.000Z');
  const customer = {
    id: 'c-dup',
    name: 'विजय जाधव',
    customerCode: 'BMW-301',
    phone: '9988776655',
    status: 'ACTIVE',
    user: { isActive: true },
  };
  const subscriptions = [
    {
      id: 'sub-dup',
      status: 'ACTIVE',
      endDate: new Date('2026-12-17T12:00:00.000Z'),
      customer,
      plan: { name: '1 Time Meal Plan' },
    },
  ];
  const invoices = [
    {
      id: 'inv-dup',
      invoiceNumber: 'INV-301',
      customerId: customer.id,
      status: 'OVERDUE',
      balanceDue: 1800,
      customer,
    },
  ];

  const { db, store } = createReminderMockDb({ subscriptions, invoices });

  const firstRun = await generateDailyOwnerReminders({ db, referenceDate: refDate });
  assert.equal(firstRun.generatedCount, 2); // 1 expiry + 1 due
  assert.equal(store.notifications.length, 2);

  // Re-run on same day must be 100% idempotent
  const secondRun = await generateDailyOwnerReminders({ db, referenceDate: refDate });
  assert.equal(secondRun.generatedCount, 0);
  assert.equal(secondRun.skippedDuplicatesCount, 2);
  assert.equal(store.notifications.length, 2);

  // Subscriptions & invoices remain untouched
  assert.equal(store.subscriptions[0].status, 'ACTIVE');
  assert.equal(store.invoices[0].balanceDue, 1800);
});

test('Case 13: Concurrent multi-instance execution respects PostgreSQL advisory lock', async () => {
  const refDate = new Date('2026-12-14T02:30:00.000Z');
  const { db: lockedDb, store: lockedStore } = createReminderMockDb({
    lockAcquired: false,
    subscriptions: [
      {
        id: 'sub-1',
        status: 'ACTIVE',
        endDate: new Date('2026-12-17T12:00:00.000Z'),
        customer: {
          id: 'c-lock',
          name: 'टेस्ट',
          customerCode: 'BMW-401',
          phone: '9876543210',
          status: 'ACTIVE',
          user: { isActive: true },
        },
        plan: { name: '1 Time Meal Plan' },
      },
    ],
  });

  const lockResult = await runDailyRemindersJob({ db: lockedDb, referenceDate: refDate });
  assert.equal(lockResult.executed, false);
  assert.equal(lockResult.skippedBecauseLocked, true);
  assert.equal(lockedStore.notifications.length, 0);
  assert.equal(lockedStore.unlockCalls, 0);

  let ran = false;
  const unlockedResult = await withAdvisoryLock(
    800001,
    'TestLock',
    async () => {
      ran = true;
      return 'ok';
    },
    createReminderMockDb({ lockAcquired: true }).db
  );
  assert.equal(ran, true);
  assert.equal(unlockedResult.executed, true);
  assert.equal(unlockedResult.result, 'ok');
});

test('Case 14: Owner-only authorization blocks CUSTOMER/STAFF, and markOwnerReminderHandled never auto-marks invoices paid', async () => {
  const guard = authorize(['SUPER_ADMIN', 'ADMIN']);

  const runGuard = (role) =>
    new Promise((resolve) => {
      const req = { user: { id: 'u1', role } };
      let statusCode = 200;
      let body = null;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(payload) {
          body = payload;
          resolve({ allowed: false, statusCode, body });
        },
      };
      guard(req, res, () => resolve({ allowed: true, statusCode: 200 }));
    });

  assert.equal((await runGuard('CUSTOMER')).statusCode, 403);
  assert.equal((await runGuard('STAFF')).statusCode, 403);
  assert.equal((await runGuard('ADMIN')).allowed, true);
  assert.equal((await runGuard('SUPER_ADMIN')).allowed, true);

  const { db, store } = createReminderMockDb({
    invoices: [
      {
        id: 'inv-keep-unpaid',
        invoiceNumber: 'INV-501',
        customerId: 'c-owner',
        status: 'PENDING',
        balanceDue: 3500,
        customer: {
          id: 'c-owner',
          name: 'रोहित पवार',
          customerCode: 'BMW-501',
          phone: '9876543219',
          status: 'ACTIVE',
          user: { isActive: true },
        },
      },
    ],
  });

  await generateDailyOwnerReminders({
    db,
    referenceDate: new Date('2026-12-14T02:30:00.000Z'),
  });
  const listBefore = await listOwnerReminders({ db });
  assert.equal(listBefore.length, 1);
  assert.equal(listBefore[0].handledByOwner, false);
  assert.equal(listBefore[0].deliveryStatus, 'PENDING');

  const updated = await markOwnerReminderHandled({
    db,
    notificationId: listBefore[0].id,
    ownerUserId: 'admin-1',
    handled: true,
  });
  assert.equal(updated.handledByOwner, true);
  assert.ok(updated.handledAt);
  // Invoice remains untouched PENDING/3500, and deliveryStatus stays PENDING (never auto-sent)
  assert.equal(updated.deliveryStatus, 'PENDING');
  assert.equal(store.invoices[0].status, 'PENDING');
  assert.equal(store.invoices[0].balanceDue, 3500);
});
