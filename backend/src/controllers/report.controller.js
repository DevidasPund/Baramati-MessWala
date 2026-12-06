import PDFDocument from 'pdfkit';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { generateExcelBuffer } from '../utils/excelExport.js';
import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from '../utils/timezone.js';

export const REPORT_TYPES = [
  'customers',
  'daily-attendance',
  'meal-attendance',
  'subscriptions',
  'subscription-expiry',
  'daily-collection',
  'monthly-revenue',
  'outstanding-payments',
  'payment-verification',
  'extra-meals',
  'meal-skips',
  'feedback-complaints',
];

const REPORT_ALIASES = {
  attendance: 'meal-attendance',
  revenue: 'daily-collection',
  payments: 'payment-verification',
};

/**
 * Resolves preset or explicit startDate/endDate into strict Asia/Kolkata bounds.
 */
export const resolveDateRange = ({ preset, startDate, endDate } = {}) => {
  const todayStr = getTodayIST();
  const [y, m] = todayStr.split('-').map(Number);

  const shiftDays = (baseStr, delta) => {
    const d = getStartOfDayIST(baseStr);
    d.setDate(d.getDate() + delta);
    return getTodayIST(d);
  };

  let startStr = startDate ? String(startDate).slice(0, 10) : `${y}-${String(m).padStart(2, '0')}-01`;
  let endStr = endDate ? String(endDate).slice(0, 10) : todayStr;

  switch (preset) {
    case 'today':
      startStr = todayStr;
      endStr = todayStr;
      break;
    case 'yesterday': {
      const yest = shiftDays(todayStr, -1);
      startStr = yest;
      endStr = yest;
      break;
    }
    case 'last_7_days':
      startStr = shiftDays(todayStr, -6);
      endStr = todayStr;
      break;
    case 'current_month':
      startStr = `${y}-${String(m).padStart(2, '0')}-01`;
      endStr = todayStr;
      break;
    case 'previous_month': {
      const prevMonthLast = new Date(y, m - 1, 0);
      const pmYear = prevMonthLast.getFullYear();
      const pmMonth = prevMonthLast.getMonth() + 1;
      startStr = `${pmYear}-${String(pmMonth).padStart(2, '0')}-01`;
      endStr = `${pmYear}-${String(pmMonth).padStart(2, '0')}-${String(prevMonthLast.getDate()).padStart(2, '0')}`;
      break;
    }
    case 'custom':
    default:
      break;
  }

  return {
    startStr,
    endStr,
    start: getStartOfDayIST(startStr),
    end: getEndOfDayIST(endStr),
  };
};

const formatDateIST = (val) => {
  if (!val) return '-';
  return new Date(val).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
};

