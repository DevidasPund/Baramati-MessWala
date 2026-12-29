import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  logAudit,
  recordTransactionalAudit,
  buildPaymentAuditDetails,
} from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { getStartOfDayIST, getEndOfDayIST, getTodayIST, getMonthBoundsIST } from '../utils/timezone.js';
import { publishRealtimeEvent } from '../utils/realtimeHub.js';
import { generatePaymentReceiptPDF } from '../utils/pdfInvoice.js';
import { storageService } from '../integrations/storage.js';
import { uploadDir } from '../middleware/upload.js';
import { persistUpload } from '../utils/persistUpload.js';
import { validateTransactionRef } from '../utils/utrValidator.js';
import { generateNextPaymentNumber } from '../utils/paymentIdGenerator.js';
import { calculateCustomerBalance } from '../services/billingCalculator.js';
import {
  buildUpiPaymentUri,
  buildUpiTransactionRef,
  isValidUpiId,
  DEFAULT_BUSINESS_UPI_ID,
  DEFAULT_BUSINESS_PAYEE_NAME,
} from '../utils/upi.js';

export const VALID_PAYMENT_METHODS = ['UPI', 'CASH'];
export const MAX_PAYMENT_AMOUNT = 500000;
const SUPPORTED_METHODS = VALID_PAYMENT_METHODS;

export const isValidAmount = (amount) => {
  const num = Number(amount);
  return Number.isFinite(num) && num > 0 && num <= MAX_PAYMENT_AMOUNT;
};

export const buildPaymentNumber = async (tx, offset = 0, meta = {}) => {
  return generateNextPaymentNumber(tx, {
    customerId: meta.customerId,
    customerCode: meta.customerCode,
    year: meta.year,
    retryOffset: offset,
  });
};

export const isPaymentNumberCollision = (err) => {
  if (err?.code !== 'P2002') return false;
  const target = err?.meta?.target;
  if (Array.isArray(target)) return target.includes('paymentNumber');
  return String(target || '').includes('paymentNumber');
};

export const alreadyVerifiedError = () => {
  const err = new Error('This payment has already been verified. Duplicate verification is blocked.');
  err.statusCode = 409;
  return err;
};

const normalizePaymentMethod = (method = 'UPI') => {
  const upper = String(method || 'UPI').trim().toUpperCase();
  return SUPPORTED_METHODS.includes(upper) ? upper : null;
};

// Canonical payment number generator is imported from ../utils/paymentIdGenerator.js via buildPaymentNumber.

/**
 * Reconciles invoice paidAmount/balanceDue and credits any unallocated amount or overpayment to advanceBalance.
 */
export const applyVerifiedPaymentToLedger = async (tx, { invoice, customerId, amount }) => {
  const payAmt = Number(amount);
  if (invoice) {
    const freshInvoice = await tx.invoice.findUnique({ where: { id: invoice.id } });
    const balance = Math.max(0, Number(freshInvoice.balanceDue || 0));
    const appliedToInvoice = Math.min(payAmt, balance);
    const excess = Math.max(0, payAmt - appliedToInvoice);
    const newPaidAmount = Number(freshInvoice.paidAmount || 0) + appliedToInvoice;
    const newBalance = Math.max(0, balance - appliedToInvoice);
    const newStatus = newBalance <= 0 ? 'PAID' : 'PARTIALLY_PAID';

    await tx.invoice.update({
      where: { id: freshInvoice.id },
      data: {
        paidAmount: newPaidAmount,
        balanceDue: newBalance,
        status: newStatus,
      },
    });

    if (excess > 0) {
      await tx.customer.update({
        where: { id: customerId },
        data: { advanceBalance: { increment: excess } },
      });
    }
  } else {
    await tx.customer.update({
      where: { id: customerId },
      data: { advanceBalance: { increment: payAmt } },
    });
  }
};

