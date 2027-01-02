import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { getTodayIST, getStartOfDayIST, getEndOfDayIST, getMonthBoundsIST } from '../utils/timezone.js';
import { getMonthKeyIST } from '../services/revenueService.js';
import { performDatabaseBackup } from '../utils/backupService.js';
import { logAudit } from '../middleware/auditLogger.js';
import {
  countActiveCustomers,
  buildActiveSubscriptionForActiveCustomerWhere,
} from '../services/activeCustomerService.js';
import { logTimingEvent, trackFirstDbQuery } from '../utils/timing.js';

export const getDashboardStats = async (req, res, next) => {
  const handlerStartHr = performance.now();
  logTimingEvent('admin_dashboard_start', { reqId: req.requestId });
  try {
    const todayStr = getTodayIST();
    const startOfToday = getStartOfDayIST(todayStr);
    const endOfToday = getEndOfDayIST(todayStr);

    const { startOfMonthStr, startOfMonth, endOfMonth } = getMonthBoundsIST(todayStr);
    const [currentYearStr, currentMonthStr] = todayStr.split('-');
    const currentYear = Number(currentYearStr);
    const currentMonth = Number(currentMonthStr);

    const today = getStartOfDayIST(todayStr);
    const in7Days = new Date(endOfToday);
    in7Days.setDate(in7Days.getDate() + 7);

    // Dynamic Attendance Range (7d, 14d, 30d) - default 7d in IST
    const attendanceRange = req.query.attendanceRange || '7d';
    const attendanceDays = attendanceRange === '30d' ? 30 : (attendanceRange === '14d' ? 14 : 7);
    const rangeAgo = new Date(startOfToday);
    rangeAgo.setDate(rangeAgo.getDate() - (attendanceDays - 1));
    const minRangeDayStr = getTodayIST(rangeAgo);

    // 6 months date range in IST
    const sixMonthsStart = new Date(currentYear, currentMonth - 6, 1);
    const sixMonthsAgo = getStartOfDayIST(getTodayIST(sixMonthsStart));

    // Execute queries in structured batches to prevent connection pool exhaustion
    const dbStartHr = performance.now();
    const [
      customerCounts,
      todayAttendances,
      rangeAttendance,
      currentMonthAttendanceCount,
      monthlyVerifiedPayments,
      todayVerifiedPayments,
      todayDabbasGroup,
      activeCustomersCount,
      last6MonthsPayments,
      last6MonthsInvoices,
      unpaidInvoices,
      expiringSubscriptions,
      plansWithSubs,
      recentAttendance,
      recentPayments,
      recentCustomers,
      pendingExtraMeals,
      pendingComplaints,
      outstandingInvoicesList,
      newCustomersThisMonthCount,
      todayExtraMealsCount,
      monthlyExtraMealsCount,
      pendingPaymentVerificationsCount,
      expiredSubscriptionsCount,
      pendingSkipRequestsCount,
      openComplaintsCount,
      last6MonthsCustomers,
      customersWithDuesGroups,
    ] = await Promise.all([
      // 1. Customer Counts grouped by status
      prisma.customer.groupBy({
        by: ['status'],
        _count: { id: true },
      }),

      // 2. Today's attendance grouped by meal type
      prisma.attendance.groupBy({
        by: ['mealType'],
        where: { date: todayStr },
        _count: { id: true },
      }),

      // 3. Dynamic range attendance batch
      prisma.attendance.findMany({
        where: { date: { gte: minRangeDayStr, lte: todayStr } },
        select: { date: true, mealType: true },
      }),

      // 4. Current month total attendance count
      prisma.attendance.count({
        where: { date: { gte: startOfMonthStr, lte: todayStr } },
      }),

      // 5. Monthly verified revenue aggregate (Asia/Kolkata month boundaries)
      prisma.payment.aggregate({
        where: {
          status: 'VERIFIED',
          OR: [
            { verifiedAt: { gte: startOfMonth, lte: endOfMonth } },
            { verifiedAt: null, createdAt: { gte: startOfMonth, lte: endOfMonth } },
          ],
        },
        _sum: { amount: true },
      }),

      // 5b. Today's actual verified revenue aggregate (Cash + UPI received today in Asia/Kolkata)
      prisma.payment.aggregate({
        where: {
          status: 'VERIFIED',
          OR: [
            { verifiedAt: { gte: startOfToday, lte: endOfToday } },
            { verifiedAt: null, createdAt: { gte: startOfToday, lte: endOfToday } },
          ],
        },
        _sum: { amount: true },
      }),

      // 6. Today's dabbas grouped by status
      prisma.dailyDabba.groupBy({
        by: ['status'],
        where: { date: todayStr },
        _count: { id: true },
      }),

      // 7. Consistent active customer count (ACTIVE/APPROVED + valid non-expired ACTIVE subscription)
      countActiveCustomers(prisma, todayStr),

      // 8. Last 6 months payments batch
      prisma.payment.findMany({
        where: {
          status: 'VERIFIED',
          OR: [
            { verifiedAt: { gte: sixMonthsAgo } },
            { verifiedAt: null, createdAt: { gte: sixMonthsAgo } },
          ],
        },
        select: { amount: true, createdAt: true, verifiedAt: true },
      }),

      // 8. Last 6 months invoices for pending/billed comparison
      prisma.invoice.findMany({
        where: {
          createdAt: { gte: sixMonthsAgo },
          status: { not: 'CANCELLED' },
        },
        select: { totalAmount: true, paidAmount: true, balanceDue: true, status: true, createdAt: true },
      }),

      // 9. Pending payments aggregate (excludes PAID and CANCELLED)
      prisma.invoice.aggregate({
        where: {
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        _sum: { balanceDue: true },
      }),

      // 10. Expiring subscriptions in next 7 days
      prisma.subscription.count({
        where: {
          status: 'ACTIVE',
          endDate: { gte: today, lte: in7Days },
        },
      }),

      // 11. Subscription distribution by plan
      prisma.subscriptionPlan.findMany({
        select: {
          name: true,
          code: true,
          _count: {
            select: { subscriptions: { where: { status: 'ACTIVE' } } },
          },
        },
      }),

      // 12. Recent activities (5 of each)
      prisma.attendance.findMany({
        take: 5,
        orderBy: { scanTime: 'desc' },
        include: { customer: { select: { name: true, customerCode: true } } },
      }),
      prisma.payment.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true, customerCode: true } } },
      }),
      prisma.customer.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, customerCode: true, phone: true, status: true, createdAt: true },
      }),
      prisma.extraMeal.findMany({
        where: { status: 'PENDING' },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true, customerCode: true } } },
      }),
      prisma.complaint.findMany({
        where: { status: 'OPEN' },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true, customerCode: true } } },
      }),
      // 14. Outstanding Invoices with customer and plan details for dashboard table
      prisma.invoice.findMany({
        where: {
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        take: 10,
        orderBy: { balanceDue: 'desc' },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              customerCode: true,
              phone: true,
              subscriptions: {
                where: { status: 'ACTIVE' },
                take: 1,
                include: { plan: { select: { name: true } } },
              },
            },
          },
        },
      }),
      // 15. New Customers registered this month
      prisma.customer.count({
        where: {
          createdAt: { gte: startOfMonth, lte: endOfMonth },
        },
      }),
      // 16. Real approved extra meals today & this month
      prisma.extraMeal.count({
        where: { date: todayStr, status: 'APPROVED' },
      }),
      prisma.extraMeal.count({
        where: { date: { gte: startOfMonthStr, lte: todayStr }, status: 'APPROVED' },
      }),
      // 17. Alert counts (pending payment verifications, expired subs, pending skips, open complaints)
      prisma.payment.count({ where: { status: 'PENDING' } }),
      prisma.subscription.count({ where: { status: 'EXPIRED' } }),
      prisma.mealRequest.count({ where: { requestType: 'MEAL_SKIP', status: 'PENDING' } }),
      prisma.complaint.count({ where: { status: 'OPEN' } }),
      // 18. Last 6 months customers for growth chart
      prisma.customer.findMany({
        where: { createdAt: { gte: sixMonthsAgo } },
        select: { createdAt: true },
      }),
      // 19. Exact count of distinct customers with outstanding dues
      prisma.invoice.groupBy({
        by: ['customerId'],
        where: {
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
      }),
    ]);
    const dbDurationMs = Math.round(performance.now() - dbStartHr);

    // Process Customer Counts in-memory
    let activeStatusCustomers = 0;
    let inactiveCustomers = 0;
    let pausedCustomers = 0;
    let pendingApprovalCustomers = 0;
    let approvedCustomers = 0;
    let totalCustomers = 0;
    for (const c of customerCounts) {
      totalCustomers += c._count.id;
      if (c.status === 'ACTIVE') activeStatusCustomers = c._count.id;
      if (c.status === 'APPROVED') approvedCustomers = c._count.id;
      if (c.status === 'PENDING_APPROVAL') pendingApprovalCustomers = c._count.id;
      if (c.status === 'INACTIVE') inactiveCustomers = c._count.id;
      if (c.status === 'PAUSED') pausedCustomers = c._count.id;
    }
    const activeCustomers = activeCustomersCount;
    const totalApprovedCustomers = activeStatusCustomers + approvedCustomers;

    // Process Today's Dabbas in-memory
    let dabbaPrepared = 0;
    let dabbaGiven = 0;
    let dabbaReturned = 0;
    let todayDabbaCount = 0;
    for (const d of todayDabbasGroup) {
      todayDabbaCount += d._count.id;
      if (d.status === 'PREPARED') dabbaPrepared = d._count.id;
      if (d.status === 'GIVEN') dabbaGiven = d._count.id;
      if (d.status === 'RETURNED') dabbaReturned = d._count.id;
    }

    // Process Today's Attendance in-memory
    let todayBreakfast = 0;
    let todayLunch = 0;
    let todayDinner = 0;
    let todayTotalAttendance = 0;
    for (const a of todayAttendances) {
      todayTotalAttendance += a._count.id;
      if (a.mealType === 'BREAKFAST') todayBreakfast = a._count.id;
      if (a.mealType === 'LUNCH') todayLunch = a._count.id;
      if (a.mealType === 'DINNER') todayDinner = a._count.id;
    }

    const monthlyRevenue = Number(monthlyVerifiedPayments._sum?.amount || 0);
    const todayRevenue = Number(todayVerifiedPayments._sum?.amount || 0);
    const pendingPayments = Number(unpaidInvoices._sum?.balanceDue || 0);
    const revenuePool = monthlyRevenue + pendingPayments;
    const collectionRate =
      revenuePool > 0 ? Math.min(100, Math.round((monthlyRevenue / revenuePool) * 100)) : null;
    const activeSubscriptions = plansWithSubs.reduce((acc, p) => acc + (p._count?.subscriptions || 0), 0);
    const totalExtraMeals = todayExtraMealsCount || 0;

    // Process Attendance Trend in-memory for requested range (7d, 14d, 30d)
    const attendanceMap = new Map();
    for (const rec of rangeAttendance) {
      if (!attendanceMap.has(rec.date)) {
        attendanceMap.set(rec.date, { total: 0, breakfast: 0, lunch: 0, dinner: 0 });
      }
      const dayData = attendanceMap.get(rec.date);
      dayData.total += 1;
      if (rec.mealType === 'BREAKFAST') dayData.breakfast += 1;
      if (rec.mealType === 'LUNCH') dayData.lunch += 1;
      if (rec.mealType === 'DINNER') dayData.dinner += 1;
    }

    const marathiDays = ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
    const marathiMonths = [
      'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
      'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'
    ];

    const dailyAttendanceTrend = [];
    for (let i = attendanceDays - 1; i >= 0; i--) {
      const d = new Date(startOfToday);
      d.setDate(d.getDate() - i);
      const dStr = getTodayIST(d);
      const counts = attendanceMap.get(dStr) || { total: 0, breakfast: 0, lunch: 0, dinner: 0 };
      const istDayIdx = new Date(`${dStr}T12:00:00+05:30`).getDay();
      const istDateParts = dStr.split('-').map(Number);
      const marathiDay = marathiDays[istDayIdx];
      dailyAttendanceTrend.push({
        date: dStr,
        day: new Date(`${dStr}T12:00:00+05:30`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }),
        marathiDay,
        formattedDate: `${istDateParts[2]} ${marathiMonths[istDateParts[1] - 1].slice(0, 3)}`,
        dayLabel: attendanceDays <= 7 ? `${marathiDay} (${istDateParts[2]}/${istDateParts[1]})` : `${istDateParts[2]}/${istDateParts[1]}`,
        total: counts.total,
        breakfast: counts.breakfast,
        lunch: counts.lunch,
        dinner: counts.dinner,
      });
    }

    // Process 6-month revenue & pending comparison in-memory (strictly Asia/Kolkata month keys)
    const revenueMap = new Map();
    for (const pay of last6MonthsPayments) {
      const effectiveTs = pay.verifiedAt || pay.createdAt;
      const key = getMonthKeyIST(effectiveTs);
      revenueMap.set(key, (revenueMap.get(key) || 0) + Number(pay.amount));
    }

    const invoicePendingMap = new Map();
    const invoiceTotalMap = new Map();
    for (const inv of last6MonthsInvoices) {
      const key = getMonthKeyIST(inv.createdAt);
      invoicePendingMap.set(key, (invoicePendingMap.get(key) || 0) + Number(inv.balanceDue || 0));
      invoiceTotalMap.set(key, (invoiceTotalMap.get(key) || 0) + Number(inv.totalAmount || 0));
    }

    const customerGrowthMap = new Map();
    for (const c of last6MonthsCustomers) {
      const key = getMonthKeyIST(c.createdAt);
      customerGrowthMap.set(key, (customerGrowthMap.get(key) || 0) + 1);
    }

    const customerGrowth = [];
    const revenueTrend = [];
    for (let m = 5; m >= 0; m--) {
      const mDate = new Date(Date.UTC(currentYear, currentMonth - 1 - m, 15));
      const key = getMonthKeyIST(mDate);
      const [mYearStr, mMonthStr] = key.split('-');
      const mYear = Number(mYearStr);
      const mMonthIdx = Number(mMonthStr) - 1;
      const collected = revenueMap.get(key) || 0;
      const pending = invoicePendingMap.get(key) || 0;
      const totalBilled = invoiceTotalMap.get(key) || 0;
      revenueTrend.push({
        month: mDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'Asia/Kolkata' }),
        monthMarathi: marathiMonths[mMonthIdx],
        year: mYear,
        label: `${marathiMonths[mMonthIdx]} ${mYear}`,
        collected,
        pending,
        totalBilled,
        revenue: collected, // backward compatibility
      });
      customerGrowth.push({
        month: mDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'Asia/Kolkata' }),
        monthMarathi: marathiMonths[mMonthIdx],
        year: mYear,
        label: `${marathiMonths[mMonthIdx]} ${mYear}`,
        newCustomers: customerGrowthMap.get(key) || 0,
      });
    }

    // Subscription Distribution
    const subscriptionDistribution = plansWithSubs.map((plan) => ({
      name: plan.name,
      count: plan._count.subscriptions,
      code: plan.code,
    }));

    // Assemble Unified Real Activity Feed (Top 10 real events from DB)
    const rawEvents = [
      ...recentCustomers.map((c) => ({
        id: `cust-${c.id}`,
        type: 'CUSTOMER_REGISTRATION',
        title: c.status === 'APPROVED' || c.status === 'ACTIVE' ? 'ग्राहक मंजूर झाला' : 'नवीन ग्राहक नोंदणी',
        name: c.name,
        code: c.customerCode,
        phone: c.phone,
        status: c.status,
        timestamp: c.createdAt,
        details: c.status === 'PENDING_APPROVAL' ? 'पडताळणी प्रलंबित' : 'खाते मंजूर',
        badgeColor: c.status === 'PENDING_APPROVAL' ? 'amber' : 'emerald',
      })),
      ...recentPayments.map((p) => ({
        id: `pay-${p.id}`,
        type: 'PAYMENT_RECEIVED',
        title: p.status === 'VERIFIED' ? 'पेमेंट प्रमाणित' : 'पेमेंट जमा नोंद',
        name: p.customer?.name || 'ग्राहक',
        code: p.customer?.customerCode || '',
        phone: '',
        status: p.status,
        timestamp: p.createdAt,
        details: `₹${Number(p.amount).toLocaleString('en-IN')} (${p.paymentMethod || 'UPI'})`,
        badgeColor: p.status === 'VERIFIED' ? 'emerald' : 'blue',
      })),
      ...recentAttendance.map((a) => ({
        id: `att-${a.id}`,
        type: 'ATTENDANCE_SCAN',
        title: a.mealType === 'LUNCH' ? 'दुपारचे जेवण हजेरी (QR)' : (a.mealType === 'DINNER' ? 'रात्रीचे जेवण हजेरी (QR)' : 'नाश्ता हजेरी (QR)'),
        name: a.customer?.name || 'ग्राहक',
        code: a.customer?.customerCode || '',
        phone: '',
        status: 'VERIFIED',
        timestamp: a.scanTime,
        details: `वेळ: ${new Date(a.scanTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
        badgeColor: 'teal',
      })),
    ];

    rawEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const activityFeed = rawEvents.slice(0, 10);

    logTimingEvent('admin_dashboard_complete', {
      reqId: req.requestId,
      dbDurationMs,
      durationMs: Math.round(performance.now() - handlerStartHr),
    });

    return successResponse(res, 'Dashboard metrics retrieved', {
      kpis: {
        totalCustomers,
        totalApprovedCustomers,
        pendingCustomerVerification: pendingApprovalCustomers,
        todayDabbaCount,
        dabbaPrepared,
        dabbaGiven,
        dabbaReturned,
        todayAttendance: todayTotalAttendance,
        currentMonthAttendance: currentMonthAttendanceCount,
        monthlyCollection: monthlyRevenue,
        pendingPayments,
        collectionRate,
        activeCustomers,
        inactiveCustomers,
        pausedCustomers,
        todayTotalAttendance,
        todayBreakfast,
        todayLunch,
        todayDinner,
        monthlyRevenue,
        todayCollection: todayRevenue,
        todayRevenue,
        pendingCustomersCount: customersWithDuesGroups?.length || 0,
        newCustomersThisMonth: newCustomersThisMonthCount || 0,
        activeSubscriptions,
        expiringSubscriptions,
        expiredSubscriptions: expiredSubscriptionsCount,
        totalExtraMeals,
        todayExtraMeals: todayExtraMealsCount || 0,
        monthlyExtraMeals: monthlyExtraMealsCount || 0,
        pendingPaymentVerifications: pendingPaymentVerificationsCount || 0,
        pendingSkipRequests: pendingSkipRequestsCount || 0,
        openComplaints: openComplaintsCount || 0,
      },
      alerts: {
        pendingApprovals: {
          count: pendingApprovalCustomers,
          link: '/admin/customer-verification',
          message: `${pendingApprovalCustomers} नवीन ग्राहक पडताळणी व मंजुरी प्रलंबित आहे`,
        },
        pendingPaymentVerifications: {
          count: pendingPaymentVerificationsCount,
          link: '/admin/payments',
          message: `${pendingPaymentVerificationsCount} पेमेंट नोंदी पडताळणीसाठी प्रलंबित आहेत`,
        },
        outstandingPayments: {
          count: outstandingInvoicesList?.length || 0,
          totalBalance: pendingPayments,
          link: '/admin/payment-management',
          message: `₹${pendingPayments.toLocaleString('en-IN')} थकबाकी येणे बाकी आहे`,
        },
        expiringSubscriptions: {
          count: expiringSubscriptions,
          link: '/admin/subscriptions',
          message: `${expiringSubscriptions} सबस्क्रिप्शन पुढील ७ दिवसांत संपत आहेत`,
        },
        expiredSubscriptions: {
          count: expiredSubscriptionsCount,
          link: '/admin/subscriptions',
          message: `${expiredSubscriptionsCount} सबस्क्रिप्शन कालबाह्य (Expired) झाले आहेत`,
        },
        pendingExtraMeals: {
          count: pendingExtraMeals.length,
          link: '/admin/extra-meals',
          message: `${pendingExtraMeals.length} अतिरिक्त जेवण विनंत्या मंजुरीसाठी शिल्लक`,
        },
        pendingSkipRequests: {
          count: pendingSkipRequestsCount,
          link: '/admin/extra-meals',
          message: `${pendingSkipRequestsCount} जेवण सुट्टी (Skip) विनंत्या प्रलंबित आहेत`,
        },
        openComplaints: {
          count: openComplaintsCount,
          link: '/admin/feedback',
          message: `${openComplaintsCount} तक्रारी/अभिप्राय सोडवणे बाकी आहे`,
        },
      },
      outstandingCustomers: (outstandingInvoicesList || []).map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customer?.id,
        customerName: inv.customer?.name || 'अज्ञात ग्राहक',
        customerCode: inv.customer?.customerCode || '',
        phone: inv.customer?.phone || '',
        planName: inv.customer?.subscriptions?.[0]?.plan?.name || 'नियमित मासिक मेस',
        balanceDue: Number(inv.balanceDue || 0),
        totalAmount: Number(inv.totalAmount || 0),
        dueDate: inv.dueDate,
        status: inv.status,
      })),
      charts: {
        dailyAttendanceTrend,
        revenueTrend,
        customerGrowth,
        subscriptionDistribution,
        paidVsOutstanding: [
          { name: 'Collected (Month)', value: monthlyRevenue, color: '#10b981' },
          { name: 'Outstanding', value: pendingPayments, color: '#ef4444' },
        ],
        activeVsInactive: [
          { name: 'Active', value: activeCustomers, color: '#10b981' },
          { name: 'Paused', value: pausedCustomers, color: '#f59e0b' },
          { name: 'Inactive', value: inactiveCustomers, color: '#ef4444' },
        ],
        mealWiseToday: [
          { name: 'Breakfast', count: todayBreakfast, color: '#f97316' },
          { name: 'Lunch', count: todayLunch, color: '#059669' },
          { name: 'Dinner', count: todayDinner, color: '#0284c7' },
        ],
      },
      activities: {
        feed: activityFeed,
        recentAttendance,
        recentPayments,
        recentCustomers,
        pendingExtraMeals,
        pendingComplaints,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Admin Manual Database Backup Trigger
export const triggerManualBackup = async (req, res, next) => {
  try {
    const adminEmail = req.user?.email || 'admin';
    const result = await performDatabaseBackup(`MANUAL_BY_${adminEmail}`);
    return successResponse(res, 'डेटाबॅकअप यशस्वीरित्या पूर्ण झाला.', { backup: result });
  } catch (error) {
    next(error);
  }
};

// Daily Ration Planner (Task 5: active subscriptions - approved skips + approved extras)
export const getDailyRationPlanner = async (req, res, next) => {
  try {
    const todayStr = getTodayIST();
    const dateStr = req.query.date || todayStr;
    const startOfDay = getStartOfDayIST(dateStr);
    const endOfDay = getEndOfDayIST(dateStr);

    // 1. Find all active subscriptions overlapping targetDate for eligible customers
    const subscriptions = await prisma.subscription.findMany({
      where: buildActiveSubscriptionForActiveCustomerWhere(dateStr),
      include: { plan: true },
    });

    const lunchCustomers = new Set();
    const dinnerCustomers = new Set();

    subscriptions.forEach((sub) => {
      const meals = sub.plan?.includedMeals || ['LUNCH', 'DINNER'];
      if (meals.includes('LUNCH')) lunchCustomers.add(sub.customerId);
      if (meals.includes('DINNER')) dinnerCustomers.add(sub.customerId);
    });

    const activeLunch = lunchCustomers.size;
    const activeDinner = dinnerCustomers.size;

    // 2. Count approved skips for Lunch & Dinner
    const skipsLunch = await prisma.mealRequest.count({
      where: {
        status: 'APPROVED',
        requestType: 'MEAL_SKIP',
        mealType: 'LUNCH',
        startDate: { lte: endOfDay },
        endDate: { gte: startOfDay },
      },
    });

    const skipsDinner = await prisma.mealRequest.count({
      where: {
        status: 'APPROVED',
        requestType: 'MEAL_SKIP',
        mealType: 'DINNER',
        startDate: { lte: endOfDay },
        endDate: { gte: startOfDay },
      },
    });

    // 3. Count approved extra meals
    const extraMealsLunch = await prisma.extraMeal.aggregate({
      where: {
        status: 'APPROVED',
        date: dateStr,
        mealType: 'LUNCH',
      },
      _sum: { count: true },
    });

    const extraMealsDinner = await prisma.extraMeal.aggregate({
      where: {
        status: 'APPROVED',
        date: dateStr,
        mealType: 'DINNER',
      },
      _sum: { count: true },
    });

    const extraLunch = extraMealsLunch._sum.count || 0;
    const extraDinner = extraMealsDinner._sum.count || 0;

    const expectedLunch = Math.max(0, activeLunch - skipsLunch + extraLunch);
    const expectedDinner = Math.max(0, activeDinner - skipsDinner + extraDinner);
    const totalDayMeals = expectedLunch + expectedDinner;

    // Standard raw material requirements per person
    // Atta: 100g (3-4 chapatis), Rice: 120g, Dal: 50g, Veggies: 150g, Cooking Oil: 25ml
    const calcIngredients = (count) => ({
      diners: count,
      attaKg: Number((count * 0.100).toFixed(2)),
      riceKg: Number((count * 0.120).toFixed(2)),
      dalKg: Number((count * 0.050).toFixed(2)),
      veggiesKg: Number((count * 0.150).toFixed(2)),
      oilLiters: Number((count * 0.025).toFixed(2)),
    });

    return successResponse(res, 'दैनिक रेशन व स्वयंपाक नियोजन प्राप्त झाले', {
      date: dateStr,
      lunch: {
        activeSubscribers: activeLunch,
        approvedSkips: skipsLunch,
        extraMeals: extraLunch,
        expectedDiners: expectedLunch,
        ingredients: calcIngredients(expectedLunch),
      },
      dinner: {
        activeSubscribers: activeDinner,
        approvedSkips: skipsDinner,
        extraMeals: extraDinner,
        expectedDiners: expectedDinner,
        ingredients: calcIngredients(expectedDinner),
      },
      totalDay: {
        totalMeals: totalDayMeals,
        totalIngredients: calcIngredients(totalDayMeals),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin Reset Customer PIN: POST /api/admin/customers/:id/reset-pin
 * - Generates cryptographically secure random 6-digit temporary PIN
 * - Returned ONCE to the admin in the API response (to give to customer)
 * - Stores ONLY the bcrypt hash in user.passwordHash (never plaintext)
 * - Sets mustChangePassword = true on Customer
 * - Clears any existing password reset tokens
 * - Logs audit log with admin ID
 */
export const adminResetCustomerPin = async (req, res, next) => {
  try {
    const { id } = req.params;

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!customer || !customer.user) {
      return errorResponse(res, 'Customer or associated user account not found.', 404);
    }

    // Generate cryptographically random 6-digit temporary PIN
    const temporaryPin = crypto.randomInt(100000, 999999).toString();
    const passwordHash = await bcrypt.hash(temporaryPin, 10);

    await prisma.$transaction(async (tx) => {
      // 1. Update user passwordHash
      await tx.user.update({
        where: { id: customer.user.id },
        data: { passwordHash },
      });

      // 2. Set mustChangePassword = true
      await tx.customer.update({
        where: { id: customer.id },
        data: { mustChangePassword: true },
      });

      // 3. Clear any active reset tokens
      await tx.passwordResetToken.deleteMany({
        where: { userId: customer.user.id },
      });
    });

    await logAudit(
      req.user.id,
      'ADMIN_RESET_PIN',
      'Customer',
      customer.id,
      {
        customerCode: customer.customerCode,
        customerPhone: customer.phone,
        temporaryPinGenerated: true,
      },
      req
    );

    return successResponse(res, 'तात्पुरता ६-अंकी पिन तयार करण्यात आला आहे. हा पिन फक्त एकदाच दाखवला जाईल.', {
      temporaryPin,
      customerName: customer.name,
      customerCode: customer.customerCode,
      customerPhone: customer.phone,
      mustChangePassword: true,
    });
  } catch (error) {
    next(error);
  }
};

// Admin/Owner Read-Only Audit Logs (no edit/delete routes exist anywhere)
export const getAuditLogs = async (req, res, next) => {
  try {
    const { entity, entityId, action, page = 1, limit = 50 } = req.query;
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (parsedPage - 1) * parsedLimit;

    const where = {};
    if (entity) where.entity = String(entity);
    if (entityId) where.entityId = String(entityId);
    if (action) where.action = String(action);

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip,
        take: parsedLimit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          userId: true,
          action: true,
          entity: true,
          entityId: true,
          details: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return successResponse(res, 'Audit logs fetched', {
      logs,
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.max(1, Math.ceil(total / parsedLimit)),
      },
    });
  } catch (error) {
    next(error);
  }
};
