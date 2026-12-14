import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { isBcryptHash, ensureBcryptHash, validatePasswordPolicy } from '../src/utils/passwordPolicy.js';
import { validateTransactionRef } from '../src/utils/utrValidator.js';
import { buildMonthCalendarDays, getDaysInMonthUTC } from '../src/utils/attendanceCalendar.js';
import { extractCustomerNumber, generateNextPaymentNumber } from '../src/utils/paymentIdGenerator.js';
import { buildCleanupSqlPreview, findFakeDataCandidates } from '../scripts/cleanupFakeData.js';
import app from '../src/app.js';

describe('1. Password Hygiene & Bcrypt Integrity', () => {
  test('ensureBcryptHash hashes plaintext once and never double-hashes existing bcrypt hashes', async () => {
    const hash1 = await ensureBcryptHash('StrongPass@2026', 10);
    assert.ok(isBcryptHash(hash1));
    assert.strictEqual(await bcrypt.compare('StrongPass@2026', hash1), true);

    const hash2 = await ensureBcryptHash(hash1, 10);
    assert.strictEqual(hash2, hash1, 'Existing bcrypt hash must pass through unchanged');
  });

  test('validatePasswordPolicy blocks mobile numbers, last 4 digits, short or weak sequences', () => {
    assert.strictEqual(validatePasswordPolicy('12345').isValid, false);
    assert.strictEqual(validatePasswordPolicy('123456').isValid, false);
    assert.strictEqual(
      validatePasswordPolicy('9822334455', { phone: '9822334455' }).isValid,
      false
    );
    assert.strictEqual(
      validatePasswordPolicy('mess4455', { phone: '9822334455' }).isValid,
      false
    );
    assert.strictEqual(
      validatePasswordPolicy('MessMate#99', { phone: '9822334455' }).isValid,
      true
    );
  });
});

describe('2. UTR / Transaction Reference Validation', () => {
  test('Rejects empty required UTR, fake placeholders, repeated digits, and sequential numbers', () => {
    assert.strictEqual(validateTransactionRef('', { required: true }).valid, false);
    assert.strictEqual(validateTransactionRef('FAKE_UTR_99999999').valid, false);
    assert.strictEqual(validateTransactionRef('FAKE123456').valid, false);
    assert.strictEqual(validateTransactionRef('DUMMY9988').valid, false);
    assert.strictEqual(validateTransactionRef('999999999999').valid, false);
    assert.strictEqual(validateTransactionRef('000000000000').valid, false);
    assert.strictEqual(validateTransactionRef('123456789012').valid, false);
    assert.strictEqual(validateTransactionRef('12345').valid, false);
    assert.strictEqual(validateTransactionRef('invalid utr with spaces!').valid, false);
  });

  test('Accepts valid 12-digit UPI UTRs and standard alphanumeric bank references', () => {
    const upi = validateTransactionRef(' 412389012345 ', { required: true });
    assert.strictEqual(upi.valid, true);
    assert.strictEqual(upi.normalized, '412389012345');

    const bank = validateTransactionRef('NEFT-QE-781234');
    assert.strictEqual(bank.valid, true);
    assert.strictEqual(bank.normalized, 'NEFT-QE-781234');
  });
});

