import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTodayIST,
  getStartOfDayIST,
  getEndOfDayIST,
  getCurrentHoursMinutesIST,
} from '../src/utils/timezone.js';
import {
  classifyCustomerBillingMode,
  calculatePayPerMealBalance,
} from '../src/services/billingCalculator.js';

/**
 * Pure calculation logic mirroring backend/src/controllers/billing.controller.js
 */
export function calculateBill({
  subscriptionAmount,
  durationDays = 30,
  includedMealsCount = 2,
  leavesCount = 0,
  extraMealCharges = 0,
  guestMealCharges = 0,
  customerAdvanceBalance = 0,
}) {
  const totalPlannedMeals = durationDays * Math.max(1, includedMealsCount);
  const perMealRate = totalPlannedMeals > 0 ? Math.round(subscriptionAmount / totalPlannedMeals) : 0;
  const leaveRebateAmount = leavesCount * perMealRate;

  const grossAmount = Math.max(0, subscriptionAmount + extraMealCharges + guestMealCharges - leaveRebateAmount);
  const advanceApplied = Math.min(customerAdvanceBalance, grossAmount);
  const balanceDue = Math.max(0, grossAmount - advanceApplied);
  const remainingCustomerAdvance = Math.max(0, customerAdvanceBalance - advanceApplied);

  const status = balanceDue === 0 ? 'PAID' : advanceApplied > 0 ? 'PARTIALLY_PAID' : 'PENDING';

  return {
    subscriptionAmount,
    perMealRate,
    leavesCount,
    leaveRebateAmount,
    grossAmount,
    advanceApplied,
    balanceDue,
    remainingCustomerAdvance,
    status,
  };
}

/**
 * Pure payment calculation mirroring backend/src/controllers/payment.controller.js
 */
export function processPayment({ invoiceBalanceDue, paymentAmount, customerAdvanceBalance = 0 }) {
  const balance = Number(invoiceBalanceDue);
  const payAmt = Number(paymentAmount);
  const excess = Math.max(0, payAmt - balance);
  const appliedToInvoice = Math.min(payAmt, balance);
  const newBalance = Math.max(0, balance - appliedToInvoice);
  const newStatus = newBalance <= 0 ? 'PAID' : 'PARTIALLY_PAID';
  const newCustomerAdvance = customerAdvanceBalance + excess;

  return {
    appliedToInvoice,
    newBalance,
    newStatus,
    excess,
    newCustomerAdvance,
  };
}

describe('Money Correctness - Billing Math & Leaves Rebate', () => {
  test('Standard monthly subscription without leaves or advance', () => {
    const result = calculateBill({
      subscriptionAmount: 3000,
      durationDays: 30,
      includedMealsCount: 2, // Lunch + Dinner (60 meals)
      leavesCount: 0,
      customerAdvanceBalance: 0,
    });

    assert.equal(result.perMealRate, 50); // 3000 / 60 = 50
    assert.equal(result.leaveRebateAmount, 0);
    assert.equal(result.grossAmount, 3000);
    assert.equal(result.advanceApplied, 0);
    assert.equal(result.balanceDue, 3000);
    assert.equal(result.status, 'PENDING');
  });

  test('Deducts approved MEAL_SKIP leaves (5 days = 5 meals skipped)', () => {
    const result = calculateBill({
      subscriptionAmount: 3000,
      durationDays: 30,
      includedMealsCount: 2, // 60 meals total, ₹50/meal
      leavesCount: 5,
      customerAdvanceBalance: 0,
    });

    assert.equal(result.perMealRate, 50);
    assert.equal(result.leaveRebateAmount, 250); // 5 * 50 = 250
    assert.equal(result.grossAmount, 2750); // 3000 - 250
    assert.equal(result.balanceDue, 2750);
    assert.equal(result.status, 'PENDING');
  });

  test('Auto-applies unallocated advance balance partially', () => {
    const result = calculateBill({
      subscriptionAmount: 3000,
      durationDays: 30,
      includedMealsCount: 2,
      leavesCount: 4, // 4 * 50 = 200 rebate -> gross = 2800
      customerAdvanceBalance: 1000, // Customer has ₹1,000 advance
    });

    assert.equal(result.grossAmount, 2800);
    assert.equal(result.advanceApplied, 1000);
    assert.equal(result.balanceDue, 1800); // 2800 - 1000
    assert.equal(result.remainingCustomerAdvance, 0);
    assert.equal(result.status, 'PARTIALLY_PAID');
  });

  test('Auto-applies unallocated advance balance fully and marks invoice PAID', () => {
    const result = calculateBill({
      subscriptionAmount: 3000,
      durationDays: 30,
      includedMealsCount: 1, // 30 meals, ₹100/meal
      leavesCount: 0,
      customerAdvanceBalance: 3500, // Customer paid ₹3,500 advance
    });

    assert.equal(result.grossAmount, 3000);
    assert.equal(result.advanceApplied, 3000);
    assert.equal(result.balanceDue, 0);
    assert.equal(result.remainingCustomerAdvance, 500); // Excess ₹500 retained in wallet
    assert.equal(result.status, 'PAID');
  });
});

