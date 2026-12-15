import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from './timezone.js';

export const MAX_FUTURE_START_DAYS = 60;

const IST_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Converts a Date or ISO/date string into an IST calendar date key (YYYY-MM-DD).
 * Date-only YYYY-MM-DD strings are preserved as-is to avoid UTC/local shift bugs.
 */
export const toISTDateKey = (value) => {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (IST_DATE_KEY_RE.test(trimmed)) {
      return trimmed;
    }
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return getTodayIST(parsed);
};

/**
 * Adds a whole number of calendar days to an IST YYYY-MM-DD date key.
 */
export const addDaysToISTDateKey = (dateKey, days) => {
  if (!IST_DATE_KEY_RE.test(String(dateKey || ''))) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  const utcMs = Date.UTC(year, month - 1, day + Number(days || 0));
  return new Date(utcMs).toISOString().slice(0, 10);
};

/**
 * Returns integer calendar day difference (laterKey - earlierKey).
 */
export const diffISTDateKeys = (laterKey, earlierKey) => {
  if (!IST_DATE_KEY_RE.test(String(laterKey || '')) || !IST_DATE_KEY_RE.test(String(earlierKey || ''))) {
    return NaN;
  }
  const [y1, m1, d1] = laterKey.split('-').map(Number);
  const [y2, m2, d2] = earlierKey.split('-').map(Number);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / msPerDay);
};

/**
 * Normalizes a requested subscription start date and duration into IST day bounds
 * and rejects start dates more than MAX_FUTURE_START_DAYS (60 days) in the future.
 */
export const normalizeSubscriptionDateRangeIST = (
  startInput,
  durationDays,
  todayIST = getTodayIST()
) => {
  const startKey = startInput ? toISTDateKey(startInput) : todayIST;
  if (!startKey) {
    return {
      valid: false,
      error: 'Invalid subscription start date.',
    };
  }

  const daysAhead = diffISTDateKeys(startKey, todayIST);
  if (!Number.isFinite(daysAhead)) {
    return {
      valid: false,
      error: 'Invalid subscription start date.',
    };
  }

  if (daysAhead > MAX_FUTURE_START_DAYS) {
    return {
      valid: false,
      error: `Subscription start date cannot be more than ${MAX_FUTURE_START_DAYS} days in the future.`,
      daysAhead,
    };
  }

  const safeDuration = Math.max(1, Number(durationDays) || 30);
  const endKey = addDaysToISTDateKey(startKey, safeDuration);

  return {
    valid: true,
    startKey,
    endKey,
    startDate: getStartOfDayIST(startKey),
    endDate: getEndOfDayIST(endKey),
    isFutureStart: daysAhead > 0,
    daysAhead,
  };
};

/**
 * A subscription is valid today ONLY when:
 * - status === 'ACTIVE'
 * - startDate (IST) <= todayIST
 * - endDate (IST) >= todayIST
 */
export const isSubscriptionValidToday = (subscription, todayIST = getTodayIST()) => {
  if (!subscription || subscription.status !== 'ACTIVE') return false;
  const startKey = toISTDateKey(subscription.startDate);
  const endKey = toISTDateKey(subscription.endDate);
  if (!startKey || !endKey) return false;
  return startKey <= todayIST && endKey >= todayIST;
};

/**
 * An ACTIVE subscription whose startDate (IST) is strictly after todayIST is UPCOMING.
 */
export const isSubscriptionUpcoming = (subscription, todayIST = getTodayIST()) => {
  if (!subscription || subscription.status !== 'ACTIVE') return false;
  const startKey = toISTDateKey(subscription.startDate);
  if (!startKey) return false;
  return startKey > todayIST;
};

/**
 * Classifies a subscription's effective display/operational state for todayIST.
 * Preserves PENDING, PAUSED, EXPIRED, CANCELLED; distinguishes ACTIVE vs UPCOMING vs EXPIRED.
 */
export const classifySubscriptionState = (subscription, todayIST = getTodayIST()) => {
  if (!subscription) return 'NONE';
  if (subscription.status !== 'ACTIVE') return subscription.status;

  const startKey = toISTDateKey(subscription.startDate);
  const endKey = toISTDateKey(subscription.endDate);
  if (!startKey || !endKey) return 'EXPIRED';
  if (startKey > todayIST) return 'UPCOMING';
  if (endKey < todayIST) return 'EXPIRED';
  return 'ACTIVE';
};

/**
 * Picks the currently valid ACTIVE subscription for todayIST from a list.
 */
export const selectCurrentValidSubscription = (subscriptions = [], todayIST = getTodayIST()) => {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) return null;
  const validSubs = subscriptions.filter((sub) => isSubscriptionValidToday(sub, todayIST));
  if (validSubs.length === 0) return null;

  validSubs.sort((a, b) => {
    const aEnd = toISTDateKey(a.endDate) || '';
    const bEnd = toISTDateKey(b.endDate) || '';
    if (aEnd !== bEnd) return bEnd.localeCompare(aEnd);
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  return validSubs[0];
};

/**
 * Picks the earliest upcoming ACTIVE subscription (startDate > todayIST) from a list.
 */
export const selectUpcomingSubscription = (subscriptions = [], todayIST = getTodayIST()) => {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) return null;
  const upcomingSubs = subscriptions.filter((sub) => isSubscriptionUpcoming(sub, todayIST));
  if (upcomingSubs.length === 0) return null;

  upcomingSubs.sort((a, b) => {
    const aStart = toISTDateKey(a.startDate) || '';
    const bStart = toISTDateKey(b.startDate) || '';
    if (aStart !== bStart) return aStart.localeCompare(bStart);
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  return upcomingSubs[0];
};

/**
 * Checks whether two subscription date ranges overlap on IST calendar dates (inclusive).
 */
export const doDateRangesOverlapIST = (aStart, aEnd, bStart, bEnd) => {
  const aStartKey = toISTDateKey(aStart);
  const aEndKey = toISTDateKey(aEnd);
  const bStartKey = toISTDateKey(bStart);
  const bEndKey = toISTDateKey(bEnd);
  if (!aStartKey || !aEndKey || !bStartKey || !bEndKey) return false;
  return aStartKey <= bEndKey && bStartKey <= aEndKey;
};
