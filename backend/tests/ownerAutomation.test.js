import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { getTodayIST, getStartOfDayIST } from '../src/utils/timezone.js';
import { whatsappService } from '../src/integrations/whatsapp.js';
import {
  addDaysToDateKey,
  diffISTCalendarDays,
  toISTDateKey,
  runSubscriptionExpiryReminders,
  generateDailyOwnerSummary,
  formatOwnerSummaryWhatsApp,
  sendNightlyOwnerSummary,
} from '../src/services/ownerAutomation.service.js';
import {
  validateBackupFile,
  pruneOldLocalBackups,
  performDatabaseBackup,
  notifyOwnerBackupFailure,
} from '../src/utils/backupService.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanIds = [];
const tempDirs = [];

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdCustomerIds.length > 0) {
    await prisma.notification.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.payment.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.invoice.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.extraMeal.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.mealRequest.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.attendance.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanIds.length > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: createdPlanIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.staff.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.auditLog.deleteMany({
    where: { action: { in: ['DATABASE_BACKUP_SUCCESS', 'DATABASE_BACKUP_FAILURE', 'NIGHTLY_OWNER_SUMMARY_SENT'] } },
  });
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup error
    }
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Owner Operations Automation: Reminders, Expiry, Daily Summary, Backup Retention/Validation & Ping', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('AutoPass@123', 10);
  const todayStr = getTodayIST();

  const adminUser = await prisma.user.create({
    data: { email: `auto_admin_${suffix}@test.local`, passwordHash: pwHash, role: 'ADMIN', isActive: true },
  });
  const staffUser = await prisma.user.create({
    data: {
      email: `auto_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: { create: { staffCode: `AUTO-ST-${suffix}`, name: 'Auto Staff', phone: `9333${String(suffix).slice(-6)}` } },
    },
  });
  createdUserIds.push(adminUser.id, staffUser.id);

  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });

  const twoMealPlan = await prisma.subscriptionPlan.create({
    data: {
      name: `Auto 2 Meal ${suffix}`,
      code: `AUTO-2M-${suffix}`,
      durationDays: 30,
      price: 3500,
      includedMeals: ['LUNCH', 'DINNER'],
    },
  });
  createdPlanIds.push(twoMealPlan.id);

  const makeCustomer = async (tag, phoneTail, status = 'ACTIVE') => {
    const u = await prisma.user.create({
      data: { email: `auto_${tag}_${suffix}@test.local`, passwordHash: pwHash, role: 'CUSTOMER', isActive: true },
    });
    createdUserIds.push(u.id);
    const c = await prisma.customer.create({
      data: {
        userId: u.id,
        customerCode: `BMW-AU-${tag.toUpperCase()}-${String(suffix).slice(-4)}`,
        name: `Auto ${tag} ${suffix}`,
        phone: `91${phoneTail}${String(suffix).slice(-6)}`,
        qrToken: `bmw_qr_auto_${tag}_${suffix}`,
        status,
      },
    });
    createdCustomerIds.push(c.id);
    return { user: u, cust: c, token: generateToken({ userId: u.id, role: 'CUSTOMER' }) };
  };

  const c3Day = await makeCustomer('3d', '11');
  const c1Day = await makeCustomer('1d', '22');
  const cOverdue = await makeCustomer('ov', '33');
  const cPendingReg = await makeCustomer('pr', '44', 'PENDING_APPROVAL');

  const endIn3Days = new Date(`${addDaysToDateKey(todayStr, 3)}T23:59:59+05:30`);
  const endIn1Day = new Date(`${addDaysToDateKey(todayStr, 1)}T23:59:59+05:30`);
  const activeStart = new Date(`${addDaysToDateKey(todayStr, -10)}T00:00:00+05:30`);

  const sub3Day = await prisma.subscription.create({
    data: { customerId: c3Day.cust.id, planId: twoMealPlan.id, startDate: activeStart, endDate: endIn3Days, amount: 3500, status: 'ACTIVE' },
  });
  const sub1Day = await prisma.subscription.create({
    data: { customerId: c1Day.cust.id, planId: twoMealPlan.id, startDate: activeStart, endDate: endIn1Day, amount: 3500, status: 'ACTIVE' },
  });

  // Seed one previously FAILED 1-day notification for sub1Day to confirm safe retry succeeds without skipping failed attempts
  await prisma.notification.create({
    data: {
      customerId: c1Day.cust.id,
      title: 'Failed 1d attempt',
      message: 'Previous failure',
      type: 'RENEWAL_REMINDER',
      channel: 'BOTH',
      deliveryStatus: 'FAILED',
      metadata: { subscriptionId: sub1Day.id, thresholdDays: 1 },
    },
  });

  // Overdue invoice for cOverdue (due yesterday IST)
  const [yr, mo] = todayStr.split('-').map(Number);
  const dueYesterday = new Date(`${addDaysToDateKey(todayStr, -1)}T00:00:00+05:30`);
  const overdueInv = await prisma.invoice.create({
    data: {
      invoiceNumber: `INV-AUTO-${suffix}`,
      customerId: cOverdue.cust.id,
      billingMonth: mo,
      billingYear: yr,
      periodStart: activeStart,
      periodEnd: endIn3Days,
      subscriptionAmount: 1800,
      totalAmount: 1800,
      paidAmount: 0,
      balanceDue: 1800,
      status: 'OVERDUE',
      dueDate: dueYesterday,
    },
  });

  // Attendance + Payment for today's summary verification
  await prisma.attendance.create({
    data: {
      customerId: c3Day.cust.id,
      mealType: 'LUNCH',
      date: todayStr,
      method: 'MANUAL_ADMIN',
    },
  });
  await prisma.payment.createMany({
    data: [
      { paymentNumber: `PAY-AU-C-${suffix}`, customerId: c3Day.cust.id, amount: 1800, paymentMethod: 'CASH', status: 'VERIFIED' },
      { paymentNumber: `PAY-AU-U-${suffix}`, customerId: c1Day.cust.id, amount: 3500, paymentMethod: 'UPI', status: 'VERIFIED', notes: 'UPI counter' },
    ],
  });

  await t.test('1. /api/ping works cleanly without touching database & /api/admin endpoints enforce ADMIN RBAC', async () => {
    const pingRes = await fetch(`${baseUrl}/api/ping`);
    assert.equal(pingRes.status, 200);
    assert.deepEqual(await pingRes.json(), { ok: true });

    for (const ep of ['/api/admin/daily-summary', '/api/admin/backup-status', '/api/admin/reminders/overdue']) {
      const unauth = await fetch(`${baseUrl}${ep}`);
      assert.equal(unauth.status, 401);

      const custDenied = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${c3Day.token}` } });
      assert.equal(custDenied.status, 403);

      const staffDenied = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${staffToken}` } });
      assert.equal(staffDenied.status, 403);

      const adminOk = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${adminToken}` } });
      assert.equal(adminOk.status, 200);
    }
  });

  await t.test('2. Overdue payment reminder generates UPI + wa.me Marathi links and deduplicates same-day', async () => {
    const prevRes = await fetch(`${baseUrl}/api/admin/reminders/overdue`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(prevRes.status, 200);
    const prevJson = await prevRes.json();
    const target = prevJson.data.reminders.find((r) => r.invoiceId === overdueInv.id);
    assert.ok(target);
    assert.ok(target.upiLink.startsWith('upi://pay?'));
    assert.ok(target.waMeUrl.startsWith(`https://wa.me/91${cOverdue.cust.phone}?text=`));
    assert.equal(target.remindedToday, false);

    // Send first time
    const send1 = await fetch(`${baseUrl}/api/admin/reminders/overdue/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ invoiceIds: [overdueInv.id] }),
    });
    assert.equal(send1.status, 200);
    const send1Json = await send1.json();
    assert.equal(send1Json.data.sentCount, 1);

    // Second send same day MUST skip duplicate
    const send2 = await fetch(`${baseUrl}/api/admin/reminders/overdue/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ invoiceIds: [overdueInv.id] }),
    });
    assert.equal(send2.status, 200);
    const send2Json = await send2.json();
    assert.equal(send2Json.data.sentCount, 0);
    assert.equal(send2Json.data.skippedCount, 1);

    // Preview shows remindedToday: true
    const afterPrev = await fetch(`${baseUrl}/api/admin/reminders/overdue`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const afterTarget = (await afterPrev.json()).data.reminders.find((r) => r.invoiceId === overdueInv.id);
    assert.equal(afterTarget.remindedToday, true);
  });

  await t.test('3. Three-day & one-day expiry reminders notify once (and failed attempt retries safely)', async () => {
    const run1 = await runSubscriptionExpiryReminders({ baseDateKey: todayStr, targetDays: [3, 1] });
    const hit3 = run1.results.filter((r) => r.subscriptionId === sub3Day.id);
    const hit1 = run1.results.filter((r) => r.subscriptionId === sub1Day.id);
    assert.equal(hit3.length, 1, '3-day expiry reminder must be sent once');
    assert.equal(hit1.length, 1, '1-day expiry reminder must retry cleanly after FAILED record and send once');

    // Immediate second run must NOT duplicate either 3d or 1d
    const run2 = await runSubscriptionExpiryReminders({ baseDateKey: todayStr, targetDays: [3, 1] });
    const dup3 = run2.results.filter((r) => r.subscriptionId === sub3Day.id);
    const dup1 = run2.results.filter((r) => r.subscriptionId === sub1Day.id);
    assert.equal(dup3.length, 0);
    assert.equal(dup1.length, 0);
  });

  await t.test('4. Daily summary aggregates meals, collections, dues, pending regs & formats <=15 lines with DB dedup', async () => {
    const summary = await generateDailyOwnerSummary(todayStr);
    assert.ok(summary.mealsToday.lunch.served >= 1);
    assert.ok(summary.mealsToday.lunch.expected >= 2);
    assert.ok(summary.collectionsToday.cash >= 1800);
    assert.ok(summary.collectionsToday.upi >= 3500);
    assert.ok(summary.dues.totalOutstanding >= 1800);
    assert.ok(summary.dues.overdueCustomersCount >= 1);
    assert.ok(summary.subscriptions.expiringWithin3Days >= 2);
    assert.ok(summary.registrations.pendingApprovalTotal >= 1);
    assert.ok(summary.tomorrowCooking.totalMealsEstimated >= 2);

    const formatted = formatOwnerSummaryWhatsApp(summary);
    const lineCount = formatted.split('\n').length;
    assert.ok(lineCount <= 15, `Owner WhatsApp summary has ${lineCount} lines (must be <= 15)`);

    const send1 = await sendNightlyOwnerSummary({ targetDateStr: todayStr });
    assert.equal(send1.skipped, false);
    const send2 = await sendNightlyOwnerSummary({ targetDateStr: todayStr });
    assert.equal(send2.skipped, true, 'Nightly summary must deduplicate on same IST date');
  });

  await t.test('5. Backup retention keeps newest 14 valid backups & rejects/alerts on validation failures', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'messmate-bkp-'));
    tempDirs.push(tmpDir);

    // Seed 16 synthetic valid JSON backups with ascending timestamps
    for (let i = 1; i <= 16; i++) {
      const fName = `backup-2026-12-${String(i).padStart(2, '0')}_02-00-00.json`;
      const fPath = path.join(tmpDir, fName);
      fs.writeFileSync(fPath, JSON.stringify({ data: { customers: [] }, counts: { customers: 0 } }), 'utf8');
      const ts = new Date(Date.now() - (20 - i) * 3600000);
      fs.utimesSync(fPath, ts, ts);
    }

    const pruneRes = pruneOldLocalBackups(tmpDir, 14);
    assert.equal(pruneRes.validCount, 14);
    assert.equal(pruneRes.deleted.length, 2);
    const remaining = fs.readdirSync(tmpDir).sort();
    assert.equal(remaining.length, 14);
    assert.ok(!remaining.includes('backup-2026-12-01_02-00-00.json'));
    assert.ok(!remaining.includes('backup-2026-12-02_02-00-00.json'));

    // Full backup execution into tmpDir produces 15 -> retains newest 14 valid
    const bkpRes = await performDatabaseBackup('UNIT_TEST', { backupDir: tmpDir, maxBackups: 14 });
    assert.equal(bkpRes.success, true);
    assert.equal(bkpRes.totalBackupsRetained, 14);

    // Validate .dump format safely without JSON.parse
    const validDump = path.join(tmpDir, 'test-archive.dump');
    fs.writeFileSync(validDump, Buffer.from('PGDMP\x01\x0f\x00testbinarypayload', 'latin1'));
    const dumpCheck = validateBackupFile(validDump);
    assert.equal(dumpCheck.valid, true);
    assert.equal(dumpCheck.format, 'pg_dump');

    // Corrupt JSON + corrupt .dump + 0-byte checks
    const badJson = path.join(tmpDir, 'corrupt.json');
    fs.writeFileSync(badJson, '{not-valid-json', 'utf8');
    assert.equal(validateBackupFile(badJson).valid, false);

    const badDump = path.join(tmpDir, 'corrupt.dump');
    fs.writeFileSync(badDump, Buffer.from('NOT_PGDMP_HEADER', 'utf8'));
    assert.equal(validateBackupFile(badDump).valid, false);

    // Alert trigger on backup failure logs audit event safely without throwing
    const alertRes = await notifyOwnerBackupFailure({
      errorMessage: 'Corrupt backup test',
      triggeredBy: 'TEST_SUITE',
      fileName: 'corrupt.json',
    });
    assert.equal(alertRes.alerted, true);
  });

  await t.test('6. WhatsApp disabled/mock mode never throws & Asia/Kolkata date boundaries handle UTC midnight crossover', async () => {
    const directRes = await whatsappService.sendDirectText({
      phone: '9822334455',
      message: 'Test mock alert',
      label: 'UNIT_TEST',
    });
    assert.equal(directRes.status, 'MOCKED');

    // 2026-12-14T20:00:00Z is 2026-12-15 01:30 AM IST (next day in Asia/Kolkata!)
    const utcEvening = new Date('2026-12-14T20:00:00.000Z');
    const istKey = toISTDateKey(utcEvening);
    assert.equal(istKey, '2026-12-15');
    assert.equal(diffISTCalendarDays('2026-12-18', istKey), 3);
    assert.equal(diffISTCalendarDays('2026-12-16', istKey), 1);

    const istStart = getStartOfDayIST('2026-12-15');
    assert.equal(istStart.toISOString(), '2026-12-14T18:30:00.000Z');
  });
});
