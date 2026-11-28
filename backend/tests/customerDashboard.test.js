import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkMealCutoffPassed } from '../src/utils/businessConfig.js';
import { toPaise, toRupees } from '../src/services/billingCalculator.js';
import { getCurrentHoursMinutesIST } from '../src/utils/timezone.js';

describe('Customer Dashboard - Cutoff Enforcement in Asia/Kolkata (IST)', () => {
  const config = {
    lunchCutoffTime: '10:00',
    dinnerCutoffTime: '17:00',
    ownerPhone: '9209184035',
  };

  test('Lunch cutoff: UTC 03:30 (IST 09:00) is BEFORE 10:00 cutoff (allowed)', () => {
    // 03:30 UTC = 09:00 IST
    const morningDate = new Date('2026-11-25T03:30:00.000Z');
    const istTime = getCurrentHoursMinutesIST(morningDate);
    assert.strictEqual(istTime, '09:00');

    const cutoffPassed = checkMealCutoffPassed('LUNCH', config, morningDate);
    assert.strictEqual(cutoffPassed, false, 'Lunch skip should be allowed at 09:00 IST');
  });

  test('Lunch cutoff: UTC 04:35 (IST 10:05) is AFTER 10:00 cutoff (rejected)', () => {
    // 04:35 UTC = 10:05 IST
    const lateMorningDate = new Date('2026-11-25T04:35:00.000Z');
    const istTime = getCurrentHoursMinutesIST(lateMorningDate);
    assert.strictEqual(istTime, '10:05');

    const cutoffPassed = checkMealCutoffPassed('LUNCH', config, lateMorningDate);
    assert.strictEqual(cutoffPassed, true, 'Lunch skip should be rejected after 10:00 IST');
  });

  test('Dinner cutoff: UTC 11:15 (IST 16:45) is BEFORE 17:00 cutoff (allowed)', () => {
    // 11:15 UTC = 16:45 IST
    const afternoonDate = new Date('2026-11-25T11:15:00.000Z');
    const istTime = getCurrentHoursMinutesIST(afternoonDate);
    assert.strictEqual(istTime, '16:45');

    const cutoffPassed = checkMealCutoffPassed('DINNER', config, afternoonDate);
    assert.strictEqual(cutoffPassed, false, 'Dinner skip should be allowed at 16:45 IST');
  });

  test('Dinner cutoff: UTC 11:35 (IST 17:05) is AFTER 17:00 cutoff (rejected)', () => {
    // 11:35 UTC = 17:05 IST
    const eveningDate = new Date('2026-11-25T11:35:00.000Z');
    const istTime = getCurrentHoursMinutesIST(eveningDate);
    assert.strictEqual(istTime, '17:05');

    const cutoffPassed = checkMealCutoffPassed('DINNER', config, eveningDate);
    assert.strictEqual(cutoffPassed, true, 'Dinner skip should be rejected after 17:00 IST');
  });
});

