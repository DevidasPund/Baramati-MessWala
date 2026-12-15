import { getTodayISTInputValue } from './date';

const IST_TIMEZONE = 'Asia/Kolkata';
const IST_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const toISTDateKey = (value) => {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (IST_DATE_KEY_RE.test(trimmed)) return trimmed;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
};

export const isSubscriptionValidToday = (subscription, todayIST = getTodayISTInputValue()) => {
  if (!subscription || subscription.status !== 'ACTIVE') return false;
  const startKey = toISTDateKey(subscription.startDate);
  const endKey = toISTDateKey(subscription.endDate);
  if (!startKey || !endKey) return false;
  return startKey <= todayIST && endKey >= todayIST;
};

export const isSubscriptionUpcoming = (subscription, todayIST = getTodayISTInputValue()) => {
  if (!subscription || subscription.status !== 'ACTIVE') return false;
  const startKey = toISTDateKey(subscription.startDate);
  return Boolean(startKey && startKey > todayIST);
};

export const classifySubscriptionState = (subscription, todayIST = getTodayISTInputValue()) => {
  if (!subscription) return 'NONE';
  if (subscription.status !== 'ACTIVE') return subscription.status;
  const startKey = toISTDateKey(subscription.startDate);
  const endKey = toISTDateKey(subscription.endDate);
  if (!startKey || !endKey) return 'EXPIRED';
  if (startKey > todayIST) return 'UPCOMING';
  if (endKey < todayIST) return 'EXPIRED';
  return 'ACTIVE';
};

export const selectCurrentValidSubscription = (subscriptions = [], todayIST = getTodayISTInputValue()) => {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) return null;
  const validSubs = subscriptions.filter((s) => isSubscriptionValidToday(s, todayIST));
  if (validSubs.length === 0) return null;
  validSubs.sort((a, b) => (toISTDateKey(b.endDate) || '').localeCompare(toISTDateKey(a.endDate) || ''));
  return validSubs[0];
};

export const selectUpcomingSubscription = (subscriptions = [], todayIST = getTodayISTInputValue()) => {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) return null;
  const upcomingSubs = subscriptions.filter((s) => isSubscriptionUpcoming(s, todayIST));
  if (upcomingSubs.length === 0) return null;
  upcomingSubs.sort((a, b) => (toISTDateKey(a.startDate) || '').localeCompare(toISTDateKey(b.startDate) || ''));
  return upcomingSubs[0];
};