const formatTimeIST = (val) => {
  if (!val) return '-';
  return new Date(val).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const buildReportDataset = async ({ type, preset, startDate, endDate, status, mealType, paymentMethod }) => {
  const canonicalType = REPORT_ALIASES[type] || type || 'meal-attendance';
  if (!REPORT_TYPES.includes(canonicalType)) {
    const err = new Error(`Unsupported report type: ${type}`);
    err.statusCode = 400;
    throw err;
  }

  const { startStr, endStr, start, end } = resolveDateRange({ preset, startDate, endDate });
  let title = 'MessMate Business Report';
  let rows = [];
  let summary = {};

  if (canonicalType === 'customers') {
    title = 'Customer Master Report';
    const customers = await prisma.customer.findMany({
      where: {
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      include: {
        subscriptions: { where: { status: 'ACTIVE' }, include: { plan: true }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
    rows = customers.map((c, i) => ({
      'Sr No': i + 1,
      'Customer Code': c.customerCode,
      Name: c.name,
      Phone: c.phone,
      Status: c.status,
      'Current Plan': c.subscriptions[0]?.plan?.name || 'No Active Plan',
      'Plan Expiry': formatDateIST(c.subscriptions[0]?.endDate),
      'Advance Balance (INR)': Number(c.advanceBalance || 0),
      'Joining Date': formatDateIST(c.joiningDate),
    }));
    summary = {
      totalCustomers: customers.length,
      activeCount: customers.filter((c) => ['ACTIVE', 'APPROVED'].includes(c.status)).length,
    };
  } else if (canonicalType === 'daily-attendance') {
    title = 'Daily Attendance Report';
    const records = await prisma.attendance.findMany({
      where: {
        date: { gte: startStr, lte: endStr },
        ...(mealType && mealType !== 'ALL' ? { mealType } : {}),
      },
      select: { date: true, mealType: true },
      orderBy: { date: 'desc' },
    });
    const byDate = new Map();
    for (const r of records) {
      if (!byDate.has(r.date)) {
        byDate.set(r.date, { date: r.date, total: 0, breakfast: 0, lunch: 0, dinner: 0 });
      }
      const entry = byDate.get(r.date);
      entry.total += 1;
      if (r.mealType === 'BREAKFAST') entry.breakfast += 1;
      if (r.mealType === 'LUNCH') entry.lunch += 1;
      if (r.mealType === 'DINNER') entry.dinner += 1;
    }
    rows = Array.from(byDate.values()).map((d, i) => ({
      'Sr No': i + 1,
      Date: d.date,
      Breakfast: d.breakfast,
      Lunch: d.lunch,
      Dinner: d.dinner,
      'Total Meals': d.total,
    }));
    summary = { totalMeals: records.length, daysCovered: rows.length };
  } else if (canonicalType === 'meal-attendance') {
    title = 'Meal-wise Attendance Report';
    const attendance = await prisma.attendance.findMany({
      where: {
        date: { gte: startStr, lte: endStr },
        ...(mealType && mealType !== 'ALL' ? { mealType } : {}),
      },
      include: { customer: true, scannedByStaff: true },
      orderBy: { scanTime: 'desc' },
    });
    rows = attendance.map((a, i) => ({
      'Sr No': i + 1,
      Date: a.date,
      'Meal Type': a.mealType,
      'Customer Code': a.customer?.customerCode || '-',
      'Customer Name': a.customer?.name || '-',
      'Scan Time (IST)': formatTimeIST(a.scanTime),
      Method: a.method,
      'Scanned By': a.scannedByStaff ? a.scannedByStaff.name : 'Self Scan / Direct',
    }));
    summary = { totalRecords: rows.length };
  } else if (canonicalType === 'subscriptions') {
    title = 'Subscription Report';
    const subs = await prisma.subscription.findMany({
      where: {
        ...(status && status !== 'ALL' ? { status } : {}),
        createdAt: { gte: start, lte: end },
      },
      include: { customer: true, plan: true },
      orderBy: { createdAt: 'desc' },
    });
    rows = subs.map((s, i) => ({
      'Sr No': i + 1,
      'Customer Code': s.customer?.customerCode || '-',
      'Customer Name': s.customer?.name || '-',
      Phone: s.customer?.phone || '-',
      Plan: s.plan?.name || '-',
      'Start Date': formatDateIST(s.startDate),
      'End Date': formatDateIST(s.endDate),
      'Amount (INR)': Number(s.amount || 0),
      Status: s.status,
    }));
    summary = { totalSubscriptions: rows.length };
  } else if (canonicalType === 'subscription-expiry') {
    title = 'Subscription Expiry Report';
    const in7Days = new Date(end);
    in7Days.setDate(in7Days.getDate() + 7);
    const subs = await prisma.subscription.findMany({
      where: {
        OR: [
          { status: 'EXPIRED' },
          { status: 'ACTIVE', endDate: { lte: in7Days } },
        ],
      },
      include: { customer: true, plan: true },
      orderBy: { endDate: 'asc' },
    });
    rows = subs.map((s, i) => ({
      'Sr No': i + 1,
      'Customer Code': s.customer?.customerCode || '-',
      'Customer Name': s.customer?.name || '-',
      Phone: s.customer?.phone || '-',
      Plan: s.plan?.name || '-',
      'Expiry Date': formatDateIST(s.endDate),
      Status: s.status,
    }));
    summary = {
      totalExpiringOrExpired: rows.length,
      expiredCount: subs.filter((s) => s.status === 'EXPIRED').length,
    };
  } else if (canonicalType === 'daily-collection') {
    title = 'Daily Confirmed Collection Report';
    const payments = await prisma.payment.findMany({
      where: {
        status: 'VERIFIED',
        createdAt: { gte: start, lte: end },
        ...(paymentMethod && paymentMethod !== 'ALL' ? { paymentMethod } : {}),
      },
      include: { customer: true, invoice: true },
      orderBy: { createdAt: 'desc' },
    });
    const totalCollected = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    rows = payments.map((p, i) => ({
      'Sr No': i + 1,
      'Payment Number': p.paymentNumber,
      'Customer Code': p.customer?.customerCode || '-',
      'Customer Name': p.customer?.name || '-',
      'Invoice Number': p.invoice?.invoiceNumber || 'Advance / Direct',
      Method: p.paymentMethod,
      'UTR / Ref': p.transactionRef || '-',
      'Amount (INR)': Number(p.amount || 0),
      'Date (IST)': formatDateIST(p.createdAt),
    }));
    summary = { totalCollected, paymentCount: rows.length };
  } else if (canonicalType === 'monthly-revenue') {
    title = 'Monthly Revenue Report';
    const [payments, invoices] = await Promise.all([
      prisma.payment.findMany({
        where: { status: 'VERIFIED', createdAt: { gte: start, lte: end } },
        select: { amount: true, createdAt: true },
      }),
      prisma.invoice.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: { totalAmount: true, balanceDue: true, createdAt: true },
      }),
    ]);
    const monthMap = new Map();
    const getMonthKey = (d) => getTodayIST(new Date(d)).slice(0, 7);
    for (const p of payments) {
      const k = getMonthKey(p.createdAt);
      if (!monthMap.has(k)) monthMap.set(k, { month: k, collected: 0, invoiced: 0, outstanding: 0 });
      monthMap.get(k).collected += Number(p.amount || 0);
    }
    for (const inv of invoices) {
      const k = getMonthKey(inv.createdAt);
      if (!monthMap.has(k)) monthMap.set(k, { month: k, collected: 0, invoiced: 0, outstanding: 0 });
      monthMap.get(k).invoiced += Number(inv.totalAmount || 0);
      monthMap.get(k).outstanding += Number(inv.balanceDue || 0);
    }
    rows = Array.from(monthMap.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((mEntry, i) => ({
        'Sr No': i + 1,
        Month: mEntry.month,
        'Confirmed Collected (INR)': mEntry.collected,
        'Total Invoiced (INR)': mEntry.invoiced,
        'Outstanding Balance (INR)': mEntry.outstanding,
      }));
    summary = {
      totalConfirmedCollected: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
      totalInvoiced: invoices.reduce((s, inv) => s + Number(inv.totalAmount || 0), 0),
    };
  } else if (canonicalType === 'outstanding-payments') {
    title = 'Outstanding Payment Report';
    const invoices = await prisma.invoice.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
        balanceDue: { gt: 0 },
      },
      include: { customer: true },
      orderBy: { balanceDue: 'desc' },
    });
    rows = invoices.map((inv, i) => ({
      'Sr No': i + 1,
      'Invoice Number': inv.invoiceNumber,
      'Customer Code': inv.customer?.customerCode || '-',
      'Customer Name': inv.customer?.name || '-',
      Phone: inv.customer?.phone || '-',
      'Total Amount (INR)': Number(inv.totalAmount || 0),
      'Paid Amount (INR)': Number(inv.paidAmount || 0),
      'Balance Due (INR)': Number(inv.balanceDue || 0),
      Status: inv.status,
      'Due Date': formatDateIST(inv.dueDate),
    }));
    summary = {
      totalOutstanding: invoices.reduce((s, inv) => s + Number(inv.balanceDue || 0), 0),
      invoiceCount: rows.length,
    };
  } else if (canonicalType === 'payment-verification') {
    title = 'Payment Verification Report';
    const payments = await prisma.payment.findMany({
      where: {
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(paymentMethod && paymentMethod !== 'ALL' ? { paymentMethod } : {}),
        createdAt: { gte: start, lte: end },
      },
      include: { customer: true, invoice: true },
      orderBy: { createdAt: 'desc' },
    });
    rows = payments.map((p, i) => ({
      'Sr No': i + 1,
      'Payment Number': p.paymentNumber,
      'Customer Name': p.customer?.name || '-',
      'Customer Code': p.customer?.customerCode || '-',
      Phone: p.customer?.phone || '-',
      'Invoice Number': p.invoice?.invoiceNumber || 'N/A',
      'Amount (INR)': Number(p.amount || 0),
      'Payment Method': p.paymentMethod,
      'Transaction Ref': p.transactionRef || '-',
      Status: p.status,
      'Date (IST)': formatDateIST(p.createdAt),
    }));
    summary = {
      totalPayments: rows.length,
      verifiedAmount: payments.filter((p) => p.status === 'VERIFIED').reduce((s, p) => s + Number(p.amount || 0), 0),
      pendingCount: payments.filter((p) => p.status === 'PENDING').length,
      rejectedCount: payments.filter((p) => p.status === 'REJECTED').length,
    };
  } else if (canonicalType === 'extra-meals') {
    title = 'Extra Meal Report';
    const extraMeals = await prisma.extraMeal.findMany({
      where: {
        date: { gte: startStr, lte: endStr },
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      include: { customer: true },
      orderBy: { date: 'desc' },
    });
    rows = extraMeals.map((em, i) => ({
      'Sr No': i + 1,
      Date: em.date,
      'Customer Code': em.customer?.customerCode || '-',
      'Customer Name': em.customer?.name || '-',
      'Meal Category': em.mealCategory,
      'Meal Type': em.mealType,
      Count: em.count,
      'Rate (INR)': Number(em.chargePerMeal || 0),
      'Total Amount (INR)': Number(em.totalAmount || 0),
      Status: em.status,
    }));
    summary = {
      totalCount: extraMeals.reduce((s, em) => s + Number(em.count || 0), 0),
      totalBilled: extraMeals.filter((em) => em.status === 'APPROVED').reduce((s, em) => s + Number(em.totalAmount || 0), 0),
    };
  } else if (canonicalType === 'meal-skips') {
    title = 'Meal Skip Report';
    const skips = await prisma.mealRequest.findMany({
      where: {
        requestType: 'MEAL_SKIP',
        createdAt: { gte: start, lte: end },
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      include: { customer: true },
      orderBy: { createdAt: 'desc' },
    });
    rows = skips.map((sk, i) => ({
      'Sr No': i + 1,
      'Customer Code': sk.customer?.customerCode || '-',
      'Customer Name': sk.customer?.name || '-',
      'Meal Type': sk.mealType || 'ALL',
      'Start Date': formatDateIST(sk.startDate),
      'End Date': formatDateIST(sk.endDate),
      Reason: sk.reason || '-',
      Status: sk.status,
    }));
    summary = { totalSkipRequests: rows.length };
  } else if (canonicalType === 'feedback-complaints') {
    title = 'Feedback & Complaints Report';
    const [feedbacks, complaints] = await Promise.all([
      prisma.feedback.findMany({
        where: { createdAt: { gte: start, lte: end } },
        include: { customer: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.complaint.findMany({
        where: { createdAt: { gte: start, lte: end } },
        include: { customer: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const combined = [
      ...complaints.map((c) => ({
        Category: `Complaint (${c.category})`,
        'Customer Name': c.customer?.name || '-',
        'Customer Code': c.customer?.customerCode || '-',
        Details: `${c.subject}: ${c.description || ''}`.trim(),
        Rating: '-',
        Status: c.status,
        Date: formatDateIST(c.createdAt),
      })),
      ...feedbacks.map((f) => ({
        Category: `Feedback (${f.mealType || 'MEAL'})`,
        'Customer Name': f.customer?.name || '-',
        'Customer Code': f.customer?.customerCode || '-',
        Details: f.comments || '-',
        Rating: `${f.rating}/5`,
        Status: 'SUBMITTED',
        Date: formatDateIST(f.createdAt),
      })),
    ];
    rows = combined.map((item, i) => ({ 'Sr No': i + 1, ...item }));
    summary = { totalComplaints: complaints.length, totalFeedbacks: feedbacks.length };
  }

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    type: canonicalType,
    title,
    period: { startDate: startStr, endDate: endStr },
    columns,
    rows,
    summary,
  };
};

// Summary KPI and Analytics report (Asia/Kolkata boundaries fixed)
export const getAnalyticsReport = async (req, res, next) => {
  try {
    const { preset, startDate, endDate } = req.query;
    const { startStr, endStr, start, end } = resolveDateRange({ preset, startDate, endDate });

    const [
      totalAttendance,
      breakfastCount,
      lunchCount,
      dinnerCount,
      totalPayments,
      totalExtraMeals,
      newCustomers,
    ] = await Promise.all([
      prisma.attendance.count({ where: { date: { gte: startStr, lte: endStr } } }),
      prisma.attendance.count({ where: { date: { gte: startStr, lte: endStr }, mealType: 'BREAKFAST' } }),
      prisma.attendance.count({ where: { date: { gte: startStr, lte: endStr }, mealType: 'LUNCH' } }),
      prisma.attendance.count({ where: { date: { gte: startStr, lte: endStr }, mealType: 'DINNER' } }),
      prisma.payment.findMany({
        where: { status: 'VERIFIED', createdAt: { gte: start, lte: end } },
        select: { amount: true },
      }),
      prisma.extraMeal.count({ where: { date: { gte: startStr, lte: endStr }, status: 'APPROVED' } }),
      prisma.customer.count({ where: { createdAt: { gte: start, lte: end } } }),
    ]);

    const totalRevenue = totalPayments.reduce((s, p) => s + Number(p.amount), 0);

    return successResponse(res, 'Analytics report generated', {
      period: { startDate: startStr, endDate: endStr },
      summary: {
        totalAttendance,
        breakfastCount,
        lunchCount,
        dinnerCount,
        totalRevenue,
        totalExtraMeals,
        newCustomers,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Paginated 12-type Business Reports JSON endpoint
export const getBusinessReport = async (req, res, next) => {
  try {
    const { type = 'meal-attendance', preset, startDate, endDate, status, mealType, paymentMethod, page = 1, limit = 25 } = req.query;
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

    const dataset = await buildReportDataset({ type, preset, startDate, endDate, status, mealType, paymentMethod });
    const total = dataset.rows.length;
    const startIdx = (parsedPage - 1) * parsedLimit;
    const paginatedRows = dataset.rows.slice(startIdx, startIdx + parsedLimit);

    return successResponse(res, 'Business report generated', {
      type: dataset.type,
      title: dataset.title,
      period: dataset.period,
      columns: dataset.columns,
      rows: paginatedRows,
      summary: dataset.summary,
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.max(1, Math.ceil(total / parsedLimit)),
      },
    });
  } catch (error) {
    if (error.statusCode === 400) {
      return errorResponse(res, error.message, 400);
    }
    next(error);
  }
};

// Export Reports to Excel (.xlsx)
export const exportReportExcel = async (req, res, next) => {
  try {
    const { type = 'meal-attendance', preset, startDate, endDate, status, mealType, paymentMethod } = req.query;
    const dataset = await buildReportDataset({ type, preset, startDate, endDate, status, mealType, paymentMethod });
    const fileName = `MessMate_Report_${dataset.type}_${dataset.period.startDate}_${dataset.period.endDate}.xlsx`;
    const buffer = generateExcelBuffer(dataset.rows, dataset.type);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    return res.send(buffer);
  } catch (error) {
    if (error.statusCode === 400) return errorResponse(res, error.message, 400);
    next(error);
  }
};

// Export Reports to CSV (.csv)
export const exportReportCsv = async (req, res, next) => {
  try {
    const { type = 'meal-attendance', preset, startDate, endDate, status, mealType, paymentMethod } = req.query;
    const dataset = await buildReportDataset({ type, preset, startDate, endDate, status, mealType, paymentMethod });
    const fileName = `MessMate_Report_${dataset.type}_${dataset.period.startDate}_${dataset.period.endDate}.csv`;

    const escapeCsv = (val) => {
      const str = val === null || val === undefined ? '' : String(val);
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const lines = [];
    if (dataset.columns.length > 0) {
      lines.push(dataset.columns.map(escapeCsv).join(','));
      for (const row of dataset.rows) {
        lines.push(dataset.columns.map((col) => escapeCsv(row[col])).join(','));
      }
    } else {
      lines.push('No records found');
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    return res.send(`\uFEFF${lines.join('\r\n')}`);
  } catch (error) {
    if (error.statusCode === 400) return errorResponse(res, error.message, 400);
    next(error);
  }
};

// Export Reports to PDF (.pdf)
export const exportReportPdf = async (req, res, next) => {
  try {
    const { type = 'meal-attendance', preset, startDate, endDate, status, mealType, paymentMethod } = req.query;
    const dataset = await buildReportDataset({ type, preset, startDate, endDate, status, mealType, paymentMethod });
    const fileName = `MessMate_Report_${dataset.type}_${dataset.period.startDate}_${dataset.period.endDate}.pdf`;

    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => {
      const pdfBuffer = Buffer.concat(chunks);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
      res.send(pdfBuffer);
    });

    doc.fontSize(16).fillColor('#205D48').text(`Baramati Messwala - ${dataset.title}`);
    doc.fontSize(10).fillColor('#475569').text(`Period: ${dataset.period.startDate} to ${dataset.period.endDate} | Total Rows: ${dataset.rows.length}`);
    doc.moveDown(0.75);

    if (dataset.rows.length === 0) {
      doc.fontSize(11).fillColor('#334155').text('No records found for the selected criteria.');
    } else {
      const maxCols = dataset.columns.slice(0, 7);
      doc.fontSize(8.5).fillColor('#0f172a').text(maxCols.join('  |  '));
      doc.moveTo(36, doc.y + 2).lineTo(800, doc.y + 2).stroke('#cbd5e1');
      doc.moveDown(0.4);

      for (const row of dataset.rows.slice(0, 200)) {
        const line = maxCols.map((c) => String(row[c] ?? '-').slice(0, 24)).join('  |  ');
        doc.fontSize(8).fillColor('#1e293b').text(line);
      }
    }

    doc.end();
  } catch (error) {
    if (error.statusCode === 400) return errorResponse(res, error.message, 400);
    next(error);
  }
};
