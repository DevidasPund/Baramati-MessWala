import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { generateNextPaymentNumber } from '../utils/paymentIdGenerator.js';
import { generateNextInvoiceNumber } from '../utils/invoiceIdGenerator.js';
import { getTodayIST } from '../utils/timezone.js';
import {
  normalizeSubscriptionDateRangeIST,
  doDateRangesOverlapIST,
  addDaysToISTDateKey,
  toISTDateKey,
} from '../utils/subscriptionValidity.js';

export const CANONICAL_PLANS = [
  {
    code: 'M-LUNCH-ONLY',
    name: '1 Time Meal Plan',
    planType: 'MONTHLY',
    durationDays: 30,
    price: 1800,
    includedMeals: ['LUNCH'],
    description: '1 meal per day • ₹1,800 / month • 30 days',
    isActive: true,
  },
  {
    code: 'M-FULL-2MEAL',
    name: '2 Time Meal Plan',
    planType: 'MONTHLY',
    durationDays: 30,
    price: 3500,
    includedMeals: ['LUNCH', 'DINNER'],
    description: '2 meals per day • ₹3,500 / month • 30 days',
    isActive: true,
  },
];

const CANONICAL_CODES = CANONICAL_PLANS.map((p) => p.code);
let plansSyncedOnce = false;

/**
 * Ensures the two canonical monthly plans exist & are active and marks obsolete plans inactive
 * without deleting historical plans, subscriptions, invoices, or payment records.
 */
export const ensureCanonicalTwoPlans = async ({ forceUpdate = false } = {}) => {
  await prisma.subscriptionPlan.updateMany({
    where: { code: { notIn: CANONICAL_CODES }, isActive: true },
    data: { isActive: false },
  });

  for (const plan of CANONICAL_PLANS) {
    const existing = await prisma.subscriptionPlan.findUnique({ where: { code: plan.code } });
    if (!existing) {
      await prisma.subscriptionPlan.create({ data: plan });
    } else if (forceUpdate || !existing.isActive) {
      await prisma.subscriptionPlan.update({
        where: { code: plan.code },
        data: {
          name: plan.name,
          planType: plan.planType,
          durationDays: plan.durationDays,
          price: plan.price,
          includedMeals: plan.includedMeals,
          description: plan.description,
          isActive: true,
        },
      });
    }
  }
  plansSyncedOnce = true;
};

// --- PLAN CONTROLLERS ---
export const getPlans = async (req, res, next) => {
  try {
    if (!plansSyncedOnce) {
      await ensureCanonicalTwoPlans({ forceUpdate: false });
    }
    const includeInactive = req.query.includeInactive === 'true';
    const plans = await prisma.subscriptionPlan.findMany({
      where: includeInactive ? undefined : { isActive: true, code: { in: CANONICAL_CODES } },
      orderBy: { price: 'asc' },
    });
    return successResponse(res, 'Subscription plans fetched', { plans });
  } catch (error) {
    next(error);
  }
};

export const createPlan = async (req, res, next) => {
  try {
    const { code } = req.body;
    const normalizedCode = code ? String(code).trim().toUpperCase() : '';
    const canonicalMatch = CANONICAL_PLANS.find((p) => p.code === normalizedCode);

    if (!canonicalMatch) {
      return errorResponse(
        res,
        'फक्त २ अधिकृत योजना (1 Time Meal Plan व 2 Time Meal Plan) वापरल्या जातात. नवीन अतिरिक्त योजना तयार करता येणार नाही.',
        409
      );
    }

    const existingCode = await prisma.subscriptionPlan.findUnique({ where: { code: normalizedCode } });
    if (existingCode) {
      return errorResponse(res, 'A plan with this code already exists. Please edit the existing plan instead.', 409);
    }

    const { name, planType, durationDays, price, includedMeals, description } = req.body;
    if (!name || !price || !includedMeals || !includedMeals.length) {
      return errorResponse(res, 'Name, unique code, price, and included meals are required.', 400);
    }

    const plan = await prisma.subscriptionPlan.create({
      data: {
        name,
        code: normalizedCode,
        planType: planType || 'MONTHLY',
        durationDays: Number(durationDays) || 30,
        price: Number(price),
        includedMeals,
        description,
        isActive: true,
      },
    });

    await logAudit(req.user.id, 'CREATE_PLAN', 'SubscriptionPlan', plan.id, req.body, req);

    return successResponse(res, 'Subscription plan created', { plan }, 201);
  } catch (error) {
    next(error);
  }
};

export const updatePlan = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, price, includedMeals, description, isActive, durationDays } = req.body;

    const plan = await prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(price !== undefined && { price: Number(price) }),
        ...(includedMeals && { includedMeals }),
        ...(description !== undefined && { description }),
        ...(isActive !== undefined && { isActive }),
        ...(durationDays && { durationDays: Number(durationDays) }),
      },
    });

    await logAudit(req.user.id, 'UPDATE_PLAN', 'SubscriptionPlan', id, req.body, req);

    return successResponse(res, 'Subscription plan updated', { plan });
  } catch (error) {
    next(error);
  }
};