// Compute verified payable UPI intent (URL + live QR payload) from database settings & invoice balance
export const getUpiPaymentIntent = async (req, res, next) => {
  try {
    const { invoiceId, customerId } = req.query;
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(req.user?.role);
    if (!isAdmin && req.user?.role !== 'CUSTOMER') {
      return errorResponse(res, 'Forbidden. Only Customer and Admin roles are permitted.', 403);
    }
    if (
      req.user?.role === 'CUSTOMER' &&
      customerId &&
      String(customerId) !== String(req.user.customer?.id || '')
    ) {
      return errorResponse(res, 'Access denied. You can only access your own UPI payment intent.', 403);
    }
    const targetCustomerId = req.user?.role === 'CUSTOMER' ? req.user.customer?.id : customerId;

    if (!targetCustomerId) {
      return errorResponse(res, 'Customer profile is required to prepare UPI payment.', 400, {
        code: 'CUSTOMER_REQUIRED',
      });
    }

    const [customer, settings] = await Promise.all([
      prisma.customer.findUnique({ where: { id: targetCustomerId } }),
      prisma.businessSettings.findUnique({ where: { id: 'default' } }),
    ]);

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404, { code: 'CUSTOMER_NOT_FOUND' });
    }

    const businessName = settings?.businessName || DEFAULT_BUSINESS_PAYEE_NAME;
    const payeeName = settings?.upiPayeeName || DEFAULT_BUSINESS_PAYEE_NAME;
    const rawUpiId = (settings?.upiId || process.env.OWNER_UPI_ID || DEFAULT_BUSINESS_UPI_ID).trim();

    if (!isValidUpiId(rawUpiId)) {
      return errorResponse(
        res,
        'मेसचे UPI खाते सेट केलेले नाही. कृपया व्यवस्थापकांशी संपर्क साधा. (Business UPI ID is missing or invalid.)',
        400,
        { code: 'UPI_NOT_CONFIGURED' }
      );
    }

    let invoice = null;
    let payableAmount = 0;

    if (invoiceId) {
      invoice = await prisma.invoice.findUnique({ where: { id: String(invoiceId) } });
      if (!invoice) {
        return errorResponse(res, 'Invoice not found.', 404, { code: 'INVOICE_NOT_FOUND' });
      }
      if (!isAdmin && invoice.customerId !== targetCustomerId) {
        return errorResponse(res, 'Access denied for this invoice.', 403, { code: 'FORBIDDEN' });
      }
      payableAmount = Number(invoice.balanceDue || 0);
      if (invoice.status === 'PAID' || payableAmount <= 0) {
        return errorResponse(res, 'हे बिल आधीच पूर्ण भरले आहे. (No pending balance due on this invoice.)', 400, {
          code: 'NO_DUE_BALANCE',
        });
      }
    } else {
      const unpaidInvoices = await prisma.invoice.findMany({
        where: {
          customerId: targetCustomerId,
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        orderBy: { dueDate: 'asc' },
      });
      payableAmount = unpaidInvoices.reduce((sum, inv) => sum + Number(inv.balanceDue || 0), 0);
      if (unpaidInvoices.length === 1) {
        invoice = unpaidInvoices[0];
      }
      if (payableAmount <= 0) {
        return errorResponse(res, 'सध्या कोणतीही थकबाकी शिल्लक नाही. (No outstanding dues available.)', 400, {
          code: 'NO_DUE_BALANCE',
        });
      }
    }

    const refSeed = invoice ? invoice.invoiceNumber : customer.customerCode;
    const transactionRef = buildUpiTransactionRef(refSeed);
    const transactionNote = invoice
      ? `Invoice Payment ${invoice.invoiceNumber}`
      : `Invoice Payment ${customer.customerCode}`;

    const built = buildUpiPaymentUri({
      upiId: rawUpiId,
      payeeName,
      amount: payableAmount,
      transactionRef,
      transactionNote,
    });

    if (!built.valid) {
      return errorResponse(res, built.reason, 400, { code: built.code });
    }

    return successResponse(res, 'UPI payment details ready', {
      upiId: built.params.pa,
      payeeName: built.params.pn,
      businessName,
      amount: Number(built.params.am),
      currency: built.params.cu,
      transactionRef: built.params.tr,
      transactionNote: built.params.tn,
      invoiceId: invoice ? invoice.id : null,
      invoiceNumber: invoice ? invoice.invoiceNumber : null,
      upiUrl: built.upiUrl,
    });
  } catch (error) {
    next(error);
  }
};

