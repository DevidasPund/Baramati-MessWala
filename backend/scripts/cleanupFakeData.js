/**
 * MessMate Safe Fake/Dummy Data Inspection & Transactional Cleanup Script
 *
 * SAFETY DEFAULTS:
 * - Runs in READ-ONLY DRY-RUN mode by default.
 * - Requires BOTH `--execute` and `--confirm-db=<current_database>` to mutate anything.
 * - Refuses to execute against non-local/production databases unless `--allow-production-confirmed` is ALSO passed.
 * - Prints exact candidate IDs, foreign-key impact counts, and SQL preview statements before any mutation.
 */
import 'dotenv/config';
import prisma from '../src/config/db.js';

const FAKE_PAYMENT_REF_REGEX = '^(FAKE|DUMMY|SAMPLE|PLACEHOLDER|TEST_?UTR)';
const DUMMY_EMAIL_REGEX = '(@test\\.local$|@example\\.com$|dummy.*@|fake.*@)';
const DUMMY_NAME_REGEX = '^(Test Student|Dummy Customer|Fake User|Perf Test|QA Test)';

const parseCliArgs = (argv) => {
  const args = new Set(argv);
  const getValue = (prefix) => {
    const found = argv.find((a) => a.startsWith(prefix));
    return found ? found.slice(prefix.length) : '';
  };
  return {
    execute: args.has('--execute'),
    allowProductionConfirmed: args.has('--allow-production-confirmed'),
    confirmDb: getValue('--confirm-db='),
    extraPhones: getValue('--phones=')
      .split(',')
      .map((s) => s.replace(/\D/g, '').slice(-10))
      .filter((s) => s.length === 10),
    extraRefs: getValue('--utrs=')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
};

export const findFakeDataCandidates = async (dbClient = prisma, options = {}) => {
  const { extraPhones = [], extraRefs = [] } = options;

  const [fakePayments, fakeCustomers] = await Promise.all([
    dbClient.payment.findMany({
      where: {
        OR: [
          { transactionRef: { equals: 'FAKE_UTR_99999999', mode: 'insensitive' } },
          { transactionRef: { startsWith: 'FAKE_', mode: 'insensitive' } },
          { transactionRef: { startsWith: 'DUMMY', mode: 'insensitive' } },
          { transactionRef: { startsWith: 'SAMPLE_', mode: 'insensitive' } },
          { transactionRef: { startsWith: 'TEST_UTR', mode: 'insensitive' } },
          ...(extraRefs.length > 0 ? [{ transactionRef: { in: extraRefs } }] : []),
        ],
      },
      select: {
        id: true,
        paymentNumber: true,
        customerId: true,
        invoiceId: true,
        amount: true,
        transactionRef: true,
        status: true,
        createdAt: true,
      },
    }),
    dbClient.customer.findMany({
      where: {
        user: { role: 'CUSTOMER' },
        OR: [
          { email: { endsWith: '@test.local', mode: 'insensitive' } },
          { email: { endsWith: '@example.com', mode: 'insensitive' } },
          { name: { startsWith: 'Dummy Customer', mode: 'insensitive' } },
          { name: { startsWith: 'Fake User', mode: 'insensitive' } },
          ...(extraPhones.length > 0 ? [{ phone: { in: extraPhones } }] : []),
        ],
      },
      select: {
        id: true,
        userId: true,
        customerCode: true,
        name: true,
        phone: true,
        status: true,
        _count: {
          select: {
            subscriptions: true,
            attendance: true,
            invoices: true,
            payments: true,
            extraMeals: true,
            mealRequests: true,
            notifications: true,
            feedback: true,
            complaints: true,
          },
        },
      },
    }),
  ]);

  const customerIds = fakeCustomers.map((c) => c.id);
  const standaloneFakePayments = fakePayments.filter((p) => !customerIds.includes(p.customerId));

  return {
    fakePayments,
    standaloneFakePayments,
    fakeCustomers,
  };
};

export const buildCleanupSqlPreview = ({ standaloneFakePayments, fakeCustomers }) => {
  const statements = [];
  if (standaloneFakePayments.length > 0) {
    const payIds = standaloneFakePayments.map((p) => `'${p.id}'`).join(', ');
    statements.push(`DELETE FROM "Payment" WHERE "id" IN (${payIds});`);
  }
  if (fakeCustomers.length > 0) {
    const custIds = fakeCustomers.map((c) => `'${c.id}'`).join(', ');
    const userIds = fakeCustomers.map((c) => `'${c.userId}'`).join(', ');
    statements.push(`-- Cascades Subscriptions, Attendance, Invoices, Payments, MealRequests, Notifications, ExtraMeals via FK:`);
    statements.push(`DELETE FROM "Customer" WHERE "id" IN (${custIds});`);
    statements.push(`DELETE FROM "User" WHERE "id" IN (${userIds}) AND "role" = 'CUSTOMER';`);
  }
  return statements;
};

const runCli = async () => {
  const opts = parseCliArgs(process.argv.slice(2));
  const [identity] = await prisma.$queryRaw`
    SELECT current_database() AS db_name, inet_server_addr()::text AS server_addr
  `;

  const dbName = identity?.db_name || 'unknown';
  const dbUrl = process.env.DATABASE_URL || '';
  const isLocalHost =
    dbUrl.includes('127.0.0.1') ||
    dbUrl.includes('localhost') ||
    dbName.includes('staging');

  console.log('=== MessMate Fake/Dummy Data Cleanup Audit ===');
  console.log(`Mode            : ${opts.execute ? 'EXECUTE (TRANSACTIONAL)' : 'DRY-RUN (READ-ONLY)'}`);
  console.log(`Target Database : ${dbName} (${isLocalHost ? 'LOCAL/STAGING' : 'REMOTE / PRODUCTION'})`);

  const candidates = await findFakeDataCandidates(prisma, opts);
  const sqlPreview = buildCleanupSqlPreview(candidates);

  console.log(`Fake Payments Found  : ${candidates.fakePayments.length} (standalone: ${candidates.standaloneFakePayments.length})`);
  if (candidates.standaloneFakePayments.length > 0) {
    console.table(
      candidates.standaloneFakePayments.map((p) => ({
        paymentNumber: p.paymentNumber,
        amount: Number(p.amount),
        transactionRef: p.transactionRef,
        status: p.status,
      }))
    );
  }

  console.log(`Fake Customers Found : ${candidates.fakeCustomers.length}`);
  if (candidates.fakeCustomers.length > 0) {
    console.table(
      candidates.fakeCustomers.map((c) => ({
        code: c.customerCode,
        name: c.name,
        status: c.status,
        subs: c._count.subscriptions,
        invoices: c._count.invoices,
        payments: c._count.payments,
        attendance: c._count.attendance,
      }))
    );
  }

  console.log('\n--- SQL Preview ---');
  if (sqlPreview.length === 0) {
    console.log('-- No matching fake payments or dummy customer records found.');
  } else {
    sqlPreview.forEach((line) => console.log(line));
  }

  if (!opts.execute) {
    console.log('\n[DRY-RUN COMPLETE] Zero records modified. Re-run with --execute --confirm-db=' + dbName + ' after explicit approval.');
    return;
  }

  if (opts.confirmDb !== dbName) {
    throw new Error(`Safety abort: --confirm-db=${dbName} is required to execute cleanup.`);
  }

  if (!isLocalHost && !opts.allowProductionConfirmed) {
    throw new Error('Safety abort: remote/production database cleanup requires explicit --allow-production-confirmed flag.');
  }

  if (candidates.standaloneFakePayments.length === 0 && candidates.fakeCustomers.length === 0) {
    console.log('\nNothing to delete. Exiting cleanly.');
    return;
  }

  const deletedSummary = await prisma.$transaction(async (tx) => {
    let deletedPayments = 0;
    let deletedCustomers = 0;
    let deletedUsers = 0;

    if (candidates.standaloneFakePayments.length > 0) {
      const delPay = await tx.payment.deleteMany({
        where: { id: { in: candidates.standaloneFakePayments.map((p) => p.id) } },
      });
      deletedPayments = delPay.count;
    }

    if (candidates.fakeCustomers.length > 0) {
      const custIds = candidates.fakeCustomers.map((c) => c.id);
      const userIds = candidates.fakeCustomers.map((c) => c.userId);
      const delCust = await tx.customer.deleteMany({
        where: { id: { in: custIds } },
      });
      deletedCustomers = delCust.count;
      const delUsers = await tx.user.deleteMany({
        where: { id: { in: userIds }, role: 'CUSTOMER' },
      });
      deletedUsers = delUsers.count;
    }

    return { deletedPayments, deletedCustomers, deletedUsers };
  }, { maxWait: 15000, timeout: 35000 });

  console.log('\n[EXECUTE COMPLETE]', deletedSummary);
};

if (process.argv[1]?.endsWith('cleanupFakeData.js')) {
  runCli()
    .catch((err) => {
      console.error('[Cleanup Aborted]', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
