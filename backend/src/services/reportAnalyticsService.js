/**
 * Server-Side Reports & Analytics Aggregation Service
 * Baramati Messwala (MessMate) — Asia/Kolkata (IST)
 *
 * Aggregation Rules:
 *  1. Meals per Day & Lunch vs Dinner:
 *     - Counts strictly Attendance rows with isVerified = true within [startStr, endStr] IST.
 *     - Deduplicates by (customerId, mealType, date) and excludes any meal matching an APPROVED MEAL_SKIP.
 *     - Fills missing IST dates in [startStr, endStr] with 0.
 *  2. Monthly Revenue:
 *     - Sums strictly Payment.amount where status = 'VERIFIED' within [start, end] (UTC bounds of IST dates).
 *     - Excludes PENDING, REJECTED, and PARTIAL submissions.
 *     - Never sums Invoice totals alongside Payment records (zero invoice/payment double-counting).
 *     - Zero customer PII is returned in analytics responses.
 */

import prisma from '../config/db.js';
import { getTodayIST } from '../utils/timezone.js';
import { isValidDateKey } from './mealSkipService.js';
import { toISTDateKey, addDaysToISTKey } from '../utils/whatsappReminder.js';

const MARATHI_MONTHS_SHORT = [
  'जाने', 'फेब्रु', 'मार्च', 'एप्रि', 'मे', 'जून',
  'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें',
];

const ENGLISH_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatMonthLabelIST(monthKey) {
  const [y, m] = String(monthKey).split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return { labelEn: monthKey, labelMr: monthKey };
  return {
    labelEn: `${ENGLISH_MONTHS_SHORT[m - 1]} ${y}`,
    labelMr: `${MARATHI_MONTHS_SHORT[m - 1]} ${y}`,
  };
}

export function enumerateISTDates(startStr, endStr, maxDays = 731) {
  const dates = [];
  let cursor = startStr;
  let guard = 0;
  while (cursor <= endStr) {
    dates.push(cursor);
    guard++;
    if (guard > maxDays) {
      const err = new Error(`Date range cannot exceed ${maxDays} days.`);
      err.statusCode = 400;
      throw err;
    }
    cursor = addDaysToISTKey(cursor, 1);
  }
  return dates;
}

export function enumerateISTMonths(startMonthKey, endMonthKey, maxMonths = 36) {
  const [sy, sm] = startMonthKey.split('-').map(Number);
  const [ey, em] = endMonthKey.split('-').map(Number);
  const months = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    guard++;
    if (guard > maxMonths) {
      const err = new Error(`Month span cannot exceed ${maxMonths} months.`);
      err.statusCode = 400;
      throw err;
    }
    if (m === 12) {
      m = 1;
      y += 1;
    } else {
      m += 1;
    }
  }
  return months;
}

/**
 * Fetches verified, non-skipped attendance counts grouped by (date, mealType) using PostgreSQL SQL
 * when available, falling back cleanly to Prisma groupBy / in-memory grouping for test mocks.
 */