export const deletePlan = async (req, res, next) => {
  try {
    const { id } = req.params;
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!plan) {
      return errorResponse(res, 'Plan not found.', 404);
    }
    if (CANONICAL_CODES.includes(plan.code)) {
      return errorResponse(res, 'Cannot delete a core subscription plan (1 Time Meal Plan / 2 Time Meal Plan).', 400);
    }

    const activeSubCount = await prisma.subscription.count({
      where: { planId: id },
    });

    if (activeSubCount > 0) {
      return errorResponse(res, `Cannot delete plan: ${activeSubCount} subscriptions are associated with this plan. You can deactivate it instead.`, 400);
    }

    await prisma.subscriptionPlan.delete({ where: { id } });
    await logAudit(req.user.id, 'DELETE_PLAN', 'SubscriptionPlan', id, null, req);

    return successResponse(res, 'Plan deleted successfully');
  } catch (error) {
    next(error);
  }
};

// --- SUBSCRIPTION OPERATIONS ---

export const getSubscriptions = async (req, res, next) => {
  try {
    const { status, customerId, expiringSoon, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);

    const where = {};
    if (status && status !== 'ALL') where.status = status;
    if (customerId) where.customerId = customerId;

    if (expiringSoon === 'true') {
      const now = new Date();
      const in7Days = new Date();
      in7Days.setDate(in7Days.getDate() + 7);
      where.status = 'ACTIVE';
      where.endDate = { gte: now, lte: in7Days };
    }

    const [total, subscriptions] = await Promise.all([
      prisma.subscription.count({ where }),
      prisma.subscription.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, customerCode: true, phone: true } },
          plan: true,
        },
      }),
    ]);

    return successResponse(res, 'Subscriptions fetched', {
      subscriptions,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const assignSubscription = async (req, res, next) => {
  try {
    const { customerId, planId, startDate, discount = 0, initialPaymentMethod } = req.body;

    if (!customerId || !planId) {
      return errorResponse(res, 'Customer and Plan are required.', 400);
    }

    const [customer, plan] = await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId } }),
      prisma.subscriptionPlan.findUnique({ where: { id: planId } }),
    ]);

    if (!customer || !plan || !plan.isActive) {
      return errorResponse(res, 'Customer or active Plan not found', 404);
    }

    const todayIST = getTodayIST();
    const dateRange = normalizeSubscriptionDateRangeIST(startDate, plan.durationDays, todayIST);
    if (!dateRange.valid) {
      return errorResponse(res, dateRange.error, 400);
    }
    const start = dateRange.startDate;
    const end = dateRange.endDate;

    const netAmount = Math.max(0, Number(plan.price) - Number(discount));

    const result = await prisma.$transaction(async (tx) => {
      // Deactivate previous active subscription if any
      await tx.subscription.updateMany({
        where: { customerId, status: 'ACTIVE' },
        data: { status: 'EXPIRED' },
      });

      const subscription = await tx.subscription.create({
        data: {
          customerId,
          planId,
          startDate: start,
          endDate: end,
          amount: netAmount,
          discount: Number(discount),
          paidAmount: initialPaymentMethod ? netAmount : 0.00,
          status: 'ACTIVE',
        },
        include: { plan: true },
      });

      // Update customer status to ACTIVE
      await tx.customer.update({
        where: { id: customerId },
        data: { status: 'ACTIVE' },
      });

      // Create Invoice
      const invMonth = start.getMonth() + 1;
      const invYear = start.getFullYear();
      const subInvoiceNumber = await generateNextInvoiceNumber(tx, {
        customerId,
        customerCode: customer.customerCode,
        year: invYear,
      });
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: subInvoiceNumber,
          customerId,
          subscriptionId: subscription.id,
          billingMonth: invMonth,
          billingYear: invYear,
          periodStart: start,
          periodEnd: end,
          subscriptionAmount: Number(plan.price),
          discountAmount: Number(discount),
          totalAmount: netAmount,
          paidAmount: initialPaymentMethod ? netAmount : 0.00,
          balanceDue: initialPaymentMethod ? 0.00 : netAmount,
          status: initialPaymentMethod ? 'PAID' : 'PENDING',
          dueDate: new Date(start.getTime() + 5 * 24 * 3600 * 1000),
          items: {
            create: [
              {
                description: `${plan.name} (${start.toLocaleDateString()} to ${end.toLocaleDateString()})`,
                itemType: 'SUBSCRIPTION',
                quantity: 1,
                unitPrice: Number(plan.price),
                amount: Number(plan.price),
                date: start,
              },
            ],
          },
        },
      });

      if (initialPaymentMethod) {
        const subPaymentNumber = await generateNextPaymentNumber(tx, {
          customerId,
          customerCode: customer.customerCode,
          year: invYear,
        });
        await tx.payment.create({
          data: {
            paymentNumber: subPaymentNumber,
            invoiceId: invoice.id,
            customerId,
            amount: netAmount,
            paymentMethod: initialPaymentMethod,
            status: 'VERIFIED',
            verifiedById: req.user.id,
            verifiedAt: new Date(),
            notes: 'Payment received during subscription assignment',
          },
        });
      }

      return { subscription, invoice };
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(req.user.id, 'ASSIGN_SUBSCRIPTION', 'Subscription', result.subscription.id, req.body, req);

    whatsappService.sendNotification({
      customerId: customer.id,
      phone: customer.phone,
      templateType: 'SUBSCRIPTION_ACTIVATION',
      data: {
        customerName: customer.name,
        planName: plan.name,
        startDate: start.toLocaleDateString(),
        endDate: end.toLocaleDateString(),
        amount: netAmount,
        includedMeals: plan.includedMeals,
      },
    }).catch(err => console.error('Notification error:', err));

    return successResponse(res, 'Subscription activated successfully', result, 201);
  } catch (error) {
    next(error);
  }
};