// Record payment (Customer submits UPI transaction or Admin enters Cash/UPI)
export const createPayment = async (req, res, next) => {
  try {
    const { invoiceId, customerId, amount, paymentMethod = 'UPI', transactionRef, notes } = req.body;
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(req.user?.role);

    if (!isAdmin && req.user?.role !== 'CUSTOMER') {
      return errorResponse(res, 'Forbidden. Role lacks permission to submit payments here.', 403);
    }

    if (
      req.user?.role === 'CUSTOMER' &&
      customerId &&
      String(customerId) !== String(req.user.customer?.id || '')
    ) {
      return errorResponse(res, 'Access denied. You can only submit payments for your own account.', 403);
    }

    const targetCustomerId = req.user.role === 'CUSTOMER' ? req.user.customer?.id : customerId;
    if (!targetCustomerId) {
      return errorResponse(res, 'Customer ID is required', 400);
    }

    const numericAmount = Number(amount);
    if (!amount || !isValidAmount(amount)) {
      return errorResponse(res, `A valid payment amount between 1 and ${MAX_PAYMENT_AMOUNT} is required`, 400);
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);
    if (!normalizedMethod) {
      return errorResponse(res, 'Unsupported payment method. Use CASH or UPI.', 400);
    }

    const customer = await prisma.customer.findUnique({ where: { id: targetCustomerId } });
    if (!customer) {
      return errorResponse(res, 'Customer not found', 404);
    }

    // Check Idempotency Key to prevent duplicate charges on retry
    const rawIdempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey;
    const idempotencyKey = rawIdempotencyKey ? String(rawIdempotencyKey).trim() : null;

    if (idempotencyKey) {
      const existingPayment = await prisma.payment.findUnique({
        where: { idempotencyKey },
        include: { invoice: true },
      });
      if (existingPayment) {
        return successResponse(
          res,
          'Payment already processed (Idempotent response).',
          { payment: existingPayment, isIdempotent: true },
          200
        );
      }
    }

    const utrCheck = validateTransactionRef(transactionRef, {
      required: req.user.role === 'CUSTOMER' && normalizedMethod === 'UPI',
    });
    if (!utrCheck.valid) {
      return errorResponse(res, utrCheck.message, 400);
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
        return errorResponse(res, 'This transaction reference (UTR) has already been submitted.', 409, {
          code: 'DUPLICATE_TRANSACTION_REF',
        });
      }
    }

    let invoice = null;
    if (invoiceId) {
      invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) {
        return errorResponse(res, 'Invoice not found', 404, { code: 'INVOICE_NOT_FOUND' });
      }
      if (invoice.customerId !== targetCustomerId) {
        return errorResponse(res, 'Invoice does not belong to the specified customer.', 403, {
          code: 'INVOICE_CUSTOMER_MISMATCH',
        });
      }
      if (req.user.role === 'CUSTOMER') {
        const remaining = Number(invoice.balanceDue || 0);
        if (invoice.status === 'PAID' || remaining <= 0) {
          return errorResponse(res, 'हे बिल आधीच पूर्ण भरले आहे. (This invoice has no remaining balance due.)', 400, {
            code: 'NO_DUE_BALANCE',
          });
        }
        if (numericAmount > remaining) {
          return errorResponse(
            res,
            `पेमेंट रक्कम बिलाच्या बाकी रकमेपेक्षा (₹${remaining}) जास्त असू शकत नाही. (Payment amount exceeds remaining invoice balance.)`,
            400,
            { code: 'INVALID_AMOUNT' }
          );
        }
      }
    }

    let screenshotUrl = null;
    if (req.file) {
      screenshotUrl = await persistUpload(req.file, {
        bucket: storageService.buckets.PAYMENT_SCREENSHOTS,
        folder: targetCustomerId,
        isPrivate: true,
      });
    }
    const initialStatus = isAdmin ? 'VERIFIED' : 'PENDING';

    let result;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        result = await prisma.$transaction(async (tx) => {
          const paymentNumber = await buildPaymentNumber(tx, attempt, {
            customerId: targetCustomerId,
            customerCode: customer.customerCode,
          });
          const payment = await tx.payment.create({
            data: {
              paymentNumber,
              invoiceId: invoice ? invoice.id : null,
              customerId: targetCustomerId,
              amount: numericAmount,
              paymentMethod: normalizedMethod,
              transactionRef: cleanRef,
              idempotencyKey: idempotencyKey || null,
              screenshotUrl,
              status: initialStatus,
              verifiedById: isAdmin ? req.user.id : null,
              verifiedAt: isAdmin ? new Date() : null,
              notes: notes || (isAdmin ? 'Recorded directly by admin' : 'Submitted by customer'),
            },
          });

          if (isAdmin) {
            await applyVerifiedPaymentToLedger(tx, {
              invoice,
              customerId: targetCustomerId,
              amount: numericAmount,
            });
          }

          await recordTransactionalAudit(tx, {
            userId: req.user.id,
            action: isAdmin ? 'PAYMENT_CREATED_VERIFIED' : 'CREATE_PAYMENT',
            entity: 'Payment',
            entityId: payment.id,
            details: buildPaymentAuditDetails({
              actorUserId: req.user.id,
              actorRole: req.user.role,
              actionType: isAdmin ? 'PAYMENT_CREATED_VERIFIED' : 'PAYMENT_SUBMITTED',
              payment,
              previousStatus: null,
              newStatus: initialStatus,
              reason: notes || null,
            }),
            req,
          });

          return payment;
        }, { maxWait: 15000, timeout: 35000 });
        break;
      } catch (txErr) {
        if (isPaymentNumberCollision(txErr) && attempt < 4) {
          continue;
        }
        const targetStr = Array.isArray(txErr?.meta?.target)
          ? txErr.meta.target.join(',')
          : String(txErr?.meta?.target || txErr?.message || '');
        if (
          txErr?.code === 'P2002' &&
          (targetStr.includes('unique_active_payment_transaction_ref') ||
            targetStr.toLowerCase().includes('transactionref'))
        ) {
          return errorResponse(res, 'This transaction reference (UTR) has already been submitted.', 409, {
            code: 'DUPLICATE_TRANSACTION_REF',
          });
        }
        throw txErr;
      }
    }

    if (initialStatus === 'VERIFIED') {
      whatsappService.sendNotification({
        customerId: customer.id,
        phone: customer.phone,
        templateType: 'PAYMENT_CONFIRMATION',
        data: {
          customerName: customer.name,
          amount: numericAmount,
          invoiceNumber: invoice ? invoice.invoiceNumber : 'N/A',
          paymentNumber: result.paymentNumber,
          method: normalizedMethod,
        },
      }).catch((err) => console.error('Payment notification err:', err));
    }

    publishRealtimeEvent('PAYMENT_RECORDED', {
      action: initialStatus === 'VERIFIED' ? 'PAYMENT_CREATED_VERIFIED' : 'PAYMENT_SUBMITTED',
      paymentId: result.id,
      paymentNumber: result.paymentNumber,
      customerId: customer.id,
      customerName: customer.name,
      amount: numericAmount,
      status: result.status,
      invoiceId: invoice ? invoice.id : null,
    });

    return successResponse(
      res,
      isAdmin
        ? 'Payment recorded and verified successfully.'
        : 'Payment submitted successfully. Awaiting admin verification.',
      { payment: result },
      201
    );
  } catch (error) {
    next(error);
  }
};