describe('3. Honest Attendance Calendar (No Synthetic ABSENT)', () => {
  test('Supports leap year Feb 2028 (29 days) and non-leap Feb 2026 (28 days)', () => {
    assert.strictEqual(getDaysInMonthUTC(2028, 2), 29);
    assert.strictEqual(getDaysInMonthUTC(2026, 2), 28);
  });

  test('Never marks missing days, future dates, pre-subscription, or post-subscription days as ABSENT', () => {
    const days = buildMonthCalendarDays({
      targetYear: 2026,
      targetMonth: 12,
      todayStr: '2026-12-14',
      activeSub: {
        startDate: new Date('2026-12-05T00:00:00+05:30'),
        endDate: new Date('2026-12-25T23:59:59+05:30'),
      },
      monthlyAttendances: [
        { date: '2026-12-06', mealType: 'LUNCH' },
        { date: '2026-12-10', mealType: 'DINNER' },
      ],
      monthSkips: [
        { startDate: new Date('2026-12-11T00:00:00+05:30'), endDate: new Date('2026-12-11T00:00:00+05:30') },
      ],
      perMealRate: 65,
    });

    assert.strictEqual(days.length, 31);
    assert.strictEqual(days.some((d) => d.status === 'ABSENT'), false, 'Missing attendance must remain neutral');
    assert.strictEqual(days.find((d) => d.date === '2026-12-06').status, 'ATE');
    assert.strictEqual(days.find((d) => d.date === '2026-12-11').status, 'SKIPPED');
    // Dec 13 2026 is Sunday within sub and <= todayStr => HOLIDAY
    assert.strictEqual(days.find((d) => d.date === '2026-12-13').status, 'HOLIDAY');
    // Dec 20 2026 is future Sunday => remains neutral EMPTY
    assert.strictEqual(days.find((d) => d.date === '2026-12-20').status, 'EMPTY');
    // Pre-subscription days (Dec 1-4) => remain neutral EMPTY
    assert.strictEqual(days.find((d) => d.date === '2026-12-02').status, 'EMPTY');
  });

  test('Future month never marks past day-of-month numbers as ABSENT or HOLIDAY', () => {
    const jan2027 = buildMonthCalendarDays({
      targetYear: 2027,
      targetMonth: 1,
      todayStr: '2026-12-14',
      activeSub: {
        startDate: new Date('2026-12-01T00:00:00+05:30'),
        endDate: new Date('2027-02-01T23:59:59+05:30'),
      },
      monthlyAttendances: [],
      monthSkips: [],
      perMealRate: 65,
    });
    assert.ok(jan2027.every((d) => d.status === 'EMPTY'), 'Future month days must all be neutral EMPTY');
  });
});

describe('4. Canonical Payment ID Format PAY-<YYYY>-<customerNo>-<000001>', () => {
  test('Extracts customer number cleanly without duplicating year', () => {
    assert.strictEqual(extractCustomerNumber('BMW-2026-001'), '001');
    assert.strictEqual(extractCustomerNumber('BMW-2026-42'), '042');
    assert.strictEqual(extractCustomerNumber('BMW-2026-125'), '125');
  });

  test('Generates monotonic 6-digit zero-padded sequence with single year and retry offset safety', async () => {
    const fakeTx = {
      payment: {
        findMany: async () => [
          { paymentNumber: 'PAY-2026-007-000001' },
          { paymentNumber: 'PAY-2026-007-000004' },
        ],
      },
    };
    const next1 = await generateNextPaymentNumber(fakeTx, {
      customerCode: 'BMW-2026-007',
      year: 2026,
      retryOffset: 0,
    });
    const next2 = await generateNextPaymentNumber(fakeTx, {
      customerCode: 'BMW-2026-007',
      year: 2026,
      retryOffset: 1,
    });
    assert.strictEqual(next1, 'PAY-2026-007-000005');
    assert.strictEqual(next2, 'PAY-2026-007-000006');
  });
});

describe('5. Fake Data Cleanup Preview Builder', () => {
  test('Produces targeted SQL delete statements only for identified synthetic candidates', async () => {
    const mockDb = {
      payment: {
        findMany: async () => [
          {
            id: 'pay-fake-1',
            paymentNumber: 'PAY-2026-001-000001',
            customerId: 'real-cust-1',
            invoiceId: null,
            amount: 100,
            transactionRef: 'FAKE_UTR_99999999',
            status: 'REJECTED',
            createdAt: new Date(),
          },
        ],
      },
      customer: {
        findMany: async () => [],
      },
    };

    const found = await findFakeDataCandidates(mockDb);
    assert.strictEqual(found.standaloneFakePayments.length, 1);
    const sql = buildCleanupSqlPreview(found);
    assert.ok(sql.some((s) => s.includes("DELETE FROM \"Payment\" WHERE \"id\" IN ('pay-fake-1');")));
  });
});

describe('6. Login Brute-Force Rate Limiting (HTTP 429)', () => {
  test('Returns HTTP 429 after 5 failed login attempts for the same IP + phone', async () => {
    let server;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const targetPhone = `9876${String(Date.now()).slice(-6)}`;

    try {
      const statuses = [];
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            emailOrPhone: targetPhone,
            password: 'WrongPassword@1',
            loginMode: 'CUSTOMER',
          }),
        });
        statuses.push(res.status);
      }

      assert.strictEqual(statuses.slice(0, 5).every((s) => s === 401), true, `First 5 should be 401, got ${statuses}`);
      assert.strictEqual(statuses[5], 429, `6th attempt must trigger 429 rate limit, got ${statuses[5]}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