export const pauseSubscription = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const sub = await prisma.subscription.findUnique({
      where: { id },
      include: { customer: true },
    });

    if (!sub || sub.status !== 'ACTIVE') {
      return errorResponse(res, 'Active subscription not found to pause.', 400);
    }

    const updated = await prisma.$transaction([
      prisma.subscription.update({
        where: { id },
        data: {
          status: 'PAUSED',
          pausedAt: new Date(),
          notes: notes || 'Subscription paused',
        },
      }),
      prisma.customer.update({
        where: { id: sub.customerId },
        data: { status: 'PAUSED' },
      }),
    ]);

    await logAudit(req.user.id, 'PAUSE_SUBSCRIPTION', 'Subscription', id, { notes }, req);

    return successResponse(res, 'Subscription paused successfully', { subscription: updated[0] });
  } catch (error) {
    next(error);
  }
};

export const resumeSubscription = async (req, res, next) => {
  try {
    const { id } = req.params;

    const sub = await prisma.subscription.findUnique({
      where: { id },
      include: { customer: true },
    });

    if (!sub || sub.status !== 'PAUSED') {
      return errorResponse(res, 'Subscription is not currently paused.', 400);
    }

    // Extend endDate by days it remained paused
    let daysToAdd = 0;
    if (sub.pausedAt) {
      const pausedDiff = Date.now() - new Date(sub.pausedAt).getTime();
      daysToAdd = Math.max(0, Math.floor(pausedDiff / (1000 * 60 * 60 * 24)));
    }

    const newEndDate = new Date(sub.endDate);
    newEndDate.setDate(newEndDate.getDate() + daysToAdd);

    const updated = await prisma.$transaction([
      prisma.subscription.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          endDate: newEndDate,
          resumeAt: new Date(),
        },
      }),
      prisma.customer.update({
        where: { id: sub.customerId },
        data: { status: 'ACTIVE' },
      }),
    ]);

    await logAudit(req.user.id, 'RESUME_SUBSCRIPTION', 'Subscription', id, { daysExtended: daysToAdd }, req);

    return successResponse(res, `Subscription resumed. Extended by ${daysToAdd} day(s).`, { subscription: updated[0] });
  } catch (error) {
    next(error);
  }
};