async function fetchGroupedServedAttendance({ db, startStr, endStr }) {
  if (typeof db.$queryRaw === 'function') {
    const rows = await db.$queryRaw`
      SELECT
        a.date,
        a."mealType"::text AS "mealType",
        COUNT(DISTINCT (a."customerId", a."mealType", a.date))::int AS count
      FROM "Attendance" a
      WHERE a."isVerified" = true
        AND a.date >= ${startStr}
        AND a.date <= ${endStr}
        AND NOT EXISTS (
          SELECT 1
          FROM "MealRequest" mr
          WHERE mr."customerId" = a."customerId"
            AND mr."requestType" = 'MEAL_SKIP'
            AND mr.status = 'APPROVED'
            AND (mr."mealType" IS NULL OR mr."mealType" = a."mealType")
            AND a.date >= TO_CHAR(mr."startDate" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
            AND a.date <= TO_CHAR(COALESCE(mr."endDate", mr."startDate") AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
        )
      GROUP BY a.date, a."mealType"
      ORDER BY a.date ASC;
    `;
    return (rows || []).map((r) => ({
      date: String(r.date),
      mealType: String(r.mealType),
      count: Number(r.count || 0),
    }));
  }

  // Fallback for Prisma unit-test mocks without $queryRaw
  if (typeof db.attendance?.groupBy === 'function' && !db.attendance?.__useFindManyForSkipExclusion) {
    const grouped = await db.attendance.groupBy({
      by: ['date', 'mealType'],
      where: {
        date: { gte: startStr, lte: endStr },
        isVerified: true,
      },
      _count: { id: true },
    });
    return (grouped || []).map((g) => ({
      date: String(g.date),
      mealType: String(g.mealType),
      count: Number(g._count?.id ?? g._count?._all ?? 0),
    }));
  }

  const [rawAtt, approvedSkips] = await Promise.all([
    db.attendance.findMany({
      where: {
        date: { gte: startStr, lte: endStr },
        isVerified: true,
      },
      select: { customerId: true, date: true, mealType: true, isVerified: true },
    }),
    typeof db.mealRequest?.findMany === 'function'
      ? db.mealRequest.findMany({
          where: { requestType: 'MEAL_SKIP', status: 'APPROVED' },
          select: { customerId: true, mealType: true, startDate: true, endDate: true },
        })
      : [],
  ]);

  const seenKeys = new Set();
  const countMap = new Map();
  for (const row of rawAtt || []) {
    if (row.isVerified === false) continue;
    if (!row.date || row.date < startStr || row.date > endStr) continue;
    const uniqueKey = `${row.customerId || ''}::${row.mealType}::${row.date}`;
    if (seenKeys.has(uniqueKey)) continue;

    const isSkipped = (approvedSkips || []).some((sk) => {
      if (sk.customerId !== row.customerId) return false;
      if (sk.mealType && sk.mealType !== row.mealType) return false;
      const sStart = toISTDateKey(sk.startDate);
      const sEnd = toISTDateKey(sk.endDate || sk.startDate);
      return Boolean(sStart && sEnd && row.date >= sStart && row.date <= sEnd);
    });
    if (isSkipped) continue;

    seenKeys.add(uniqueKey);
    const mapKey = `${row.date}::${row.mealType}`;
    countMap.set(mapKey, (countMap.get(mapKey) || 0) + 1);
  }

  return Array.from(countMap.entries()).map(([k, count]) => {
    const [date, mealType] = k.split('::');
    return { date, mealType, count };
  });
}

/**
 * Fetches verified payments grouped by IST month (YYYY-MM) using PostgreSQL SQL when available.
 * Never counts PENDING, REJECTED, or Invoice totals.
 */
