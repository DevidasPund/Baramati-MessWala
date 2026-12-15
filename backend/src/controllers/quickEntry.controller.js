import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  logAudit,
  recordTransactionalAudit,
  buildPaymentAuditDetails,
} from '../middleware/auditLogger.js';
import { getTodayIST } from '../utils/timezone.js';
import { calculateCustomerBalance } from '../services/billingCalculator.js';
import { processAttendanceRecord } from './attendance.controller.js';
import {
  MAX_PAYMENT_AMOUNT,
  isValidAmount,
  buildPaymentNumber,
  isPaymentNumberCollision,
  applyVerifiedPaymentToLedger,
} from './payment.controller.js';
import { publishAttendanceEvent, publishPaymentEvent } from '../utils/realtimeHub.js';
import { validateTransactionRef } from '../utils/utrValidator.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const toISTDateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

export const maskPhone = (phone = '') => {
  const clean = String(phone || '').trim();
  if (clean.length <= 4) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 1)}***${clean.slice(-2)}`;
  return `${clean.slice(0, 2)}${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-2)}`;
};

const normalizeQuickPaymentMethod = (rawMethod = 'CASH') => {
  const upper = String(rawMethod || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (upper === 'CASH') return { dbMethod: 'CASH', modeLabel: 'CASH' };
  if (upper === 'UPI') return { dbMethod: 'UPI', modeLabel: 'UPI' };
  if (['BANK_TRANSFER', 'BANK', 'NEFT', 'IMPS', 'RTGS'].includes(upper)) {
    return { dbMethod: 'UPI', modeLabel: 'BANK_TRANSFER' };
  }
  return null;
};

const buildCustomerQuickSummary = async (customerId, viewerRole = 'ADMIN') => {
  const todayStr = getTodayIST();
  const [yearStr, monthStr] = todayStr.split('-');
  const currentYear = Number(yearStr);
  const currentMonth = Number(monthStr);

  const [customer, subscriptions, openInvoices, todayAttendanceRecords, recentAttendance, recentPayments, calc] =
    await Promise.all([
      prisma.customer.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          customerCode: true,
          name: true,
          phone: true,
          status: true,
          joiningDate: true,
          advanceBalance: true,
        },
      }),
      prisma.subscription.findMany({
        where: { customerId },
        include: {
          plan: {
            select: { id: true, name: true, code: true, includedMeals: true, price: true, durationDays: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.invoice.findMany({
        where: {
          customerId,
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          invoiceNumber: true,
          billingMonth: true,
          billingYear: true,
          totalAmount: true,
          paidAmount: true,
          balanceDue: true,
          status: true,
          dueDate: true,
        },
      }),
      prisma.attendance.findMany({
        where: { customerId, date: todayStr },
        orderBy: { scanTime: 'asc' },
        select: {
          id: true,
          mealType: true,
          date: true,
          scanTime: true,
          method: true,
        },
      }),
      prisma.attendance.findMany({
        where: { customerId },
        orderBy: { scanTime: 'desc' },
        take: 5,
        select: {
          id: true,
          mealType: true,
          date: true,
          scanTime: true,
          method: true,
        },
      }),
      prisma.payment.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          invoice: { select: { invoiceNumber: true } },
        },
      }),
      calculateCustomerBalance(customerId, currentMonth, currentYear),
    ]);

  if (!customer) return null;

  const activeDateMatched = subscriptions.find((sub) => {
    if (sub.status !== 'ACTIVE') return false;
    const startKey = toISTDateKey(sub.startDate);
    const endKey = toISTDateKey(sub.endDate);
    return startKey && endKey && startKey <= todayStr && endKey >= todayStr;
  });

  const primarySubscription = activeDateMatched || subscriptions[0] || null;
  const outstandingAmount = openInvoices.reduce((acc, inv) => acc + Number(inv.balanceDue || 0), 0);
  const advanceBalance = Number(customer.advanceBalance || 0);
  const remainingBalance = outstandingAmount > 0 ? outstandingAmount : Number(calc?.pendingBalance || 0);

  const mealFlags = {
    BREAKFAST: todayAttendanceRecords.some((a) => a.mealType === 'BREAKFAST'),
    LUNCH: todayAttendanceRecords.some((a) => a.mealType === 'LUNCH'),
    DINNER: todayAttendanceRecords.some((a) => a.mealType === 'DINNER'),
  };

  const masked = maskPhone(customer.phone);
  const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(viewerRole);

  return {
    customer: {
      id: customer.id,
      customerCode: customer.customerCode,
      name: customer.name,
      phone: isAdmin ? customer.phone : masked,
      maskedPhone: masked,
      status: customer.status,
      joiningDate: customer.joiningDate,
      advanceBalance,
    },
    subscription: primarySubscription
      ? {
          id: primarySubscription.id,
          status: primarySubscription.status,
          isDateValidToday: Boolean(activeDateMatched),
          startDate: primarySubscription.startDate,
          endDate: primarySubscription.endDate,
          amount: Number(primarySubscription.amount || 0),
          plan: primarySubscription.plan,
        }
      : null,
    balance: {
      outstandingAmount,
      remainingBalance,
      advanceBalance,
      paidThisMonth: Number(calc?.paidThisMonth || 0),
      openInvoices: openInvoices.map((inv) => ({
        ...inv,
        totalAmount: Number(inv.totalAmount || 0),
        paidAmount: Number(inv.paidAmount || 0),
        balanceDue: Number(inv.balanceDue || 0),
      })),
    },
    todayAttendance: {
      date: todayStr,
      count: todayAttendanceRecords.length,
      meals: mealFlags,
      records: todayAttendanceRecords,
    },
    recentAttendance,
    recentPayments: recentPayments.map((p) => ({
      id: p.id,
      paymentNumber: p.paymentNumber,
      amount: Number(p.amount || 0),
      paymentMethod: p.paymentMethod,
      displayMethod: String(p.notes || '').includes('[Bank Transfer]') ? 'BANK_TRANSFER' : p.paymentMethod,
      transactionRef: p.transactionRef,
      status: p.status,
      notes: p.notes,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
      invoiceNumber: p.invoice?.invoiceNumber || null,
    })),
  };
};

// GET /api/quick-entry/search?q=...&limit=10
export const quickSearchCustomers = async (req, res, next) => {
  try {
    const rawQuery = req.query.q ?? req.query.search ?? '';
    const q = String(rawQuery).trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    if (!q) {
      return successResponse(res, 'Search query empty', {
        customers: [],
        pagination: { total: 0, page, limit, totalPages: 0 },
      });
    }

    const orConditions = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q } },
      { customerCode: { contains: q, mode: 'insensitive' } },
    ];
    if (UUID_REGEX.test(q)) {
      orConditions.push({ id: q });
    }

    const todayStr = getTodayIST();
    const customers = await prisma.customer.findMany({
      where: { OR: orConditions },
      skip,
      take: limit,
      orderBy: [{ status: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        customerCode: true,
        name: true,
        phone: true,
        status: true,
        advanceBalance: true,
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 3,
          select: {
            id: true,
            status: true,
            startDate: true,
            endDate: true,
            plan: {
              select: { name: true, includedMeals: true },
            },
          },
        },
        attendance: {
          where: { date: todayStr },
          select: { mealType: true },
        },
      },
    });

    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const formatted = customers.map((c) => {
      const sub = c.subscriptions.find((s) => s.status === 'ACTIVE') || c.subscriptions[0] || null;
      const masked = maskPhone(c.phone);
      return {
        id: c.id,
        customerCode: c.customerCode,
        name: c.name,
        phone: isAdmin ? c.phone : masked,
        maskedPhone: masked,
        status: c.status,
        advanceBalance: Number(c.advanceBalance || 0),
        subscriptionStatus: sub?.status || 'NONE',
        planName: sub?.plan?.name || null,
        includedMeals: sub?.plan?.includedMeals || [],
        todayMeals: c.attendance.map((a) => a.mealType),
      };
    });

    return successResponse(res, 'Customers fetched', { customers: formatted });
  } catch (error) {
    next(error);
  }
};

// GET /api/quick-entry/customers/:customerId
export const getQuickCustomerSummary = async (req, res, next) => {
  try {
    const { customerId } = req.params;
    if (!customerId || !UUID_REGEX.test(customerId)) {
      return errorResponse(res, 'Valid customer ID is required.', 400);
    }

    const summary = await buildCustomerQuickSummary(customerId, req.user.role);
    if (!summary) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    return successResponse(res, 'Customer quick summary fetched', summary);
  } catch (error) {
    next(error);
  }
};

// POST /api/quick-entry/attendance
export const quickAddAttendance = async (req, res, next) => {
  try {
    const { customerId, mealType, date } = req.body;
    if (!customerId || !UUID_REGEX.test(String(customerId))) {
      return errorResponse(res, 'Valid customerId is required.', 400, { code: 'INVALID_CUSTOMER_ID' });
    }

    const normalizedMeal = String(mealType || '').trim().toUpperCase();
    if (!['BREAKFAST', 'LUNCH', 'DINNER'].includes(normalizedMeal)) {
      return errorResponse(res, 'Invalid meal type. Choose BREAKFAST, LUNCH, or DINNER.', 400, {
        code: 'INVALID_MEAL_TYPE',
      });
    }

    const effectiveDate = date ? String(date).trim() : getTodayIST();
    if (!DATE_KEY_REGEX.test(effectiveDate)) {
      return errorResponse(res, 'Invalid date format. Expected YYYY-MM-DD.', 400, {
        code: 'INVALID_DATE',
      });
    }

    const customer = await prisma.customer.findUnique({
      where: { id: String(customerId) },
      include: {
        user: {
          select: { id: true, email: true, role: true, isActive: true },
        },
      },
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404, { code: 'CUSTOMER_NOT_FOUND' });
    }

    const actorRole = req.user.role;
    const staffId = req.user.staff?.id || null;
    const method = actorRole === 'STAFF' ? 'STAFF_SCANS_CUSTOMER' : 'MANUAL_ADMIN';
    const notes =
      actorRole === 'STAFF'
        ? `Quick Entry by Staff: ${req.user.staff?.name || req.user.email} (${req.user.staff?.staffCode || 'STAFF'})`
        : `Quick Entry by Admin (${req.user.email})`;

    // Reuse existing validation + atomic attendance creation engine (does NOT bypass subscription rules)
    const result = await processAttendanceRecord({
      customer,
      mealType: normalizedMeal,
      dateStr: effectiveDate,
      method,
      staffId,
      notes,
    });

    if (!result.allowed) {
      return errorResponse(res, result.reason, 400, {
        code: result.code,
        alreadyMarked: Boolean(result.alreadyMarked),
        markedAt: result.markedAt || null,
        existingScanTime: result.existingScanTime || null,
        mealType: normalizedMeal,
        plan: result.planName || null,
        customer: { name: customer.name, code: customer.customerCode },
      });
    }

    await logAudit(
      req.user.id,
      'QUICK_ENTRY_ATTENDANCE',
      'Attendance',
      result.attendance.id,
      {
        customerId: customer.id,
        customerCode: customer.customerCode,
        mealType: normalizedMeal,
        date: effectiveDate,
        actorRole,
        staffId,
      },
      req
    );

    publishAttendanceEvent('ATTENDANCE_RECORDED', {
      attendanceId: result.attendance.id,
      customerId: customer.id,
      customerName: customer.name,
      customerCode: customer.customerCode,
      mealType: normalizedMeal,
      date: effectiveDate,
      method,
      scanTime: result.attendance.scanTime,
      planName: result.planName,
    });

    const summary = await buildCustomerQuickSummary(customer.id, actorRole);

    return successResponse(
      res,
      'Attendance added successfully.',
      {
        attendance: result.attendance,
        plan: result.planName,
        summary,
      },
      201
    );
  } catch (error) {
    next(error);
  }
};

// POST /api/quick-entry/payments
export const quickRecordPayment = async (req, res, next) => {
  try {
    const {
      customerId,
      invoiceId,
      amount,
      paymentMethod = 'CASH',
      transactionRef,
      paymentDate,
      remarks,
    } = req.body;

    if (!customerId || !UUID_REGEX.test(String(customerId))) {
      return errorResponse(res, 'Valid customerId is required.', 400, { code: 'INVALID_CUSTOMER_ID' });
    }

    const numericAmount = Number(amount);
    if (!amount || !isValidAmount(numericAmount)) {
      return errorResponse(
        res,
        `Valid payment amount between ₹1 and ₹${MAX_PAYMENT_AMOUNT.toLocaleString('en-IN')} is required.`,
        400,
        { code: 'INVALID_AMOUNT' }
      );
    }

    const normalized = normalizeQuickPaymentMethod(paymentMethod);
    if (!normalized) {
      return errorResponse(res, 'Unsupported payment mode. Use CASH, UPI, or BANK_TRANSFER.', 400, {
        code: 'INVALID_PAYMENT_METHOD',
      });
    }
    const { dbMethod, modeLabel } = normalized;

    let parsedDate = new Date();
    if (paymentDate) {
      const rawDt = String(paymentDate).trim();
      const dt = DATE_KEY_REGEX.test(rawDt) ? new Date(`${rawDt}T12:00:00+05:30`) : new Date(rawDt);
      if (Number.isNaN(dt.getTime())) {
        return errorResponse(res, 'Invalid payment date.', 400, { code: 'INVALID_PAYMENT_DATE' });
      }
      parsedDate = dt;
    }

    const rawKey = req.headers['idempotency-key'] || req.body.idempotencyKey;
    const idempotencyKey = rawKey ? String(rawKey).trim().slice(0, 128) : null;

    if (idempotencyKey) {
      const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
      if (existing) {
        const summary = await buildCustomerQuickSummary(existing.customerId, req.user.role);
        return successResponse(
          res,
          'Duplicate submission prevented (idempotent response).',
          { payment: existing, isIdempotent: true, summary },
          200
        );
      }
    }

    const utrCheck = validateTransactionRef(transactionRef, { required: false });
    if (!utrCheck.valid) {
      return errorResponse(res, utrCheck.message, 400, { code: 'INVALID_TRANSACTION_REF' });
    }
    const cleanRef = utrCheck.normalized;
    if (cleanRef) {
      const dupRef = await prisma.payment.findFirst({
        where: {
          transactionRef: { equals: cleanRef, mode: 'insensitive' },
          status: { not: 'REJECTED' },
        },
      });
      if (dupRef) {
        return errorResponse(res, 'This transaction / reference ID already exists.', 409, {
          code: 'DUPLICATE_TRANSACTION_REF',
        });
      }
    }

    const customer = await prisma.customer.findUnique({ where: { id: String(customerId) } });
    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404, { code: 'CUSTOMER_NOT_FOUND' });
    }

    let targetedInvoice = null;
    if (invoiceId) {
      targetedInvoice = await prisma.invoice.findUnique({ where: { id: String(invoiceId) } });
      if (!targetedInvoice) {
        return errorResponse(res, 'Selected invoice not found.', 404, { code: 'INVOICE_NOT_FOUND' });
      }
      if (targetedInvoice.customerId !== customer.id) {
        return errorResponse(res, 'Invoice does not belong to the selected customer.', 403, {
          code: 'INVOICE_CUSTOMER_MISMATCH',
        });
      }
    }

    // Enforce existing authorization rules:
    // SUPER_ADMIN / ADMIN verify immediately and update balances/invoices;
    // STAFF records payment as PENDING verification with full actor attribution (does not auto-verify).
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const paymentStatus = isAdmin ? 'VERIFIED' : 'PENDING';
    const actorLabel = isAdmin
      ? `Admin (${req.user.email})`
      : `Staff: ${req.user.staff?.name || req.user.email} (${req.user.staff?.staffCode || 'STAFF'})`;
    const modeTag = modeLabel === 'BANK_TRANSFER' ? '[Bank Transfer] ' : '';
    const cleanRemarks = remarks ? String(remarks).trim().slice(0, 240) : '';
    const noteParts = [
      `${modeTag}Quick Entry by ${actorLabel}`,
      !isAdmin ? '[Pending Admin Verification]' : null,
      cleanRemarks || null,
    ].filter(Boolean);
    const compiledNotes = noteParts.join(' — ');

    let txOutcome;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        txOutcome = await prisma.$transaction(
          async (tx) => {
            const paymentNumber = await buildPaymentNumber(tx, attempt, {
              customerId: customer.id,
              customerCode: customer.customerCode,
            });

            let resolvedInvoiceId = targetedInvoice?.id || null;
            let openInvoices = [];
            if (isAdmin && !targetedInvoice) {
              openInvoices = await tx.invoice.findMany({
                where: {
                  customerId: customer.id,
                  status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
                  balanceDue: { gt: 0 },
                },
                orderBy: { createdAt: 'asc' },
              });
              if (openInvoices.length > 0) {
                resolvedInvoiceId = openInvoices[0].id;
              }
            }

            const payment = await tx.payment.create({
              data: {
                paymentNumber,
                customerId: customer.id,
                invoiceId: resolvedInvoiceId,
                amount: numericAmount,
                paymentMethod: dbMethod,
                transactionRef: cleanRef,
                idempotencyKey,
                status: paymentStatus,
                verifiedById: isAdmin ? req.user.id : null,
                verifiedAt: isAdmin ? parsedDate : null,
                notes: compiledNotes,
              },
            });

            let appliedToInvoices = 0;
            let creditedAdvance = 0;

            if (isAdmin) {
              if (targetedInvoice) {
                const fresh = await tx.invoice.findUnique({ where: { id: targetedInvoice.id } });
                const balance = Math.max(0, Number(fresh.balanceDue || 0));
                appliedToInvoices = Math.min(numericAmount, balance);
                creditedAdvance = Math.max(0, numericAmount - appliedToInvoices);
                await applyVerifiedPaymentToLedger(tx, {
                  invoice: targetedInvoice,
                  customerId: customer.id,
                  amount: numericAmount,
                });
              } else if (openInvoices.length > 0) {
                let remaining = numericAmount;
                for (const inv of openInvoices) {
                  if (remaining <= 0) break;
                  const invBalance = Math.max(0, Number(inv.balanceDue || 0));
                  const applyAmt = Math.min(remaining, invBalance);
                  const newPaid = Number(inv.paidAmount || 0) + applyAmt;
                  const newBal = Math.max(0, invBalance - applyAmt);
                  const newStatus = newBal <= 0 ? 'PAID' : 'PARTIALLY_PAID';
                  await tx.invoice.update({
                    where: { id: inv.id },
                    data: {
                      paidAmount: newPaid,
                      balanceDue: newBal,
                      status: newStatus,
                    },
                  });
                  appliedToInvoices += applyAmt;
                  remaining -= applyAmt;
                }
                if (remaining > 0) {
                  await tx.customer.update({
                    where: { id: customer.id },
                    data: { advanceBalance: { increment: remaining } },
                  });
                  creditedAdvance = remaining;
                }
              } else {
                await applyVerifiedPaymentToLedger(tx, {
                  invoice: null,
                  customerId: customer.id,
                  amount: numericAmount,
                });
                creditedAdvance = numericAmount;
              }
            }

            await recordTransactionalAudit(tx, {
              userId: req.user.id,
              action: 'QUICK_ENTRY_PAYMENT',
              entity: 'Payment',
              entityId: payment.id,
              details: buildPaymentAuditDetails({
                actorUserId: req.user.id,
                actorRole: req.user.role,
                actionType: isAdmin ? 'QUICK_ENTRY_PAYMENT_VERIFIED' : 'QUICK_ENTRY_PAYMENT_SUBMITTED',
                payment,
                previousStatus: null,
                newStatus: paymentStatus,
                reason: cleanRemarks || null,
                extra: {
                  customerCode: customer.customerCode,
                  paymentMode: modeLabel,
                  appliedToInvoices,
                  creditedAdvance,
                },
              }),
              req,
            });

            return { payment, appliedToInvoices, creditedAdvance };
          },
          { maxWait: 15000, timeout: 35000 }
        );
        break;
      } catch (txErr) {
        if (isPaymentNumberCollision(txErr) && attempt < 4) {
          continue;
        }
        // Race condition on same idempotencyKey
        const target = txErr?.meta?.target;
        const isIdempRace =
          txErr?.code === 'P2002' &&
          ((Array.isArray(target) && target.includes('idempotencyKey')) ||
            String(target || '').includes('idempotencyKey'));
        if (isIdempRace && idempotencyKey) {
          const dupPayment = await prisma.payment.findUnique({ where: { idempotencyKey } });
          if (dupPayment) {
            const summary = await buildCustomerQuickSummary(customer.id, req.user.role);
            return successResponse(
              res,
              'Duplicate submission prevented (idempotent response).',
              { payment: dupPayment, isIdempotent: true, summary },
              200
            );
          }
        }
        throw txErr;
      }
    }

    publishPaymentEvent('PAYMENT_RECORDED', {
      paymentId: txOutcome.payment.id,
      paymentNumber: txOutcome.payment.paymentNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerCode: customer.customerCode,
      amount: numericAmount,
      paymentMethod: dbMethod,
      displayMethod: modeLabel,
      status: paymentStatus,
      recordedByRole: req.user.role,
      recordedAt: txOutcome.payment.createdAt,
    });

    const summary = await buildCustomerQuickSummary(customer.id, req.user.role);

    return successResponse(
      res,
      isAdmin
        ? 'Payment recorded and verified successfully.'
        : 'Payment recorded as PENDING verification (awaiting Admin approval).',
      {
        payment: {
          ...txOutcome.payment,
          amount: Number(txOutcome.payment.amount || 0),
          displayMethod: modeLabel,
        },
        appliedToInvoices: txOutcome.appliedToInvoices,
        creditedAdvance: txOutcome.creditedAdvance,
        summary,
      },
      201
    );
  } catch (error) {
    next(error);
  }
};