export const renewSubscription = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { planId, paymentMethod } = req.body;

    const oldSub = await prisma.subscription.findUnique({
      where: { id },
      include: { customer: true, plan: true },
    });

    if (!oldSub) {
      return errorResponse(res, 'Subscription not found', 404);
    }

    let selectedPlan = planId
      ? await prisma.subscriptionPlan.findUnique({ where: { id: planId } })
      : oldSub.plan;

    if (!selectedPlan) {
      return errorResponse(res, 'Target plan not found', 404);
    }

    if (planId && !selectedPlan.isActive) {
      return errorResponse(res, 'Selected plan is inactive. Please choose an active monthly plan.', 400);
    }

    // If renewing without planId from a retired legacy plan, upgrade cleanly to the matching canonical plan
    if (!planId && (!selectedPlan.isActive || !CANONICAL_CODES.includes(selectedPlan.code))) {
      const targetCode = Array.isArray(selectedPlan.includedMeals) && selectedPlan.includedMeals.length === 1
        ? 'M-LUNCH-ONLY'
        : 'M-FULL-2MEAL';
      const canonical = await prisma.subscriptionPlan.findUnique({ where: { code: targetCode } });
      if (canonical && canonical.isActive) {
        selectedPlan = canonical;
      }
    }

    const todayIST = getTodayIST();
    const oldEndKey = toISTDateKey(oldSub.endDate);
    const isOldStillValid = Boolean(oldSub.status === 'ACTIVE' && oldEndKey && oldEndKey >= todayIST);
    const requestedStartKey = isOldStillValid ? addDaysToISTDateKey(oldEndKey, 1) : todayIST;

    const dateRange = normalizeSubscriptionDateRangeIST(
      requestedStartKey,
      selectedPlan.durationDays,
      todayIST
    );
    if (!dateRange.valid) {
      return errorResponse(res, dateRange.error, 400);
    }
    const newStart = dateRange.startDate;
    const newEnd = dateRange.endDate;

    const result = await prisma.$transaction(async (tx) => {
      const existingActiveSubs = await tx.subscription.findMany({
        where: { customerId: oldSub.customerId, status: 'ACTIVE' },
      });
      const overlappingSub = existingActiveSubs.find((sub) =>
        doDateRangesOverlapIST(sub.startDate, sub.endDate, newStart, newEnd)
      );
      if (overlappingSub) {
        const err = new Error('An active or upcoming subscription already covers this renewal period.');
        err.statusCode = 409;
        throw err;
      }

      // Only mark old sub expired if its end date has already passed in IST;
      // otherwise keep it ACTIVE so QR attendance continues working until oldSub.endDate.
      if (!isOldStillValid && oldSub.status === 'ACTIVE') {
        await tx.subscription.update({
          where: { id: oldSub.id },
          data: { status: 'EXPIRED' },
        });
      }

      const newSub = await tx.subscription.create({
        data: {
          customerId: oldSub.customerId,
          planId: selectedPlan.id,
          startDate: newStart,
          endDate: newEnd,
          amount: selectedPlan.price,
          status: 'ACTIVE',
        },
        include: { plan: true },
      });

      await tx.customer.update({
        where: { id: oldSub.customerId },
        data: { status: 'ACTIVE' },
      });

      // Determine an available billingMonth/billingYear slot so same-month renewal never collides with unique_customer_month_year_invoice
      let invMonth = newStart.getMonth() + 1;
      let invYear = newStart.getFullYear();
      for (let attempt = 0; attempt < 24; attempt++) {
        const dup = await tx.invoice.findUnique({
          where: {
            unique_customer_month_year_invoice: {
              customerId: oldSub.customerId,
              billingMonth: invMonth,
              billingYear: invYear,
            },
          },
          select: { id: true },
        });
        if (!dup) break;
        if (invMonth === 12) {
          invMonth = 1;
          invYear += 1;
        } else {
          invMonth += 1;
        }
      }

      const renewInvoiceNumber = await generateNextInvoiceNumber(tx, {
        customerId: oldSub.customerId,
        customerCode: oldSub.customer.customerCode,
        year: invYear,
      });
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: renewInvoiceNumber,
          customerId: oldSub.customerId,
          subscriptionId: newSub.id,
          billingMonth: invMonth,
          billingYear: invYear,
          periodStart: newStart,
          periodEnd: newEnd,
          subscriptionAmount: selectedPlan.price,
          totalAmount: selectedPlan.price,
          paidAmount: paymentMethod ? selectedPlan.price : 0.00,
          balanceDue: paymentMethod ? 0.00 : selectedPlan.price,
          status: paymentMethod ? 'PAID' : 'PENDING',
          dueDate: new Date(newStart.getTime() + 5 * 24 * 3600 * 1000),
          items: {
            create: [
              {
                description: `Renewal: ${selectedPlan.name} (${newStart.toLocaleDateString()} to ${newEnd.toLocaleDateString()})`,
                itemType: 'SUBSCRIPTION',
                quantity: 1,
                unitPrice: selectedPlan.price,
                amount: selectedPlan.price,
                date: newStart,
              },
            ],
          },
        },
      });

      if (paymentMethod) {
        const renewPaymentNumber = await generateNextPaymentNumber(tx, {
          customerId: oldSub.customerId,
          customerCode: oldSub.customer.customerCode,
          year: invYear,
        });
        await tx.payment.create({
          data: {
            paymentNumber: renewPaymentNumber,
            invoiceId: invoice.id,
            customerId: oldSub.customerId,
            amount: selectedPlan.price,
            paymentMethod,
            status: 'VERIFIED',
            verifiedById: req.user.id,
            verifiedAt: new Date(),
            notes: 'Renewal payment verified',
          },
        });
      }

      return { subscription: newSub, invoice };
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(req.user.id, 'RENEW_SUBSCRIPTION', 'Subscription', result.subscription.id, req.body, req);

    return successResponse(res, 'Subscription renewed successfully', result);
  } catch (error) {
    next(error);
  }
};