// Admin Verify or Reject Payment (Race-safe atomic transition from PENDING -> VERIFIED/REJECTED)
export const verifyPayment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    if (!['VERIFIED', 'REJECTED'].includes(status)) {
      return errorResponse(res, 'Status must be either VERIFIED or REJECTED', 400);
    }

    if (status === 'REJECTED' && (!notes || !String(notes).trim())) {
      return errorResponse(res, 'Rejection reason is required when rejecting a payment.', 400);
    }

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { invoice: true, customer: true },
    });

    if (!payment) {
      return errorResponse(res, 'Payment record not found', 404);
    }

    if (payment.status !== 'PENDING') {
      return errorResponse(
        res,
        `This payment has already been ${payment.status.toLowerCase()}. Duplicate verification or modification is blocked.`,
        409
      );
    }

    const previousStatus = payment.status;
    const result = await prisma.$transaction(async (tx) => {
      const mergedNotes = notes ? `${payment.notes ? `${payment.notes} | ` : ''}${String(notes).trim()}` : payment.notes;
      const claim = await tx.payment.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status,
          verifiedById: req.user.id,
          verifiedAt: new Date(),
          notes: mergedNotes,
        },
      });

      if (claim.count === 0) {
        throw alreadyVerifiedError();
      }

      const updatedPayment = await tx.payment.findUnique({
        where: { id },
        include: { invoice: true, customer: true },
      });

      if (status === 'VERIFIED') {
        await applyVerifiedPaymentToLedger(tx, {
          invoice: updatedPayment.invoiceId ? { id: updatedPayment.invoiceId } : null,
          customerId: updatedPayment.customerId,
          amount: Number(updatedPayment.amount),
        });
      }

      await recordTransactionalAudit(tx, {
        userId: req.user.id,
        action: `PAYMENT_${status}`,
        entity: 'Payment',
        entityId: id,
        details: buildPaymentAuditDetails({
          actorUserId: req.user.id,
          actorRole: req.user.role,
          actionType: status === 'VERIFIED' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
          payment: updatedPayment,
          previousStatus,
          newStatus: status,
          reason: notes || null,
        }),
        req,
      });

      return updatedPayment;
    }, { maxWait: 15000, timeout: 35000 });

    if (status === 'VERIFIED') {
      whatsappService.sendNotification({
        customerId: payment.customer.id,
        phone: payment.customer.phone,
        templateType: 'PAYMENT_CONFIRMATION',
        data: {
          customerName: payment.customer.name,
          amount: Number(payment.amount),
          invoiceNumber: payment.invoice ? payment.invoice.invoiceNumber : 'N/A',
          paymentNumber: payment.paymentNumber,
          method: payment.paymentMethod,
        },
      }).catch((err) => console.error('Payment notification err:', err));
    }

    publishRealtimeEvent('PAYMENT_RECORDED', {
      action: status === 'VERIFIED' ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
      paymentId: result.id,
      paymentNumber: payment.paymentNumber,
      customerId: payment.customerId,
      customerName: payment.customer?.name || null,
      amount: Number(result.amount),
      status: result.status,
      invoiceId: result.invoiceId || null,
      reason: notes ? String(notes).trim() : null,
    });

    return successResponse(res, `Payment marked as ${status}.`, { payment: result });
  } catch (error) {
    if (error.statusCode === 409) {
      return errorResponse(res, error.message, 409);
    }
    next(error);
  }
};

