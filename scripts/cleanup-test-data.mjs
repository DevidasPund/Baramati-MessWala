/**
 * MessMate – Safe Test Data Identification & Cleanup Script
 *
 * SAFETY GUARANTEES:
 * 1. Defaults to DRY RUN mode (no database writes or deletions).
 * 2. Refuses to run if DATABASE_URL points to Supabase or any non-local host,
 *    or if NODE_ENV === 'production'.
 * 3. Requires BOTH `--execute` AND `--confirm=DELETE_TEST_DATA_CONFIRMED`
 *    to perform any deletion.
 * 4. Deletes ONLY records positively matching synthetic test patterns inside
 *    a Prisma transaction respecting foreign-key dependencies.
 */

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { PrismaClient } = require('../backend/node_modules/@prisma/client');

const args = process.argv.slice(2);
const isExecute = args.includes('--execute');
const confirmArg = args.find((a) => a.startsWith('--confirm='));
const confirmPhrase = confirmArg ? confirmArg.split('=')[1] : '';
const CONFIRM_REQUIRED = 'DELETE_TEST_DATA_CONFIRMED';

const dbUrl = process.env.DATABASE_URL || '';
if (!dbUrl) {
  console.error('ERROR: DATABASE_URL is not set. Run with: node --env-file=backend/.env.staging scripts/cleanup-test-data.mjs');
  process.exit(1);
}

let parsedHost = '';
try {
  parsedHost = new URL(dbUrl).hostname.toLowerCase();
} catch {
  console.error('ERROR: Invalid DATABASE_URL format.');
  process.exit(1);
}

const isLocalHost = parsedHost === '127.0.0.1' || parsedHost === 'localhost';
if (
  process.env.NODE_ENV === 'production' ||
  dbUrl.toLowerCase().includes('supabase') ||
  !isLocalHost
) {
  console.error(`REFUSED: Cleanup script is strictly blocked on non-local/production databases (host=${parsedHost}).`);
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: { db: { url: dbUrl } },
});

const TEST_EMAIL_RE = /^(e2e-|qa-|test-|dummy|student\d+@)/i;
const TEST_NAME_RE = /^(e2e |qa |test |dummy |student \d+)/i;
const TEST_CODE_RE = /^(E2E-|QA-|TEST-|BMW-2026-9\d{2}$)/i;

async function findTestData() {
  const allCustomers = await prisma.customer.findMany({
    include: { user: { select: { id: true, email: true } } },
  });
  const testCustomers = allCustomers.filter(
    (c) =>
      TEST_CODE_RE.test(c.customerCode || '') ||
      TEST_NAME_RE.test(c.name || '') ||
      TEST_EMAIL_RE.test(c.email || '') ||
      TEST_EMAIL_RE.test(c.user?.email || '')
  );
  const testCustomerIds = testCustomers.map((c) => c.id);

  const allStaff = await prisma.staff.findMany({
    include: { user: { select: { id: true, email: true } } },
  });
  const testStaff = allStaff.filter(
    (s) =>
      TEST_CODE_RE.test(s.staffCode || '') ||
      TEST_NAME_RE.test(s.name || '') ||
      TEST_EMAIL_RE.test(s.user?.email || '')
  );

  const [payments, attendance, subscriptions, mealRequests, complaints] = testCustomerIds.length
    ? await Promise.all([
        prisma.payment.findMany({ where: { customerId: { in: testCustomerIds } }, select: { id: true, paymentNumber: true, amount: true, status: true, customerId: true } }),
        prisma.attendance.findMany({ where: { customerId: { in: testCustomerIds } }, select: { id: true, date: true, mealType: true, customerId: true } }),
        prisma.subscription.findMany({ where: { customerId: { in: testCustomerIds } }, select: { id: true, status: true, customerId: true } }),
        prisma.mealRequest.findMany({ where: { customerId: { in: testCustomerIds } }, select: { id: true, requestType: true, customerId: true } }),
        prisma.complaint.findMany({ where: { customerId: { in: testCustomerIds } }, select: { id: true, complaintNumber: true, customerId: true } }),
      ])
    : [[], [], [], [], []];

  const userIds = Array.from(
    new Set([
      ...testCustomers.map((c) => c.userId).filter(Boolean),
      ...testStaff.map((s) => s.userId).filter(Boolean),
    ])
  );

  return {
    testCustomers,
    testStaff,
    payments,
    attendance,
    subscriptions,
    mealRequests,
    complaints,
    userIds,
    testCustomerIds,
    testStaffIds: testStaff.map((s) => s.id),
  };
}

async function main() {
  const report = await findTestData();

  console.log('=== MessMate Test Data Cleanup Report ===');
  console.log(`Mode: ${isExecute && confirmPhrase === CONFIRM_REQUIRED ? 'EXECUTE' : 'DRY RUN (No changes will be made)'}`);
  console.log(`Target Host: ${parsedHost}`);
  console.log(`Test Customers (${report.testCustomers.length}):`, report.testCustomers.map((c) => `${c.customerCode} (${c.name}) [${c.id}]`));
  console.log(`Test Staff (${report.testStaff.length}):`, report.testStaff.map((s) => `${s.staffCode} (${s.name}) [${s.id}]`));
  console.log(`Related Payments: ${report.payments.length}`);
  console.log(`Related Attendance: ${report.attendance.length}`);
  console.log(`Related Subscriptions: ${report.subscriptions.length}`);
  console.log(`Related Meal Requests: ${report.mealRequests.length}`);
  console.log(`Related Complaints: ${report.complaints.length}`);

  if (!isExecute) {
    console.log('\nDRY RUN complete. To actually delete these test records, pass:');
    console.log(`  --execute --confirm=${CONFIRM_REQUIRED}`);
    return;
  }

  if (confirmPhrase !== CONFIRM_REQUIRED) {
    console.error(`\nABORTED: Missing or invalid confirmation phrase. Expected --confirm=${CONFIRM_REQUIRED}`);
    process.exit(1);
  }

  await prisma.$transaction(async (tx) => {
    if (report.testCustomerIds.length > 0) {
      await tx.payment.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.invoice.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.attendance.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.extraMeal.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.mealRequest.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.complaint.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.feedback.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.notification.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.dailyDabba.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.subscription.deleteMany({ where: { customerId: { in: report.testCustomerIds } } });
      await tx.customer.deleteMany({ where: { id: { in: report.testCustomerIds } } });
    }
    if (report.testStaffIds.length > 0) {
      await tx.staff.deleteMany({ where: { id: { in: report.testStaffIds } } });
    }
    if (report.userIds.length > 0) {
      await tx.user.deleteMany({ where: { id: { in: report.userIds } } });
    }
  });

  console.log('\nTest data deletion completed safely inside a transaction.');
}

main()
  .catch((err) => {
    console.error('Cleanup failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
