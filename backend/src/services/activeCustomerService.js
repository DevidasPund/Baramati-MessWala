import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from '../utils/timezone.js';
import { isSubscriptionValidToday } from '../utils/subscriptionValidity.js';

/**
 * Customer statuses eligible to be counted as active when paired with a valid,
 * non-expired ACTIVE subscription on the target IST date.
 * PAUSED, SUSPENDED, REJECTED, PENDING_APPROVAL, and INACTIVE are excluded.
 */
export const ACTIVE_CUSTOMER_STATUSES = Object.freeze(['ACTIVE', 'APPROVED']);

/**
 * Builds a Prisma `CustomerWhereInput` matching customers who:
 * 1. Have an eligible status (`ACTIVE` or `APPROVED`), AND
 * 2. Have at least one subscription with `status === 'ACTIVE'` whose IST date range
 *    includes `dateKey` (`startDate <= endOfDayIST` and `endDate >= startOfDayIST`).
 */
export const buildActiveCustomerWhere = (dateKey = getTodayIST()) => {
  const startOfDay = getStartOfDayIST(dateKey);
  const endOfDay = getEndOfDayIST(dateKey);

  return {
    status: { in: [...ACTIVE_CUSTOMER_STATUSES] },
    subscriptions: {
      some: {
        status: 'ACTIVE',
        startDate: { lte: endOfDay },
        endDate: { gte: startOfDay },
      },
    },
  };
};

/**
 * Builds a Prisma `SubscriptionWhereInput` matching active subscriptions
 * belonging to eligible (`ACTIVE` or `APPROVED`) customers on `dateKey`.
 */
export const buildActiveSubscriptionForActiveCustomerWhere = (dateKey = getTodayIST()) => {
  const startOfDay = getStartOfDayIST(dateKey);
  const endOfDay = getEndOfDayIST(dateKey);

  return {
    status: 'ACTIVE',
    startDate: { lte: endOfDay },
    endDate: { gte: startOfDay },
    customer: {
      status: { in: [...ACTIVE_CUSTOMER_STATUSES] },
    },
  };
};

/**
 * In-memory check matching the exact IST calendar-date active-customer rule.
 */
export const isCustomerActiveToday = (customer, dateKey = getTodayIST()) => {
  if (!customer || !ACTIVE_CUSTOMER_STATUSES.includes(customer.status)) {
    return false;
  }
  const subscriptions = Array.isArray(customer.subscriptions) ? customer.subscriptions : [];
  return subscriptions.some((sub) => isSubscriptionValidToday(sub, dateKey));
};

/**
 * Counts distinct active customers on `dateKey` using a single database query.
 */
export const countActiveCustomers = async (prismaClient, dateKey = getTodayIST()) => {
  return prismaClient.customer.count({
    where: buildActiveCustomerWhere(dateKey),
  });
};

/**
 * Fetches distinct active customers (id, name, phone) for menu/notification broadcasts.
 */
export const findActiveCustomersForBroadcast = async (prismaClient, dateKey = getTodayIST()) => {
  return prismaClient.customer.findMany({
    where: buildActiveCustomerWhere(dateKey),
    select: { id: true, name: true, phone: true },
  });
};