// Get Payments List with Date Range, Method, Status, and Search
export const getPayments = async (req, res, next) => {
  try {
    const {
      customerId,
      status,
      paymentMethod,
      search,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = req.query;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (parsedPage - 1) * parsedLimit;
    const take = parsedLimit;

    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(req.user?.role);
    if (!isAdmin && req.user?.role !== 'CUSTOMER') {
      return errorResponse(res, 'Forbidden. Only Customer and Admin roles may view payments.', 403);
    }

    const where = {};
    if (req.user.role === 'CUSTOMER') {
      if (customerId && String(customerId) !== String(req.user.customer?.id || '')) {
        return errorResponse(res, 'Access denied. You can only view your own payments.', 403);
      }
      where.customerId = req.user.customer?.id;
    } else if (customerId) {
      where.customerId = customerId;
    }

    if (status && status !== 'ALL') where.status = status;
    if (paymentMethod && paymentMethod !== 'ALL') where.paymentMethod = paymentMethod;

    if (startDate || endDate) {
      where.createdAt = {
        ...(startDate ? { gte: getStartOfDayIST(startDate) } : {}),
        ...(endDate ? { lte: getEndOfDayIST(endDate) } : {}),
      };
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { paymentNumber: { contains: q, mode: 'insensitive' } },
        { transactionRef: { contains: q, mode: 'insensitive' } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { customerCode: { contains: q, mode: 'insensitive' } } },
        { customer: { phone: { contains: q } } },
        { invoice: { invoiceNumber: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, payments] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, customerCode: true, phone: true } },
          invoice: {
            select: {
              id: true,
              invoiceNumber: true,
              totalAmount: true,
              paidAmount: true,
              balanceDue: true,
              billingMonth: true,
              billingYear: true,
            },
          },
        },
      }),
    ]);

    return successResponse(res, 'Payments fetched', {
      payments,
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (error) {
    next(error);
  }
};

// Owner Payment Management Statistics
export const getPaymentManagementStats = async (req, res, next) => {
  try {
    const todayStr = getTodayIST();
    const startOfToday = getStartOfDayIST(todayStr);
    const endOfToday = getEndOfDayIST(todayStr);
    const { startOfMonth, endOfMonth } = getMonthBoundsIST(todayStr);

    const [
      allTimeCollectedResult,
      todayCollectionResult,
      monthlyCollectionResult,
      unpaidInvoicesResult,
      pendingVerificationsAggregate,
      allInvoices,
      customersCount,
    ] = await Promise.all([
      prisma.payment.aggregate({
        where: { status: 'VERIFIED' },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: {
          status: 'VERIFIED',
          createdAt: { gte: startOfToday, lte: endOfToday },
        },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: {
          status: 'VERIFIED',
          createdAt: { gte: startOfMonth, lte: endOfMonth },
        },
        _sum: { amount: true },
      }),
      prisma.invoice.aggregate({
        where: {
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        _sum: { balanceDue: true },
      }),
      prisma.payment.aggregate({
        where: { status: 'PENDING' },
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.invoice.findMany({
        select: {
          customerId: true,
          status: true,
          balanceDue: true,
        },
      }),
      prisma.customer.count({
        where: { status: { in: ['ACTIVE', 'APPROVED'] } },
      }),
    ]);

    const unpaidCustomerIds = new Set(
      allInvoices
        .filter((inv) => inv.status !== 'PAID' && Number(inv.balanceDue) > 0)
        .map((inv) => inv.customerId)
    );

    const unpaidCustomersCount = unpaidCustomerIds.size;
    const paidCustomersCount = Math.max(0, customersCount - unpaidCustomersCount);

    return successResponse(res, 'Payment stats fetched', {
      totalCollected: Number(allTimeCollectedResult._sum?.amount || 0),
      todayCollected: Number(todayCollectionResult._sum?.amount || 0),
      totalMonthlyCollection: Number(monthlyCollectionResult._sum?.amount || 0),
      pendingPaymentAmount: Number(unpaidInvoicesResult._sum?.balanceDue || 0),
      pendingVerificationAmount: Number(pendingVerificationsAggregate._sum?.amount || 0),
      pendingVerificationsCount: Number(pendingVerificationsAggregate._count?.id || 0),
      paidCustomersCount,
      unpaidCustomersCount,
      totalApprovedCustomers: customersCount,
    });
  } catch (error) {
    next(error);
  }
};

// Owner Record Cash or UPI Payment (Direct Verification with idempotency and excess-credit ledger safety)
export const recordManualOwnerPayment = async (req, res, next) => {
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

    const numericAmount = Number(amount);
    if (!customerId || !amount || !isValidAmount(amount)) {
      return errorResponse(res, 'ग्राहक आणि योग्य रक्कम आवश्यक आहे.', 400);
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);
    if (!normalizedMethod) {
      return errorResponse(res, 'Unsupported payment method. Use CASH or UPI.', 400);
    }

    const rawIdempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey;
    const idempotencyKey = rawIdempotencyKey ? String(rawIdempotencyKey).trim() : null;
    if (idempotencyKey) {
      const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
      if (existing) {
        return successResponse(res, 'Payment already recorded (Idempotent response).', { payment: existing, isIdempotent: true }, 200);
      }
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    let invoice = null;
    if (invoiceId) {
      invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) {
        return errorResponse(res, 'Invoice not found.', 404);
      }
      if (invoice.customerId !== customerId) {
        return errorResponse(res, 'Selected invoice does not belong to this customer.', 403);
      }
    }

    const ownerUtrCheck = validateTransactionRef(transactionRef, { required: false });
    if (!ownerUtrCheck.valid) {
      return errorResponse(res, ownerUtrCheck.message, 400);
    }
    const cleanOwnerRef = ownerUtrCheck.normalized;
    if (cleanOwnerRef) {
      const dupOwnerRef = await prisma.payment.findFirst({
        where: {
          transactionRef: { equals: cleanOwnerRef, mode: 'insensitive' },
          status: { not: 'REJECTED' },
        },
      });
      if (dupOwnerRef) {
        return errorResponse(res, 'This transaction reference (UTR) has already been submitted.', 409);
      }
    }

    let parsedDate = new Date();
    if (paymentDate) {
      const dt = new Date(paymentDate);
      if (!Number.isNaN(dt.getTime())) parsedDate = dt;
    }

    let result;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        result = await prisma.$transaction(async (tx) => {
          const paymentNumber = await buildPaymentNumber(tx, attempt, {
            customerId,
            customerCode: customer.customerCode,
          });
          const payment = await tx.payment.create({
            data: {
              paymentNumber,
              customerId,
              invoiceId: invoice?.id || null,
              amount: numericAmount,
              paymentMethod: normalizedMethod,
              transactionRef: cleanOwnerRef,
              idempotencyKey: idempotencyKey || null,
              status: 'VERIFIED',
              verifiedById: req.user.id,
              verifiedAt: parsedDate,
              notes: remarks ? `नोंद: ${remarks}` : `थेट मालकाद्वारे नोंदवलेले ${normalizedMethod} पेमेंट`,
            },
          });

          await applyVerifiedPaymentToLedger(tx, {
            invoice,
            customerId,
            amount: numericAmount,
          });

          await recordTransactionalAudit(tx, {
            userId: req.user.id,
            action: 'OWNER_RECORD_PAYMENT',
            entity: 'Payment',
            entityId: payment.id,
            details: buildPaymentAuditDetails({
              actorUserId: req.user.id,
              actorRole: req.user.role,
              actionType: 'PAYMENT_RECORDED_VERIFIED',
              payment,
              previousStatus: null,
              newStatus: 'VERIFIED',
              reason: remarks || null,
            }),
            req,
          });

          return payment;
        }, { maxWait: 15000, timeout: 35000 });
        break;
      } catch (txErr) {
        if (isPaymentNumberCollision(txErr) && attempt < 4) {
          continue;
        }
        const targetStr = Array.isArray(txErr?.meta?.target)
          ? txErr.meta.target.join(',')
          : String(txErr?.meta?.target || txErr?.message || '');
        if (
          txErr?.code === 'P2002' &&
          (targetStr.includes('unique_active_payment_transaction_ref') ||
            targetStr.toLowerCase().includes('transactionref'))
        ) {
          return errorResponse(res, 'This transaction reference (UTR) has already been submitted.', 409, {
            code: 'DUPLICATE_TRANSACTION_REF',
          });
        }
        throw txErr;
      }
    }

    return successResponse(res, 'पेमेंट यशस्वीरीत्या नोंदवले व प्रमाणित केले गेले.', { payment: result }, 201);
  } catch (error) {
    next(error);
  }
};

// Owner Toggle Invoice Status (Mark PAID / UNPAID with financial integrity safeguard)
export const toggleInvoiceStatus = async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    const { status, remarks } = req.body;

    if (!['PAID', 'UNPAID', 'PENDING'].includes(status)) {
      return errorResponse(res, 'Status must be PAID or UNPAID', 400);
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { customer: true, payments: { where: { status: 'VERIFIED' } } },
    });

    if (!invoice) {
      return errorResponse(res, 'Invoice not found', 404);
    }

    if (status !== 'PAID' && invoice.payments?.length > 0) {
      return errorResponse(
        res,
        'Cannot mark invoice UNPAID because verified payment records already exist against this invoice.',
        409
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      if (status === 'PAID') {
        const remainingDue = Number(invoice.balanceDue);
        let createdSettlementPayment = null;
        if (remainingDue > 0) {
          const paymentNumber = await buildPaymentNumber(tx, 0, {
            customerId: invoice.customerId,
          });
          createdSettlementPayment = await tx.payment.create({
            data: {
              paymentNumber,
              invoiceId: invoice.id,
              customerId: invoice.customerId,
              amount: remainingDue,
              paymentMethod: 'CASH',
              status: 'VERIFIED',
              verifiedById: req.user.id,
              verifiedAt: new Date(),
              notes: remarks ? `मालकाने PAID केले: ${remarks}` : 'मालकाद्वारे थेट PAID केले गेले',
            },
          });

          await recordTransactionalAudit(tx, {
            userId: req.user.id,
            action: 'INVOICE_SETTLEMENT_PAYMENT',
            entity: 'Payment',
            entityId: createdSettlementPayment.id,
            details: buildPaymentAuditDetails({
              actorUserId: req.user.id,
              actorRole: req.user.role,
              actionType: 'PAYMENT_RECORDED_VERIFIED',
              payment: createdSettlementPayment,
              previousStatus: null,
              newStatus: 'VERIFIED',
              reason: remarks || null,
            }),
            req,
          });
        }

        const updatedInv = await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            paidAmount: invoice.totalAmount,
            balanceDue: 0.00,
            status: 'PAID',
            notes: remarks ? `${invoice.notes ? `${invoice.notes} | ` : ''}${remarks}` : invoice.notes,
          },
        });

        await recordTransactionalAudit(tx, {
          userId: req.user.id,
          action: 'INVOICE_MARKED_PAID',
          entity: 'Invoice',
          entityId: invoiceId,
          details: { previousStatus: invoice.status, newStatus: 'PAID', reason: remarks || null },
          req,
        });

        return updatedInv;
      }

      const updatedUnpaidInv = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: 0.00,
          balanceDue: invoice.totalAmount,
          status: 'PENDING',
          notes: remarks ? `${invoice.notes ? `${invoice.notes} | ` : ''}UNPAID: ${remarks}` : invoice.notes,
        },
      });

      await recordTransactionalAudit(tx, {
        userId: req.user.id,
        action: `INVOICE_MARKED_${status}`,
        entity: 'Invoice',
        entityId: invoiceId,
        details: { previousStatus: invoice.status, newStatus: 'PENDING', reason: remarks || null },
        req,
      });

      return updatedUnpaidInv;
    }, { maxWait: 15000, timeout: 35000 });

    return successResponse(res, `बिल यशस्वीरीत्या ${status} म्हणून चिन्हांकित केले गेले.`, { invoice: result });
  } catch (error) {
    next(error);
  }
};