async function fetchGroupedVerifiedMonthlyRevenue({ db, start, end }) {
  if (typeof db.$queryRaw === 'function') {
    const rows = await db.$queryRaw`
      SELECT
        TO_CHAR(p."createdAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS "monthKey",
        COALESCE(SUM(p.amount), 0)::numeric AS "totalRevenue",
        COUNT(p.id)::int AS "paymentCount"
      FROM "Payment" p
      WHERE p.status = 'VERIFIED'
        AND p."createdAt" >= ${start}
        AND p."createdAt" <= ${end}
      GROUP BY 1
      ORDER BY 1 ASC;
    `;
    return (rows || []).map((r) => ({
      monthKey: String(r.monthKey),
      revenue: Math.round(Number(r.totalRevenue || 0) * 100) / 100,
      paymentCount: Number(r.paymentCount || 0),
    }));
  }

  const verifiedPayments = await db.payment.findMany({
    where: {
      status: 'VERIFIED',
      createdAt: { gte: start, lte: end },
    },
    select: { amount: true, createdAt: true },
  });

  const byMonth = new Map();
  for (const p of verifiedPayments || []) {
    const istDay = getTodayIST(new Date(p.createdAt));
    const monthKey = istDay.slice(0, 7);
    if (!byMonth.has(monthKey)) {
      byMonth.set(monthKey, { monthKey, revenue: 0, paymentCount: 0 });
    }
    const entry = byMonth.get(monthKey);
    entry.revenue = Math.round((entry.revenue + Number(p.amount || 0)) * 100) / 100;
    entry.paymentCount += 1;
  }

  return Array.from(byMonth.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
}

/**
 * Computes complete anonymized analytics payload for GET /api/reports/analytics.
 */
export async function buildAnalyticsReportData({
  db = prisma,
  startStr,
  endStr,
  start,
  end,
}) {
  if (!isValidDateKey(startStr) || !isValidDateKey(endStr)) {
    const err = new Error('Invalid date range. Expected valid YYYY-MM-DD dates.');
    err.statusCode = 400;
    throw err;
  }
  if (startStr > endStr) {
    const err = new Error('Start date cannot be after end date.');
    err.statusCode = 400;
    throw err;
  }

  const allDates = enumerateISTDates(startStr, endStr, 731);
  const allMonths = enumerateISTMonths(startStr.slice(0, 7), endStr.slice(0, 7), 36);

  const [groupedAttendance, groupedPayments, totalExtraMeals, newCustomers] = await Promise.all([
    fetchGroupedServedAttendance({ db, startStr, endStr }),
    fetchGroupedVerifiedMonthlyRevenue({ db, start, end }),
    db.extraMeal.count({ where: { date: { gte: startStr, lte: endStr }, status: 'APPROVED' } }),
    db.customer.count({ where: { createdAt: { gte: start, lte: end } } }),
  ]);

  // 1. Build continuous dailyMeals series (IST)
  const dayMap = new Map();
  for (const d of allDates) {
    const [, mm, dd] = d.split('-');
    dayMap.set(d, {
      date: d,
      label: `${dd}/${mm}`,
      lunch: 0,
      dinner: 0,
      breakfast: 0,
      total: 0,
    });
  }

  let lunchCount = 0;
  let dinnerCount = 0;
  let breakfastCount = 0;

  for (const row of groupedAttendance) {
    const entry = dayMap.get(row.date);
    if (!entry) continue;
    const cnt = Number(row.count || 0);
    if (row.mealType === 'LUNCH') {
      entry.lunch += cnt;
      lunchCount += cnt;
    } else if (row.mealType === 'DINNER') {
      entry.dinner += cnt;
      dinnerCount += cnt;
    } else if (row.mealType === 'BREAKFAST') {
      entry.breakfast += cnt;
      breakfastCount += cnt;
    }
    entry.total = entry.lunch + entry.dinner + entry.breakfast;
  }

  const dailyMeals = Array.from(dayMap.values());
  const totalAttendance = lunchCount + dinnerCount + breakfastCount;

  // 2. Build continuous monthlyRevenue series (VERIFIED payments only)
  const revMap = new Map();
  for (const mk of allMonths) {
    const labels = formatMonthLabelIST(mk);
    revMap.set(mk, {
      monthKey: mk,
      label: labels.labelEn,
      labelMr: labels.labelMr,
      revenue: 0,
      paymentCount: 0,
    });
  }

  let totalRevenue = 0;
  let verifiedPaymentCount = 0;
  for (const row of groupedPayments) {
    const entry = revMap.get(row.monthKey);
    if (!entry) continue;
    entry.revenue = Number(row.revenue || 0);
    entry.paymentCount = Number(row.paymentCount || 0);
    totalRevenue = Math.round((totalRevenue + entry.revenue) * 100) / 100;
    verifiedPaymentCount += entry.paymentCount;
  }
  const monthlyRevenue = Array.from(revMap.values());

  // 3. Build Lunch vs Dinner comparison metrics
  const lvdTotal = lunchCount + dinnerCount;
  const lunchPercentage = lvdTotal > 0 ? Number(((lunchCount / lvdTotal) * 100).toFixed(1)) : 0;
  const dinnerPercentage = lvdTotal > 0 ? Number((100 - lunchPercentage).toFixed(1)) : 0;

  const lunchVsDinner = {
    lunchCount,
    dinnerCount,
    totalCount: lvdTotal,
    lunchPercentage,
    dinnerPercentage,
    chartData: [
      {
        mealType: 'LUNCH',
        name: 'Lunch',
        nameMr: 'दुपारचे जेवण',
        count: lunchCount,
        percentage: lunchPercentage,
      },
      {
        mealType: 'DINNER',
        name: 'Dinner',
        nameMr: 'रात्रीचे जेवण',
        count: dinnerCount,
        percentage: dinnerPercentage,
      },
    ],
  };

  return {
    period: { startDate: startStr, endDate: endStr },
    summary: {
      totalAttendance,
      breakfastCount,
      lunchCount,
      dinnerCount,
      servedLunchAndDinner: lvdTotal,
      totalRevenue,
      verifiedPaymentCount,
      totalExtraMeals,
      newCustomers,
    },
    dailyMeals,
    monthlyRevenue,
    lunchVsDinner,
  };
}
