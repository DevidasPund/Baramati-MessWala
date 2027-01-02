import { getTodayIST, getMonthBoundsIST } from '../utils/timezone.js';

export const ELIGIBLE_COLLECTED_PAYMENT_STATUSES = new Set(['VERIFIED']);
export const OUTSTANDING_INVOICE_STATUSES = new Set(['PENDING', 'PARTIALLY_PAID', 'OVERDUE']);

/**
 * Returns YYYY-MM key in Asia/Kolkata for any Date or ISO timestamp.
 */
export const getMonthKeyIST = (dateInput) => {
  const istDay = getTodayIST(new Date(dateInput));
  return istDay.slice(0, 7);
};

/**
 * Pure revenue calculation over payment and invoice rows (Asia/Kolkata boundaries).
 * - Counts only VERIFIED payments (excludes PENDING, REJECTED, PARTIAL).
 * - Deduplicates payments by id if duplicate rows are ever passed.
 * - Counts pending dues only from PENDING, PARTIALLY_PAID, OVERDUE invoices with balanceDue > 0 (excludes PAID, CANCELLED).
 * - Returns null collectionRate when collected + pending <= 0.
 */
export const computeRevenueMetricsFromRows = ({
  payments = [],
  invoices = [],
  referenceDate = new Date(),
} = {}) => {
  const todayStr = getTodayIST(referenceDate);
  const { monthKey, startOfMonth, endOfMonth } = getMonthBoundsIST(todayStr);

  const seenPaymentIds = new Set();
  let monthlyPaise = 0;
  let todayPaise = 0;

  for (const pay of payments) {
    if (!pay) continue;
    if (pay.id) {
      if (seenPaymentIds.has(pay.id)) continue;
      seenPaymentIds.add(pay.id);
    }
    if (!ELIGIBLE_COLLECTED_PAYMENT_STATUSES.has(pay.status)) continue;

    const effectiveDate = pay.verifiedAt ? new Date(pay.verifiedAt) : new Date(pay.createdAt);
    const amountPaise = Math.round(Number(pay.amount || 0) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) continue;

    if (effectiveDate >= startOfMonth && effectiveDate <= endOfMonth) {
      monthlyPaise += amountPaise;
    }
    if (getTodayIST(effectiveDate) === todayStr) {
      todayPaise += amountPaise;
    }
  }

  const seenInvoiceIds = new Set();
  let pendingPaise = 0;
  for (const inv of invoices) {
    if (!inv) continue;
    if (inv.id) {
      if (seenInvoiceIds.has(inv.id)) continue;
      seenInvoiceIds.add(inv.id);
    }
    if (!OUTSTANDING_INVOICE_STATUSES.has(inv.status)) continue;
    const duePaise = Math.round(Number(inv.balanceDue || 0) * 100);
    if (Number.isFinite(duePaise) && duePaise > 0) {
      pendingPaise += duePaise;
    }
  }

  const monthlyCollection = monthlyPaise / 100;
  const todayCollection = todayPaise / 100;
  const pendingPayments = pendingPaise / 100;
  const totalPool = monthlyCollection + pendingPayments;
  const collectionRate =
    totalPool > 0 ? Math.min(100, Math.round((monthlyCollection / totalPool) * 100)) : null;

  return {
    monthKey,
    monthlyCollection,
    monthlyRevenue: monthlyCollection,
    todayCollection,
    todayRevenue: todayCollection,
    pendingPayments,
    collectionRate,
  };
};