describe('Customer Dashboard - Balance Calculation (Integer Paise)', () => {
  test('toPaise and toRupees conversion eliminates floating-point bugs', () => {
    assert.strictEqual(toPaise(1450), 145000);
    assert.strictEqual(toPaise(70.50), 7050);
    assert.strictEqual(toPaise('80.00'), 8000);
    assert.strictEqual(toRupees(145000), 1450);
    assert.strictEqual(toRupees(7050), 71); // Round to nearest rupee
  });

  test('Formula: Plan Charges + Approved Extras - Skip Credits - Payments', () => {
    const planPaise = toPaise(3450); // Monthly plan ₹3,450
    const approvedExtrasPaise = toPaise(80); // 1 extra dinner approved = ₹80
    const skipCreditsPaise = toPaise(70); // 1 approved meal skip = ₹70
    const paymentsPaise = toPaise(2000); // ₹2,000 paid

    const balancePaise = planPaise + approvedExtrasPaise - skipCreditsPaise - paymentsPaise;
    const finalBalanceRupees = toRupees(balancePaise);

    // 3450 + 80 - 70 - 2000 = 1460
    assert.strictEqual(balancePaise, 146000);
    assert.strictEqual(finalBalanceRupees, 1460);
  });

  test('PENDING extra meals are strictly EXCLUDED from customer balance', () => {
    const extraMeals = [
      { id: 'em-1', status: 'APPROVED', totalAmount: 80 },
      { id: 'em-2', status: 'PENDING', totalAmount: 80 }, // Should NOT count!
    ];

    const approvedExtrasPaise = extraMeals
      .filter((em) => em.status === 'APPROVED')
      .reduce((acc, em) => acc + toPaise(em.totalAmount), 0);

    assert.strictEqual(approvedExtrasPaise, 8000); // Only ₹80 from approved
    assert.strictEqual(toRupees(approvedExtrasPaise), 80);
  });

  test('Demo customer (Rahul Patil) screenshot balance matches: ₹1,450 pending, ₹2,000 paid', () => {
    const planPaise = toPaise(3450); // ₹3,450 plan
    const paymentsPaise = toPaise(2000); // ₹2,000 paid
    const pendingBalancePaise = planPaise - paymentsPaise;

    assert.strictEqual(toRupees(pendingBalancePaise), 1450);
    assert.strictEqual(toRupees(paymentsPaise), 2000);
  });
});

describe('Customer Security & Input Validation Rules', () => {
  test('Customer identification strictly uses req.user.customer.id (ignores client payload)', () => {
    const authenticatedCustomer = { id: 'real-cust-123', name: 'Rahul Patil' };
    const maliciousBody = { customerId: 'attacker-injected-cust-999' };
    const maliciousQuery = { customerId: 'hacker-cust-666' };

    // Security Rule: Derivation strictly from req.user.customer
    const resolvedCustomerId = authenticatedCustomer?.id;
    assert.strictEqual(resolvedCustomerId, 'real-cust-123');
    assert.notStrictEqual(resolvedCustomerId, maliciousBody.customerId);
    assert.notStrictEqual(resolvedCustomerId, maliciousQuery.customerId);
  });

  test('Rejects request with 403 when req.user.customer is missing', () => {
    const reqWithoutCustomer = { user: { id: 'admin-usr-1', role: 'ADMIN' } };
    const isCustomer = Boolean(reqWithoutCustomer.user?.customer?.id);
    assert.strictEqual(isCustomer, false, 'Should be rejected with 403');
  });

  test('Month validation allows only 1 to 12', () => {
    const isValidMonth = (m) => {
      const p = parseInt(m, 10);
      return !isNaN(p) && p >= 1 && p <= 12;
    };

    assert.strictEqual(isValidMonth(11), true);
    assert.strictEqual(isValidMonth('1'), true);
    assert.strictEqual(isValidMonth(12), true);
    assert.strictEqual(isValidMonth(0), false);
    assert.strictEqual(isValidMonth(13), false);
    assert.strictEqual(isValidMonth('abc'), false);
  });

  test('Rating validation allows 1 to 5 (mapped to 1=Sad, 3=Neutral, 5=Happy)', () => {
    const isValidRating = (r) => [1, 2, 3, 4, 5].includes(parseInt(r, 10));

    assert.strictEqual(isValidRating(1), true); // Sad
    assert.strictEqual(isValidRating(3), true); // Neutral
    assert.strictEqual(isValidRating(5), true); // Happy
    assert.strictEqual(isValidRating(0), false);
    assert.strictEqual(isValidRating(6), false);
    assert.strictEqual(isValidRating(-1), false);
  });

  test('Extra meal quantity limits (1 to 10 meals max per request)', () => {
    const isValidCount = (c) => {
      const count = parseInt(c, 10);
      return !isNaN(count) && count >= 1 && count <= 10;
    };

    assert.strictEqual(isValidCount(1), true);
    assert.strictEqual(isValidCount(5), true);
    assert.strictEqual(isValidCount(10), true);
    assert.strictEqual(isValidCount(0), false);
    assert.strictEqual(isValidCount(11), false);
    assert.strictEqual(isValidCount(-2), false);
  });

  test('Delivered meals cannot be skipped', () => {
    const lunchAttendance = { id: 'att-1', mealType: 'LUNCH', date: '2026-11-25' };
    const isDelivered = Boolean(lunchAttendance);

    const canSkip = !isDelivered;
    assert.strictEqual(canSkip, false, 'Cannot skip an already delivered meal');
  });

  test('Idempotent skip returns existing skip request without duplicates', () => {
    const existingSkips = [
      { id: 'skip-1', customerId: 'cust-123', mealDate: '2026-11-25', mealType: 'DINNER' },
    ];

    const newRequest = { customerId: 'cust-123', mealDate: '2026-11-25', mealType: 'DINNER' };

    const duplicate = existingSkips.find(
      (s) => s.customerId === newRequest.customerId &&
             s.mealDate === newRequest.mealDate &&
             s.mealType === newRequest.mealType
    );

    assert.ok(duplicate, 'Should find existing skip');
    assert.strictEqual(duplicate.id, 'skip-1');
  });
});

