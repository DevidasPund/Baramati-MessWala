import { isRebateEligibleMealSkip } from '../services/mealSkipService.js';

const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Format a Date/ISO input strictly as YYYY-MM-DD in Asia/Kolkata (IST).
 */
export const formatISTDateString = (value) => {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

/**
 * Returns total calendar days in (year, month) cleanly supporting leap years (e.g., Feb 2028 = 29).
 */
export const getDaysInMonthUTC = (year, month) =>
  new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();

/**
 * Build honest monthly attendance calendar days:
 * - Days with actual attendance records => ATE
 * - Approved MEAL_SKIP days => SKIPPED
 * - Past/today Sundays inside an active subscription without attendance/skip => HOLIDAY
 * - All other days (missing attendance, future dates, pre-subscription, post-subscription) => EMPTY (neutral)
 *   Never emits synthetic RED/ABSENT records for missing or out-of-range days.
 */
export const buildMonthCalendarDays = ({
  targetYear,
  targetMonth,
  todayStr,
  activeSub = null,
  monthlyAttendances = [],
  monthSkips = [],
  perMealRate = 0,
}) => {
  const daysInMonth = getDaysInMonthUTC(targetYear, targetMonth);
  const subStartStr = activeSub?.startDate ? formatISTDateString(activeSub.startDate) : null;
  const subEndStr = activeSub?.endDate ? formatISTDateString(activeSub.endDate) : null;

  const days = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dStr === todayStr;
    const isFuture = dStr > todayStr;
    const withinSubscription = Boolean(
      subStartStr && subEndStr && dStr >= subStartStr && dStr <= subEndStr
    );
    const isSunday = new Date(Date.UTC(targetYear, targetMonth - 1, day)).getUTCDay() === 0;

    const dayAtts = monthlyAttendances.filter((a) => a.date === dStr);
    const matchingSkips = monthSkips.filter((s) => {
      const sStart = formatISTDateString(s.startDate);
      const sEnd = s.endDate ? formatISTDateString(s.endDate) : sStart;
      return Boolean(sStart && dStr >= sStart && dStr <= (sEnd || sStart));
    });
    const isSkipped = matchingSkips.length > 0;
    const rebateSkipCount = matchingSkips.filter(isRebateEligibleMealSkip).length;

    let status = 'EMPTY';
    let mealsServed = [];

    if (dayAtts.length > 0) {
      status = 'ATE';
      mealsServed = dayAtts.map((a) =>
        a.mealType === 'LUNCH' ? 'Lunch' : a.mealType === 'DINNER' ? 'Dinner' : 'Breakfast'
      );
    } else if (isSkipped) {
      status = 'SKIPPED';
      mealsServed = [
        rebateSkipCount > 0
          ? 'Meal Skipped (Rebate credited)'
          : 'Meal Skipped (Subscription extension policy)',
      ];
    } else if (isSunday && !isFuture && withinSubscription) {
      status = 'HOLIDAY';
      mealsServed = ['Mess Holiday'];
    } else {
      status = 'EMPTY';
    }

    days.push({
      dayNumber: day,
      date: dStr,
      status,
      isToday,
      isFuture,
      withinSubscription,
      mealsServed,
      charge:
        status === 'ATE'
          ? perMealRate * dayAtts.length
          : status === 'SKIPPED'
          ? (rebateSkipCount > 0 ? -perMealRate * rebateSkipCount : 0)
          : 0,
    });
  }

  return days;
};
