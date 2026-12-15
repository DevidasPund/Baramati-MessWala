// Centralized Asia/Kolkata (IST - UTC+05:30) Timezone Utilities
// Prevents UTC shift bugs on Render / Cloud hosting containers

export const TIMEZONE_IST = 'Asia/Kolkata';

/**
 * Returns today's date in YYYY-MM-DD format according to Asia/Kolkata timezone.
 * @param {Date} [d=new Date()]
 * @returns {string} e.g. "2026-11-25"
 */
export const getTodayIST = (d = new Date()) => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

/**
 * Returns a Date object representing 00:00:00.000 IST for the given YYYY-MM-DD string.
 * @param {string} [dateStr] defaults to getTodayIST()
 * @returns {Date}
 */
export const getStartOfDayIST = (dateStr = getTodayIST()) => {
  return new Date(`${dateStr}T00:00:00.000+05:30`);
};

/**
 * Returns a Date object representing 23:59:59.999 IST for the given YYYY-MM-DD string.
 * @param {string} [dateStr] defaults to getTodayIST()
 * @returns {Date}
 */
export const getEndOfDayIST = (dateStr = getTodayIST()) => {
  return new Date(`${dateStr}T23:59:59.999+05:30`);
};

/**
 * Returns IST calendar month bounds (startOfMonth, endOfMonth) as UTC Date objects,
 * independent of the host server's local timezone.
 * @param {string} [dateStr] YYYY-MM-DD in IST, defaults to getTodayIST()
 * @returns {{ monthKey: string, startOfMonthStr: string, endOfMonthStr: string, startOfMonth: Date, endOfMonth: Date }}
 */
export const getMonthBoundsIST = (dateStr = getTodayIST()) => {
  const [yearStr, monthStr] = String(dateStr).split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const paddedMonth = String(month).padStart(2, '0');
  const startOfMonthStr = `${yearStr}-${paddedMonth}-01`;
  const endOfMonthStr = `${yearStr}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;
  return {
    monthKey: `${yearStr}-${paddedMonth}`,
    startOfMonthStr,
    endOfMonthStr,
    startOfMonth: getStartOfDayIST(startOfMonthStr),
    endOfMonth: getEndOfDayIST(endOfMonthStr),
  };
};

/**
 * Returns current "HH:MM" string in Asia/Kolkata 24-hour time.
 * @param {Date} [d=new Date()]
 * @returns {string} e.g. "08:15"
 */
export const getCurrentHoursMinutesIST = (d = new Date()) => {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE_IST,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
};

/**
 * Returns current hour integer (0-23) in Asia/Kolkata timezone.
 * @param {Date} [d=new Date()]
 * @returns {number}
 */
export const getCurrentHourIST = (d = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE_IST,
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(d);
  const hourPart = parts.find((p) => p.type === 'hour');
  return parseInt(hourPart?.value || '0', 10);
};

/**
 * Determine Meal Type (BREAKFAST, LUNCH, DINNER) based on IST time.
 * @param {Object} [settings] optional BusinessSettings
 * @returns {string} 'BREAKFAST' | 'LUNCH' | 'DINNER'
 */
export const getCurrentMealTypeIST = (settings = null) => {
  const timeStr = getCurrentHoursMinutesIST();

  if (settings) {
    if (timeStr >= settings.breakfastStartTime && timeStr <= settings.breakfastEndTime) {
      return 'BREAKFAST';
    }
    if (timeStr >= settings.lunchStartTime && timeStr <= settings.lunchEndTime) {
      return 'LUNCH';
    }
    if (timeStr >= settings.dinnerStartTime && timeStr <= settings.dinnerEndTime) {
      return 'DINNER';
    }
  }

  // Fallback defaults based on IST hours
  const hour = getCurrentHourIST();
  if (hour >= 6 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 16) return 'LUNCH';
  return 'DINNER';
};