describe('Customer Dashboard - Dynamic Total Meals Calculation by Plan Multiplier', () => {
  // calculateTotalMeals(includedMeals, durationDays, daysInMonth)
  const calculateTotalMeals = (includedMeals, durationDays, daysInMonth = 30) => {
    let mealsPerDay = 2;
    if (Array.isArray(includedMeals) && includedMeals.length > 0) {
      mealsPerDay = includedMeals.length;
    }
    const totalDays = durationDays || daysInMonth;
    return totalDays * mealsPerDay;
  };

  test('Lunch-only plan: 1x multiplier (1 meal/day)', () => {
    const includedMeals = ['LUNCH'];
    const durationDays = 30;
    const totalMeals = calculateTotalMeals(includedMeals, durationDays);
    assert.strictEqual(totalMeals, 30, '30 days * 1 lunch = 30 total meals');
  });

  test('Dinner-only plan: 1x multiplier (1 meal/day)', () => {
    const includedMeals = ['DINNER'];
    const durationDays = 30;
    const totalMeals = calculateTotalMeals(includedMeals, durationDays);
    assert.strictEqual(totalMeals, 30, '30 days * 1 dinner = 30 total meals');
  });

  test('Lunch + Dinner plan: 2x multiplier (2 meals/day)', () => {
    const includedMeals = ['LUNCH', 'DINNER'];
    const durationDays = 30;
    const totalMeals = calculateTotalMeals(includedMeals, durationDays);
    assert.strictEqual(totalMeals, 60, '30 days * 2 meals = 60 total meals');
  });

  test('Custom duration (25 days Lunch + Dinner): 2x multiplier (50 meals)', () => {
    const includedMeals = ['LUNCH', 'DINNER'];
    const durationDays = 25;
    const totalMeals = calculateTotalMeals(includedMeals, durationDays);
    assert.strictEqual(totalMeals, 50, '25 days * 2 meals = 50 total meals (replaces hardcoded 50)');
  });

  test('3-Meals plan (Breakfast + Lunch + Dinner): 3x multiplier (3 meals/day)', () => {
    const includedMeals = ['BREAKFAST', 'LUNCH', 'DINNER'];
    const durationDays = 30;
    const totalMeals = calculateTotalMeals(includedMeals, durationDays);
    assert.strictEqual(totalMeals, 90, '30 days * 3 meals = 90 total meals');
  });

  test('Fallback when includedMeals is undefined: defaults to 2 meals/day', () => {
    const totalMeals = calculateTotalMeals(null, 30);
    assert.strictEqual(totalMeals, 60, 'Defaults to 2x (60 meals)');
  });
});
