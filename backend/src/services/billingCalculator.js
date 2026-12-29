/**
 * Centralized Billing & Customer Balance Calculator
 * Baramati Messwala (बारामतीचा डबेवाला)
 *
 * Rules:
 * Balance = Plan Charges + Approved Extras - Skip Credits - Verified Payments
 * All calculations performed in integer paise to eliminate floating-point precision issues.
 */

import prisma from '../config/db.js';
import { getBusinessConfig } from '../utils/businessConfig.js';
import { isRebateEligibleMealSkip } from './mealSkipService.js';

export const toPaise = (amount) => Math.round(Number(amount || 0) * 100);
export const toRupees = (paise) => Math.round(paise / 100);

/**
 * Option 1 Customer Classification:
 * - Customers with an ACTIVE or PAUSED subscription => MONTHLY_SUBSCRIPTION
 * - Customers without an active or paused subscription => PAY_PER_MEAL
 */
export const classifyCustomerBillingMode = (subscriptions = []) => {
  const hasMonthly = (subscriptions || []).some(
    (s) => s && (s.status === 'ACTIVE' || s.status === 'PAUSED')
  );
  return hasMonthly ? 'MONTHLY_SUBSCRIPTION' : 'PAY_PER_MEAL';
};

/**
 * Pay-Per-Meal Balance Calculation (integer paise):
 * Available balance = Total approved deposits - Total meal charges
 * - Only VERIFIED payments count as deposits (PENDING & REJECTED excluded)
 * - Meal charges = (attendanceCount * perMealRate) + approved extra meals
 */
export const calculatePayPerMealBalance = ({
  verifiedPayments = [],
  approvedExtraMeals = [],
  attendanceCount = 0,
  perMealRate = 70,
} = {}) => {
  const verifiedPaise = (verifiedPayments || [])
    .filter((p) => !p.status || p.status === 'VERIFIED')
    .reduce((acc, p) => acc + toPaise(p.amount), 0);

  const perMealPaise = toPaise(perMealRate);
  const attendanceChargesPaise = Math.max(0, Number(attendanceCount || 0)) * perMealPaise;
  const extraChargesPaise = (approvedExtraMeals || [])
    .filter((em) => !em.status || em.status === 'APPROVED')
    .reduce((acc, em) => acc + toPaise(em.totalAmount), 0);

  const totalMealChargesPaise = attendanceChargesPaise + extraChargesPaise;
  const availablePaise = verifiedPaise - totalMealChargesPaise;

  return {
    totalApprovedDeposits: toRupees(verifiedPaise),
    totalMealCharges: toRupees(totalMealChargesPaise),
    availableBalance: toRupees(availablePaise),
    perMealRate: toRupees(perMealPaise),
  };
};

/**
 * Calculates customer balance for a given month and year
 * @param {string} customerId
 * @param {number} month 1-12
 * @param {number} year e.g. 2026
 * @param {Object} [tx=prisma]
 * @returns {Promise<{ pendingBalance: number, paidThisMonth: number, breakdown: Object }>}
 */
export const calculateCustomerBalance = async (customerId, month, year, tx = prisma) => {
  const config = await getBusinessConfig();
  const perMealRatePaise = toPaise(config.defaultPerMealRate || 70);

  const startOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const endOfMonth = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const startOfMonthStr = `${year}-${String(month).padStart(2, '0')}-01`;
  const endOfMonthStr = `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;

  const [subscription, approvedExtras, approvedSkips, verifiedPayments, invoices] = await Promise.all([
    // 1. Subscription active in this period
    tx.subscription.findFirst({
      where: {
        customerId,
        status: 'ACTIVE',
        startDate: { lte: endOfMonth },
        endDate: { gte: startOfMonth },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    }),

    // 2. ONLY APPROVED Extras count toward the bill (PENDING extras are excluded)
    tx.extraMeal.findMany({
      where: {
        customerId,
        status: 'APPROVED',
        date: { gte: startOfMonthStr, lte: endOfMonthStr },
      },
    }),

    // 3. Approved Skips that reduce the bill
    tx.mealRequest.findMany({
      where: {
        customerId,
        status: 'APPROVED',
        requestType: 'MEAL_SKIP',
        startDate: { lte: endOfMonth },
        endDate: { gte: startOfMonth },
      },
    }),

    // 4. Verified Payments
    tx.payment.findMany({
      where: {
        customerId,
        status: 'VERIFIED',
        createdAt: { gte: startOfMonth, lte: endOfMonth },
      },
    }),

    // 5. Invoices for this customer
    tx.invoice.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // Plan Charges in Paise
  const planChargesPaise = toPaise(subscription?.amount || 0);

  // Approved Extras in Paise
  const approvedExtrasPaise = approvedExtras.reduce((acc, em) => acc + toPaise(em.totalAmount), 0);

  // Skip Credits in Paise (exclude EXTENSION_ONLY skips so they never double-credit bills)
  const rebateEligibleSkips = (approvedSkips || []).filter(isRebateEligibleMealSkip);
  const skipCreditsPaise = rebateEligibleSkips.length * perMealRatePaise;

  // Payments in Paise
  const paymentsPaise = verifiedPayments.reduce((acc, p) => acc + toPaise(p.amount), 0);

  // Computed net balance in paise: Plan Charges + Approved Extras - Skip Credits - Payments
  let computedBalancePaise = planChargesPaise + approvedExtrasPaise - skipCreditsPaise - paymentsPaise;

  // If there are existing invoices with specific balanceDue, reconcile
  const invoiceBalanceDuePaise = invoices.reduce((acc, inv) => {
    return acc + (inv.status !== 'PAID' ? toPaise(inv.balanceDue) : 0);
  }, 0);

  // Final pending balance: when subscription charges exist, trust computed net balance
  // (Plan Charges + Approved Extras - Skip Credits - Verified Payments).
  // Only fall back to unpaid invoice balanceDue when no active subscription charge is present.
  const finalBalancePaise =
    planChargesPaise > 0
      ? Math.max(0, computedBalancePaise)
      : computedBalancePaise > 0
      ? computedBalancePaise
      : invoiceBalanceDuePaise > 0
      ? invoiceBalanceDuePaise
      : 0;

  return {
    pendingBalance: toRupees(finalBalancePaise),
    paidThisMonth: toRupees(paymentsPaise),
    breakdown: {
      planCharges: toRupees(planChargesPaise),
      approvedExtras: toRupees(approvedExtrasPaise),
      skipCredits: toRupees(skipCreditsPaise),
      payments: toRupees(paymentsPaise),
      rawBalancePaise: finalBalancePaise,
    },
  };
};