describe('Money Correctness - Payment Excess & Advance Credit', () => {
  test('Exact payment clears invoice with zero excess', () => {
    const result = processPayment({
      invoiceBalanceDue: 2500,
      paymentAmount: 2500,
      customerAdvanceBalance: 0,
    });

    assert.equal(result.appliedToInvoice, 2500);
    assert.equal(result.newBalance, 0);
    assert.equal(result.newStatus, 'PAID');
    assert.equal(result.excess, 0);
    assert.equal(result.newCustomerAdvance, 0);
  });

  test('Excess payment marks invoice PAID and credits extra amount to customer advance balance', () => {
    const result = processPayment({
      invoiceBalanceDue: 1800,
      paymentAmount: 2000, // Customer gives ₹2,000 cash/UPI
      customerAdvanceBalance: 100, // Existing advance ₹100
    });

    assert.equal(result.appliedToInvoice, 1800);
    assert.equal(result.newBalance, 0);
    assert.equal(result.newStatus, 'PAID');
    assert.equal(result.excess, 200); // ₹200 excess
    assert.equal(result.newCustomerAdvance, 300); // 100 + 200 = 300
  });

  test('Partial payment reduces balance without excess', () => {
    const result = processPayment({
      invoiceBalanceDue: 3000,
      paymentAmount: 1500,
      customerAdvanceBalance: 0,
    });

    assert.equal(result.appliedToInvoice, 1500);
    assert.equal(result.newBalance, 1500);
    assert.equal(result.newStatus, 'PARTIALLY_PAID');
    assert.equal(result.excess, 0);
    assert.equal(result.newCustomerAdvance, 0);
  });
});

describe('Asia/Kolkata Timezone Correctness', () => {
  test('getTodayIST returns YYYY-MM-DD in Asia/Kolkata', () => {
    // 2026-11-24T20:30:00Z is 2026-11-25T02:00:00 IST (+5:30)
    const lateUtc = new Date('2026-11-24T20:30:00Z');
    const todayIST = getTodayIST(lateUtc);
    assert.equal(todayIST, '2026-11-25');
  });

  test('getStartOfDayIST is exact 00:00:00.000 in IST (18:30:00 UTC previous day)', () => {
    const startIST = getStartOfDayIST('2026-11-25');
    assert.equal(startIST.toISOString(), '2026-11-24T18:30:00.000Z');
  });

  test('getEndOfDayIST is exact 23:59:59.999 in IST (18:29:59.999 UTC that day)', () => {
    const endIST = getEndOfDayIST('2026-11-25');
    assert.equal(endIST.toISOString(), '2026-11-25T18:29:59.999Z');
  });
});

describe('Option 1 Customer Classification & Pay-Per-Meal Balance', () => {
  test('Classifies ACTIVE or PAUSED subscription as MONTHLY_SUBSCRIPTION and others as PAY_PER_MEAL', () => {
    assert.equal(classifyCustomerBillingMode([{ status: 'ACTIVE' }]), 'MONTHLY_SUBSCRIPTION');
    assert.equal(classifyCustomerBillingMode([{ status: 'PAUSED' }]), 'MONTHLY_SUBSCRIPTION');
    assert.equal(classifyCustomerBillingMode([{ status: 'EXPIRED' }]), 'PAY_PER_MEAL');
    assert.equal(classifyCustomerBillingMode([]), 'PAY_PER_MEAL');
  });

  test('Pay-Per-Meal: Paid ₹3,500 minus Expense ₹280 equals ₹3,220 available balance; PENDING/REJECTED excluded', () => {
    const result = calculatePayPerMealBalance({
      verifiedPayments: [
        { amount: 3500, status: 'VERIFIED' },
        { amount: 1000, status: 'PENDING' },
        { amount: 500, status: 'REJECTED' },
      ],
      approvedExtraMeals: [],
      attendanceCount: 4, // 4 * ₹70 = ₹280
      perMealRate: 70,
    });

    assert.equal(result.totalApprovedDeposits, 3500);
    assert.equal(result.totalMealCharges, 280);
    assert.equal(result.availableBalance, 3220);
  });
});
