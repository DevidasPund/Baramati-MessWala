const IST_TIMEZONE = 'Asia/Kolkata';

const parseInputDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const str = String(value).trim();
  if (!str) return null;

  // Date-only YYYY-MM-DD strings stay pinned to midday IST so timezone conversion never shifts the day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const parsed = new Date(`${str}T12:00:00+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Format any Date/ISO string in Asia/Kolkata as DD/MM/YYYY.
 */
export const formatDateDDMMYYYY = (value, fallback = '—') => {
  const date = parseInputDate(value);
  if (!date) return fallback;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const year = parts.find((p) => p.type === 'year')?.value;

  if (!day || !month || !year) return fallback;
  return `${day}/${month}/${year}`;
};

/**
 * Format Date/ISO string in Asia/Kolkata as DD/MM/YYYY, hh:mm am/pm.
 */
export const formatDateTimeDDMMYYYY = (value, fallback = '—') => {
  const date = parseInputDate(value);
  if (!date) return fallback;

  const datePart = formatDateDDMMYYYY(date, fallback);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${datePart}, ${timePart}`;
};

/**
 * Return current calendar date in IST as YYYY-MM-DD (safe for <input type="date" />).
 */
export const getTodayISTInputValue = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export const formatTimeLocale = (
  value,
  isMarathi = true,
  options = { hour: '2-digit', minute: '2-digit', second: '2-digit' }
) => {
  const date = parseInputDate(value);
  if (!date) return '—';
  return date.toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', {
    timeZone: IST_TIMEZONE,
    ...options,
  });
};

export const formatDateLocale = (value, isMarathi = true, options = undefined) => {
  const date = parseInputDate(value);
  if (!date) return '—';
  return date.toLocaleDateString(isMarathi ? 'mr-IN' : 'en-IN', {
    timeZone: IST_TIMEZONE,
    ...(options || {}),
  });
};

export const formatCurrencyINR = (amount, isMarathi = true) => {
  const num = Number(amount || 0);
  const locale = isMarathi ? 'mr-IN' : 'en-IN';
  return `₹${num.toLocaleString(locale)}`;
};