// Download Verified Payment Receipt PDF (Customer ownership enforced)
export const downloadPaymentReceiptPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { customer: true, invoice: true },
    });

    if (!payment) {
      return errorResponse(res, 'Payment record not found', 404);
    }

    if (!['SUPER_ADMIN', 'ADMIN'].includes(req.user.role)) {
      if (req.user.role !== 'CUSTOMER' || payment.customerId !== req.user.customer?.id) {
        return errorResponse(res, 'Access denied', 403);
      }
    }

    if (payment.status !== 'VERIFIED') {
      return errorResponse(res, 'Receipt PDF is only available for verified payments.', 400);
    }

    const settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
    const pdfBuffer = await generatePaymentReceiptPDF(payment, payment.customer, payment.invoice, settings || {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=Receipt_${payment.paymentNumber}.pdf`);
    return res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

// Customer-wise Payment History for Owner
export const getCustomerPaymentHistory = async (req, res, next) => {
  try {
    const { customerId } = req.params;

    const [customer, payments, invoices, activeSub] = await Promise.all([
      prisma.customer.findUnique({
        where: { id: customerId },
        select: { id: true, name: true, phone: true, customerCode: true, status: true, advanceBalance: true },
      }),
      prisma.payment.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        include: {
          invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
        },
      }),
      prisma.invoice.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        include: { items: true },
      }),
      prisma.subscription.findFirst({
        where: { customerId, status: 'ACTIVE' },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!customer) {
      return errorResponse(res, 'Customer not found', 404);
    }

    const nowIST = new Date();
    const curMonth = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', month: 'numeric' }).format(nowIST));
    const curYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(nowIST));
    const balanceData = await calculateCustomerBalance(customerId, curMonth, curYear);

    const verifiedPaymentsList = payments.filter((p) => p.status === 'VERIFIED');
    const pendingPaymentsList = payments.filter((p) => p.status === 'PENDING');
    const totalPaidVerified =
      verifiedPaymentsList.reduce((acc, p) => acc + Math.round(Number(p.amount || 0) * 100), 0) / 100;
    const pendingPaymentAmount =
      pendingPaymentsList.reduce((acc, p) => acc + Math.round(Number(p.amount || 0) * 100), 0) / 100;
    const totalSubscriptionAmount = Number(
      activeSub?.amount || balanceData.breakdown?.planCharges || 0
    );
    const remainingBalance = Number(balanceData.pendingBalance || 0);
    const paymentProgressPercent =
      totalSubscriptionAmount > 0
        ? Math.min(100, Math.round((totalPaidVerified / totalSubscriptionAmount) * 100))
        : remainingBalance === 0 && totalPaidVerified > 0
        ? 100
        : 0;
    const latestVerified = verifiedPaymentsList[0] || null;
    const lastPaymentDate =
      latestVerified?.verifiedAt || latestVerified?.createdAt || payments[0]?.createdAt || null;

    return successResponse(res, 'Customer payment history fetched', {
      customer,
      payments,
      invoices,
      summary: {
        totalSubscriptionAmount,
        totalPaidVerified,
        remainingBalance,
        pendingPaymentAmount,
        pendingPaymentCount: pendingPaymentsList.length,
        lastPaymentDate,
        paymentProgressPercent,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Serve private payment screenshot (signed URL redirect or legacy local file)
export const getPaymentScreenshot = async (req, res, next) => {
  try {
    const { id } = req.params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      select: { id: true, customerId: true, screenshotUrl: true },
    });

    if (!payment || !payment.screenshotUrl) {
      return errorResponse(res, 'Payment screenshot not found.', 404);
    }

    const userRole = req.user?.role;
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(userRole);
    if (!isAdmin) {
      if (userRole !== 'CUSTOMER' || payment.customerId !== req.user?.customer?.id) {
        return errorResponse(res, 'Access denied. You can only view your own payment screenshots.', 403);
      }
    }

    const value = payment.screenshotUrl;
    const wantsJson = req.query?.format === 'json';

    if (value.startsWith('storage://')) {
      const withoutScheme = value.slice('storage://'.length);
      const slashIdx = withoutScheme.indexOf('/');
      if (slashIdx <= 0) {
        return errorResponse(res, 'Invalid storage reference.', 404);
      }
      const bucket = withoutScheme.slice(0, slashIdx);
      const storagePath = withoutScheme.slice(slashIdx + 1);
      const signedUrl = await storageService.getSignedUrl(bucket, storagePath, 300);
      if (!signedUrl) {
        return errorResponse(res, 'Payment screenshot not found in storage.', 404);
      }
      if (wantsJson) {
        return successResponse(res, 'Signed screenshot URL ready', {
          url: signedUrl,
          storageType: 'SUPABASE',
          expiresIn: 300,
        });
      }
      return res.redirect(302, signedUrl);
    }

    const localFilePath = path.join(uploadDir, path.basename(value));
    if (!fs.existsSync(localFilePath)) {
      return errorResponse(res, 'Payment screenshot file not found.', 404);
    }

    if (wantsJson) {
      return successResponse(res, 'Local protected screenshot ready', {
        url: `/api/payments/${payment.id}/screenshot`,
        storageType: 'LOCAL',
        requiresAuthHeader: true,
      });
    }

    return res.sendFile(localFilePath);
  } catch (error) {
    next(error);
  }
};

// Admin/Owner Read-Only Payment Audit History
export const getPaymentAuditLogs = async (req, res, next) => {
  try {
    const { id } = req.params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      select: { id: true, paymentNumber: true, status: true },
    });
    if (!payment) {
      return errorResponse(res, 'Payment record not found.', 404);
    }

    const auditLogs = await prisma.auditLog.findMany({
      where: { entity: 'Payment', entityId: id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        action: true,
        entity: true,
        entityId: true,
        details: true,
        createdAt: true,
      },
    });

    return successResponse(res, 'Payment audit logs fetched', { payment, auditLogs });
  } catch (error) {
    next(error);
  }
};

const sanitizePublicRegistrationPayment = (payment) => ({
  id: payment.id,
  paymentNumber: payment.paymentNumber,
  customerId: payment.customerId,
  invoiceId: payment.invoiceId || null,
  amount: Number(payment.amount),
  paymentMethod: payment.paymentMethod,
  transactionRef: payment.transactionRef || null,
  status: payment.status,
  verifiedById: null,
  verifiedAt: null,
  createdAt: payment.createdAt,
});

/**
 * Public registration payment submission endpoint (`POST /api/auth/register-payment`).
 * Strictly creates a `PENDING` payment linked to a `PENDING_APPROVAL` customer and never
 * accepts trusted verification fields (`status`, `verifiedById`, `verifiedAt`) from callers.
 */
export const submitPublicRegistrationPayment = async (req, res, next) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    const amount = req.body?.amount;
    const paymentMethod = req.body?.paymentMethod || 'UPI';
    const transactionRef = req.body?.transactionRef;

    if (!customerId) {
      return errorResponse(res, 'Customer ID is required.', 400, { code: 'CUSTOMER_ID_REQUIRED' });
    }

    const numericAmount = Number(amount);
    if (!amount || !isValidAmount(amount)) {
      return errorResponse(res, `A valid payment amount between 1 and ${MAX_PAYMENT_AMOUNT} is required.`, 400, {
        code: 'INVALID_AMOUNT',
      });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);
    if (!normalizedMethod) {
      return errorResponse(res, 'Unsupported payment method. Use CASH or UPI.', 400, {
        code: 'INVALID_PAYMENT_METHOD',
      });
    }

    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        subscriptions: {
          where: { status: 'PENDING' },
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        invoices: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404, { code: 'CUSTOMER_NOT_FOUND' });
    }

    if (customer.status !== 'PENDING_APPROVAL') {
      return errorResponse(res, 'Customer is not eligible for registration payment submission.', 400, {
        code: 'CUSTOMER_NOT_ELIGIBLE',
      });
    }

    const pendingSub = customer.subscriptions?.[0];
    if (!pendingSub) {
      return errorResponse(res, 'No pending registration subscription found for this customer.', 400, {
        code: 'NO_PENDING_SUBSCRIPTION',
      });
    }

    const requiredAmount = Number(pendingSub.amount || pendingSub.plan?.price || 0);
    if (requiredAmount <= 0 || numericAmount !== requiredAmount) {
      return errorResponse(
        res,
        `नोंदणी शुल्क रक्कम ₹${requiredAmount} असणे आवश्यक आहे. (Payment amount must match the configured registration fee of ₹${requiredAmount}.)`,
        400,
        { code: 'INVALID_REGISTRATION_AMOUNT' }
      );
    }

    const rawIdempotencyKey = req.headers['idempotency-key'] || req.body?.idempotencyKey;
    const idempotencyKey = rawIdempotencyKey ? String(rawIdempotencyKey).trim() : null;

    if (idempotencyKey) {
      const existingPayment = await prisma.payment.findUnique({ where: { idempotencyKey } });
      if (existingPayment) {
        if (existingPayment.customerId !== customer.id) {
          return errorResponse(res, 'Access denied. Payment belongs to another customer.', 403, {
            code: 'PAYMENT_CUSTOMER_MISMATCH',
          });
        }
        return successResponse(
          res,
          'Registration payment already submitted (Idempotent response).',
          { payment: sanitizePublicRegistrationPayment(existingPayment), isIdempotent: true },
          200
        );
      }
    }

    const utrCheck = validateTransactionRef(transactionRef, {
      required: !req.file && normalizedMethod === 'UPI',
    });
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
        return errorResponse(res, 'This transaction reference (UTR) has already been submitted.', 409, {
          code: 'DUPLICATE_TRANSACTION_REF',
        });
      }
    }

    let screenshotUrl = null;
    if (req.file) {
      screenshotUrl = await persistUpload(req.file, {
        bucket: storageService.buckets.PAYMENT_SCREENSHOTS,
        folder: customer.id,
        isPrivate: true,
      });
    }

    const targetInvoiceId = customer.invoices?.[0]?.id || null;
    let createdPayment;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        createdPayment = await prisma.$transaction(async (tx) => {
          const paymentNumber = await buildPaymentNumber(tx, attempt, {
            customerId: customer.id,
            customerCode: customer.customerCode,
          });
          return tx.payment.create({
            data: {
              paymentNumber,
              customerId: customer.id,
              invoiceId: targetInvoiceId,
              amount: numericAmount,
              paymentMethod: normalizedMethod,
              transactionRef: cleanRef,
              idempotencyKey,
              screenshotUrl,
              status: 'PENDING',
              verifiedById: null,
              verifiedAt: null,
              notes: 'Public registration payment submission (Pending Admin Verification)',
            },
          });
        });
        break;
      } catch (err) {
        if (isPaymentNumberCollision(err) && attempt < 4) {
          continue;
        }
        throw err;
      }
    }

    return successResponse(
      res,
      'Registration payment submitted and pending admin verification.',
      { payment: sanitizePublicRegistrationPayment(createdPayment) },
      201
    );
  } catch (error) {
    next(error);
  }
};
