import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { sanitizeTenDigitPhone } from '../utils/phoneSanitizer.js';
import { getTodayIST, getCurrentHourIST, getStartOfDayIST, getEndOfDayIST, getCurrentHoursMinutesIST } from '../utils/timezone.js';
import { getBusinessConfig, checkMealCutoffPassed } from '../utils/businessConfig.js';
import {
  calculateCustomerBalance,
  classifyCustomerBillingMode,
  calculatePayPerMealBalance,
} from '../services/billingCalculator.js';
import { getNextCustomerCode, executeCustomerCreationWithRetry } from '../utils/customerCodeGenerator.js';
import { issueSignedCustomerQrToken } from '../utils/qrToken.js';
import { ensureBcryptHash } from '../utils/passwordPolicy.js';
import { buildMonthCalendarDays } from '../utils/attendanceCalendar.js';
import { generateNextPaymentNumber } from '../utils/paymentIdGenerator.js';
import { generateNextInvoiceNumber } from '../utils/invoiceIdGenerator.js';
import {
  normalizeSubscriptionDateRangeIST,
  selectCurrentValidSubscription,
  selectUpcomingSubscription,
  classifySubscriptionState,
} from '../utils/subscriptionValidity.js';
import {
  submitMealSkipRequest,
  getCustomerMealSkipOverview,
  isRebateEligibleMealSkip,
  MealSkipError,
} from '../services/mealSkipService.js';
import {
  queryAdminCustomers,
  CustomerQueryValidationError,
} from '../services/customerSearchService.js';
import { logTimingEvent } from '../utils/timing.js';

export const getCustomers = async (req, res, next) => {
  try {
    const result = await queryAdminCustomers(req.query, prisma);
    return successResponse(res, 'Customers fetched', result);
  } catch (error) {
    if (error instanceof CustomerQueryValidationError) {
      return errorResponse(res, error.message, error.statusCode, { code: error.code });
    }
    next(error);
  }
};

export const getCustomerById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const todayStr = getTodayIST();
    const [curY, curM] = todayStr.split('-');
    const lastDay = new Date(Number(curY), Number(curM), 0).getDate();
    const startOfMonthStr = `${curY}-${curM}-01`;
    const endOfMonthStr = `${curY}-${curM}-${String(lastDay).padStart(2, '0')}`;

    const [customer, monthMealGroups, paymentStatusGroups] = await Promise.all([
      prisma.customer.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, email: true, role: true, isActive: true, lastLogin: true } },
          subscriptions: {
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
          },
          attendance: {
            take: 50,
            orderBy: { scanTime: 'desc' },
          },
          invoices: {
            orderBy: { createdAt: 'desc' },
            include: { items: true, payments: true },
          },
          payments: {
            orderBy: { createdAt: 'desc' },
            include: { invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } } },
          },
          extraMeals: {
            orderBy: { createdAt: 'desc' },
          },
          mealRequests: {
            take: 30,
            orderBy: { createdAt: 'desc' },
          },
          notifications: {
            take: 25,
            orderBy: { createdAt: 'desc' },
          },
          complaints: {
            orderBy: { createdAt: 'desc' },
          },
          feedback: {
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.attendance.groupBy({
        by: ['mealType'],
        where: {
          customerId: id,
          date: { gte: startOfMonthStr, lte: endOfMonthStr },
        },
        _count: { id: true },
      }),
      prisma.payment.groupBy({
        by: ['status'],
        where: {
          customerId: id,
          status: { in: ['VERIFIED', 'PENDING'] },
        },
        _sum: { amount: true },
      }),
    ]);

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    let lunchCount = 0;
    let dinnerCount = 0;
    let breakfastCount = 0;
    for (const g of monthMealGroups) {
      const cnt = Number(g._count?.id || 0);
      if (g.mealType === 'LUNCH') lunchCount = cnt;
      if (g.mealType === 'DINNER') dinnerCount = cnt;
      if (g.mealType === 'BREAKFAST') breakfastCount = cnt;
    }
    const consumedThisMonth = lunchCount + dinnerCount + breakfastCount;

    const activeSub =
      customer.subscriptions?.find((s) => s.status === 'ACTIVE') ||
      customer.subscriptions?.[0] ||
      null;
    const plan = activeSub?.plan || null;
    const hasDefinedLimit = Boolean(
      plan &&
        plan.planType !== 'UNLIMITED' &&
        Number(plan.durationDays || 0) > 0 &&
        Array.isArray(plan.includedMeals) &&
        plan.includedMeals.length > 0
    );
    const monthlyAllowance = hasDefinedLimit
      ? Number(plan.durationDays) * plan.includedMeals.length
      : null;
    const remainingTiffins =
      monthlyAllowance !== null ? Math.max(0, monthlyAllowance - consumedThisMonth) : null;
    const attendancePercentage =
      monthlyAllowance !== null && monthlyAllowance > 0
        ? Math.min(100, Math.round((consumedThisMonth / monthlyAllowance) * 100))
        : null;

    let totalVerifiedPayments = 0;
    let pendingVerificationAmount = 0;
    for (const p of paymentStatusGroups) {
      if (p.status === 'VERIFIED') totalVerifiedPayments = Number(p._sum?.amount || 0);
      if (p.status === 'PENDING') pendingVerificationAmount = Number(p._sum?.amount || 0);
    }
    const remainingAmountDue = (customer.invoices || []).reduce(
      (sum, inv) => sum + (inv.status !== 'PAID' ? Number(inv.balanceDue || 0) : 0),
      0
    );
    const totalSubscriptionAmount = (customer.subscriptions || []).reduce(
      (sum, s) => sum + Number(s.amount || 0),
      0
    );

    return successResponse(res, 'Customer details fetched', {
      customer: {
        ...customer,
        monthlyTiffinSummary: {
          monthStart: startOfMonthStr,
          monthEnd: endOfMonthStr,
          monthlyAllowance,
          consumedThisMonth,
          remainingTiffins,
          lunchCount,
          dinnerCount,
          breakfastCount,
          attendancePercentage,
        },
        paymentSummary: {
          totalSubscriptionAmount,
          totalVerifiedPayments,
          remainingAmountDue,
          pendingVerificationAmount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const createCustomer = async (req, res, next) => {
  try {
    const {
      name,
      phone,
      email,
      address,
      emergencyContact,
      status = 'ACTIVE',
      planId,
      subscriptionStartDate,
      initialPaymentMethod,
      initialPaymentAmount,
      advanceDeposit,
      notes,
      initialPin,
      deliveryRoute,
    } = req.body;

    if (!name || !phone) {
      return errorResponse(res, 'Customer name and phone number are required.', 400);
    }

    const tenDigit = sanitizeTenDigitPhone(phone) || phone.trim().replace(/\D/g, '').slice(-10);
    if (!tenDigit || tenDigit.length !== 10) {
      return errorResponse(res, 'कृपया वैध १०-अंकी भारतीय मोबाईल नंबर प्रविष्ट करा.', 400);
    }
    const cleanPhone = tenDigit;
    const cleanEmail = (email || `${cleanPhone}@baramatimesswala.com`).toLowerCase().trim();

    // Prevent duplicate phone
    const existingPhone = await prisma.customer.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: { contains: cleanPhone } },
        ],
      },
    });
    if (existingPhone) {
      return errorResponse(res, 'A customer with this phone number already exists.', 409);
    }

    const existingEmail = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingEmail) {
      return errorResponse(res, 'An account with this email already exists.', 409);
    }

    // 4-digit PIN setup: Owner specified or defaults to last 4 digits of phone
    const pinString =
      initialPin && /^\d{4}$/.test(String(initialPin).trim())
        ? String(initialPin).trim()
        : cleanPhone.slice(-4);

    const passwordHash = await ensureBcryptHash(pinString, 10);
    const depositNum = Math.max(0, Number(advanceDeposit || 0) || 0);

    const result = await executeCustomerCreationWithRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        const customerCode = await getNextCustomerCode(tx);
        const qrToken = 'bmw_qr_' + crypto.randomBytes(16).toString('hex');

        const user = await tx.user.create({
          data: {
            email: cleanEmail,
            passwordHash,
            role: 'CUSTOMER',
            isActive: status !== 'INACTIVE',
            mustChangePassword: true,
          },
        });

        const customer = await tx.customer.create({
          data: {
            userId: user.id,
            customerCode,
            name: name.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            address: address?.trim() || null,
            emergencyContact: emergencyContact?.trim() || null,
            status,
            qrToken,
            notes: notes?.trim() || null,
            deliveryRoute: deliveryRoute?.trim() || null,
            advanceBalance: depositNum,
            mustChangePassword: true,
          },
        });

        let subscription = null;
        let invoice = null;
        const uniqueSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();

        if (planId) {
          const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
          if (plan) {
            const dateRange = normalizeSubscriptionDateRangeIST(
              subscriptionStartDate,
              plan.durationDays,
              getTodayIST()
            );
            if (!dateRange.valid) {
              const err = new Error(dateRange.error);
              err.statusCode = 400;
              throw err;
            }
            const safeStart = dateRange.startDate;
            const endDate = dateRange.endDate;

            const planPrice = Number(plan.price);
            const hasPaid = Boolean(initialPaymentMethod && ['CASH', 'UPI'].includes(initialPaymentMethod));
            const rawCollected =
              hasPaid && initialPaymentAmount !== undefined && initialPaymentAmount !== ''
                ? Math.max(0, Number(initialPaymentAmount) || 0)
                : hasPaid
                ? planPrice
                : 0;

            const appliedToInvoice = Math.min(rawCollected, planPrice);
            const excessCollected = Math.max(0, rawCollected - appliedToInvoice);
            const balanceDue = Math.max(0, planPrice - appliedToInvoice);
            const invStatus = balanceDue <= 0 ? 'PAID' : appliedToInvoice > 0 ? 'PARTIALLY_PAID' : 'PENDING';

            if (excessCollected > 0) {
              await tx.customer.update({
                where: { id: customer.id },
                data: { advanceBalance: { increment: excessCollected } },
              });
            }

            subscription = await tx.subscription.create({
              data: {
                customerId: customer.id,
                planId: plan.id,
                startDate: safeStart,
                endDate,
                amount: planPrice,
                paidAmount: appliedToInvoice,
                status: 'ACTIVE',
              },
            });

            const invMonth = Number(dateRange.startKey.slice(5, 7));
            const invYear = Number(dateRange.startKey.slice(0, 4));
            const joiningInvoiceNumber = await generateNextInvoiceNumber(tx, {
              customerId: customer.id,
              customerCode: customer.customerCode,
              year: invYear,
            });
            invoice = await tx.invoice.create({
              data: {
                invoiceNumber: joiningInvoiceNumber,
                customerId: customer.id,
                subscriptionId: subscription.id,
                billingMonth: invMonth,
                billingYear: invYear,
                periodStart: safeStart,
                periodEnd: endDate,
                subscriptionAmount: planPrice,
                totalAmount: planPrice,
                paidAmount: appliedToInvoice,
                balanceDue,
                status: invStatus,
                dueDate: new Date(safeStart.getTime() + 5 * 24 * 3600 * 1000),
                items: {
                  create: [
                    {
                      description: `${plan.name} (${safeStart.toLocaleDateString()} - ${endDate.toLocaleDateString()})`,
                      itemType: 'SUBSCRIPTION',
                      quantity: 1,
                      unitPrice: planPrice,
                      amount: planPrice,
                      date: safeStart,
                    },
                  ],
                },
              },
            });

            if (hasPaid && rawCollected > 0) {
              const joiningPaymentNumber = await generateNextPaymentNumber(tx, {
                customerCode: customer.customerCode,
                year: invYear,
              });
              await tx.payment.create({
                data: {
                  paymentNumber: joiningPaymentNumber,
                  invoiceId: invoice.id,
                  customerId: customer.id,
                  amount: rawCollected,
                  paymentMethod: initialPaymentMethod,
                  status: 'VERIFIED',
                  verifiedById: req.user.id,
                  verifiedAt: new Date(),
                  notes: 'Initial joining payment recorded by admin',
                },
              });
            }
          }
        }

        if (depositNum > 0) {
          const yr = new Date().getFullYear();
          const hasPlanPayment = Boolean(
            subscription &&
              initialPaymentMethod &&
              ['CASH', 'UPI'].includes(initialPaymentMethod) &&
              (initialPaymentAmount === undefined ||
                initialPaymentAmount === '' ||
                Number(initialPaymentAmount) > 0)
          );
          const depositPaymentNumber = await generateNextPaymentNumber(tx, {
            customerCode: customer.customerCode,
            year: yr,
            retryOffset: hasPlanPayment ? 1 : 0,
          });
          await tx.payment.create({
            data: {
              paymentNumber: depositPaymentNumber,
              customerId: customer.id,
              amount: depositNum,
              paymentMethod: initialPaymentMethod && ['CASH', 'UPI'].includes(initialPaymentMethod) ? initialPaymentMethod : 'CASH',
              status: 'VERIFIED',
              verifiedById: req.user.id,
              verifiedAt: new Date(),
              notes: 'Initial refundable/advance security deposit',
            },
          });
        }

        return { user, customer, subscription, invoice, tempPassword: pinString, customerCode: customer.customerCode };
      }, { maxWait: 15000, timeout: 35000 });
    });

    await logAudit(req.user.id, 'CREATE_CUSTOMER', 'Customer', result.customer.id, { customerCode: result.customer.customerCode }, req);

    whatsappService.sendNotification({
      customerId: result.customer.id,
      phone: result.customer.phone,
      templateType: 'WELCOME',
      data: {
        customerName: result.customer.name,
        customerCode: result.customer.customerCode,
      },
    }).catch((err) => console.error('Notification error:', err));

    return successResponse(res, 'Customer created successfully', result, 201);
  } catch (error) {
    next(error);
  }
};

export const updateCustomer = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, phone, email, address, emergencyContact, status, notes, deliveryRoute } = req.body;

    const existing = await prisma.customer.findUnique({ where: { id }, include: { user: true } });
    if (!existing) {
      return errorResponse(res, 'Customer not found', 404);
    }

    let normalizedPhone = existing.phone;
    if (phone && phone !== existing.phone) {
      const tenDigit = sanitizeTenDigitPhone(phone) || phone.trim().replace(/\D/g, '').slice(-10);
      if (!tenDigit || tenDigit.length !== 10) {
        return errorResponse(res, 'कृपया वैध १०-अंकी मोबाईल नंबर प्रविष्ट करा.', 400);
      }
      normalizedPhone = tenDigit;
      const duplicate = await prisma.customer.findUnique({ where: { phone: normalizedPhone } });
      if (duplicate && duplicate.id !== id) {
        return errorResponse(res, 'Another customer with this phone number already exists.', 409);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const cust = await tx.customer.update({
        where: { id },
        data: {
          ...(name && { name: name.trim() }),
          ...(phone && { phone: normalizedPhone }),
          ...(email !== undefined && { email: email ? email.trim().toLowerCase() : null }),
          ...(address !== undefined && { address: address?.trim() || null }),
          ...(emergencyContact !== undefined && { emergencyContact: emergencyContact?.trim() || null }),
          ...(deliveryRoute !== undefined && { deliveryRoute: deliveryRoute?.trim() || null }),
          ...(status && { status }),
          ...(notes !== undefined && { notes }),
        },
      });

      if (status && existing.userId) {
        const shouldBeActive = ['ACTIVE', 'APPROVED', 'PAUSED'].includes(status);
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive: shouldBeActive },
        });
      }
      return cust;
    });

    await logAudit(req.user.id, 'UPDATE_CUSTOMER', 'Customer', id, req.body, req);

    return successResponse(res, 'Customer updated successfully', { customer: updated });
  } catch (error) {
    next(error);
  }
};

export const deleteCustomer = async (req, res, next) => {
  try {
    const { id } = req.params;

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found', 404);
    }

    // Soft-deactivate so invoices, payments, attendance, and audit history remain 100% intact
    const updatedCustomer = await prisma.$transaction(async (tx) => {
      await tx.subscription.updateMany({
        where: { customerId: id, status: 'ACTIVE' },
        data: { status: 'PAUSED', pausedAt: new Date(), notes: 'Deactivated by admin' },
      });

      if (customer.userId) {
        await tx.user.update({
          where: { id: customer.userId },
          data: { isActive: false },
        });
      }

      return await tx.customer.update({
        where: { id },
        data: { status: 'INACTIVE' },
      });
    });

    await logAudit(req.user.id, 'DEACTIVATE_CUSTOMER', 'Customer', id, {
      customerCode: customer.customerCode,
      preservedHistory: true,
    }, req);

    return successResponse(res, 'Customer deactivated safely with financial and attendance history preserved.', {
      customer: updatedCustomer,
    });
  } catch (error) {
    next(error);
  }
};

export const regenerateQrToken = async (req, res, next) => {
  try {
    const { id } = req.params;
    const newQrToken = 'bmw_qr_' + crypto.randomBytes(16).toString('hex');

    const customer = await prisma.customer.update({
      where: { id },
      data: { qrToken: newQrToken },
    });

    await logAudit(req.user.id, 'REGENERATE_QR', 'Customer', id, null, req);

    return successResponse(res, 'QR Token regenerated successfully', { qrToken: customer.qrToken });
  } catch (error) {
    next(error);
  }
};

export const getMyQrPass = async (req, res, next) => {
  try {
    const requestedId = ['SUPER_ADMIN', 'ADMIN'].includes(req.user.role) && req.query.customerId
      ? String(req.query.customerId)
      : req.user.customer?.id;

    if (!requestedId) {
      return errorResponse(res, 'Customer profile not found for this account.', 403);
    }

    const customer = await prisma.customer.findUnique({
      where: { id: requestedId },
      select: {
        id: true,
        name: true,
        customerCode: true,
        status: true,
        qrToken: true,
        subscriptions: {
          include: { plan: { select: { id: true, name: true, code: true, includedMeals: true } } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    const signedPass = issueSignedCustomerQrToken(customer, 120);
    const todayStr = getTodayIST();
    const activeSubscription = selectCurrentValidSubscription(customer.subscriptions || [], todayStr);
    const upcomingSubscription = selectUpcomingSubscription(customer.subscriptions || [], todayStr);
    const latestSubscription = customer.subscriptions?.[0] || null;
    const latestSubscriptionStatus = upcomingSubscription && !activeSubscription
      ? 'UPCOMING'
      : classifySubscriptionState(latestSubscription, todayStr);

    return successResponse(res, 'Customer QR pass generated', {
      signedQrToken: signedPass.token,
      staticQrToken: customer.qrToken,
      issuedAt: signedPass.issuedAt,
      expiresAt: signedPass.expiresAt,
      ttlSeconds: signedPass.ttlSeconds,
      customer: {
        id: customer.id,
        name: customer.name,
        customerCode: customer.customerCode,
        status: customer.status,
      },
      activeSubscription: activeSubscription
        ? {
            id: activeSubscription.id,
            status: activeSubscription.status,
            startDate: activeSubscription.startDate,
            endDate: activeSubscription.endDate,
            planName: activeSubscription.plan?.name,
            includedMeals: activeSubscription.plan?.includedMeals || [],
          }
        : null,
      upcomingSubscription: upcomingSubscription
        ? {
            id: upcomingSubscription.id,
            status: 'UPCOMING',
            startDate: upcomingSubscription.startDate,
            endDate: upcomingSubscription.endDate,
            planName: upcomingSubscription.plan?.name,
            includedMeals: upcomingSubscription.plan?.includedMeals || [],
          }
        : null,
      latestSubscriptionStatus,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyDashboardStats = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found for this account.', 403);
    }

    const { month, year } = req.query;
    const now = new Date();
    const targetYear = parseInt(year) || now.getFullYear();
    const targetMonth = parseInt(month) || (now.getMonth() + 1);

    const startOfMonth = new Date(Date.UTC(targetYear, targetMonth - 1, 1));
    const endOfMonth = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));
    const startOfMonthStr = startOfMonth.toISOString().split('T')[0];
    const endOfMonthStr = endOfMonth.toISOString().split('T')[0];

    const todayStr = new Date().toISOString().split('T')[0];

    const [customer, totalMealsCount, monthlyAttendance, allInvoices, payments, extraMeals, todayMenu, todayDabbas, recentDabbas] = await Promise.all([
      prisma.customer.findUnique({
        where: { id: customerId },
        include: {
          subscriptions: {
            where: { status: 'ACTIVE' },
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.attendance.count({
        where: { customerId },
      }),
      prisma.attendance.findMany({
        where: {
          customerId,
          date: { gte: startOfMonthStr, lte: endOfMonthStr },
        },
        orderBy: { date: 'asc' },
      }),
      prisma.invoice.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        include: { items: true },
      }),
      prisma.payment.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        include: {
          invoice: {
            select: {
              invoiceNumber: true,
              balanceDue: true,
              totalAmount: true,
            },
          },
        },
      }),
      prisma.extraMeal.findMany({
        where: {
          customerId,
          date: { gte: startOfMonthStr, lte: endOfMonthStr },
        },
      }),
      prisma.foodMenu.findMany({
        where: { date: todayStr },
      }),
      prisma.dailyDabba.findMany({
        where: { customerId, date: todayStr },
      }),
      prisma.dailyDabba.findMany({
        where: { customerId },
        orderBy: { date: 'desc' },
        take: 15,
      }),
    ]);

    const totalBalanceDue = allInvoices.reduce((acc, inv) => acc + (inv.status !== 'PAID' ? Number(inv.balanceDue || 0) : 0), 0);
    const currentSub = customer?.subscriptions?.[0];
    const basePlanPrice = currentSub?.plan ? Number(currentSub.plan.price) : 0;
    const extraMealsCost = extraMeals.reduce((acc, em) => acc + Number(em.totalAmount || 0), 0);
    const monthlyTotalExpense = basePlanPrice + extraMealsCost;

    const totalAdvancePaid = payments
      .filter((p) => p.status === 'VERIFIED')
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);

    const enrichedPayments = payments.map((p) => ({
      ...p,
      remainingBalance: p.invoice?.balanceDue !== undefined ? Number(p.invoice.balanceDue) : totalBalanceDue,
    }));

    const daysInMonth = new Date(targetYear, targetMonth, 0).getDate();
    const dailyRecords = [];
    const mealPricePerMeal = currentSub?.plan?.price ? Math.round(Number(currentSub.plan.price) / (daysInMonth * (currentSub.plan.mealsPerDay || 2))) : 60;

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayAttendances = monthlyAttendance.filter((a) => a.date === dayStr);
      const hasBreakfast = dayAttendances.some((a) => a.mealType === 'BREAKFAST');
      const hasLunch = dayAttendances.some((a) => a.mealType === 'LUNCH');
      const hasDinner = dayAttendances.some((a) => a.mealType === 'DINNER');
      const sakal = hasBreakfast || hasLunch;
      const sandhyakal = hasDinner;
      const attendedCount = (sakal ? 1 : 0) + (sandhyakal ? 1 : 0);
      const dayAmount = attendedCount * mealPricePerMeal;

      if (new Date(dayStr) <= new Date() || dayAttendances.length > 0) {
        dailyRecords.push({
          date: dayStr,
          breakfast: hasBreakfast,
          lunch: hasLunch,
          dinner: hasDinner,
          sakal,
          sandhyakal,
          rate: mealPricePerMeal,
          amount: dayAmount,
          attendedCount,
        });
      }
    }

    return successResponse(res, 'Customer dashboard stats fetched', {
      customer,
      kpis: {
        totalMealsAttended: totalMealsCount,
        currentMonthMealsAttended: monthlyAttendance.length,
        outstandingBalance: totalBalanceDue,
        monthlyTotalExpense,
        totalAdvancePaid,
      },
      dailyRecords,
      payments: enrichedPayments,
      invoices: allInvoices,
      activeSubscription: currentSub || null,
      todayMenu,
      todayDabbas,
      recentDabbas,
    });
  } catch (error) {
    next(error);
  }
};

// Owner Customer Verification Action: Approve, Reject, Suspend, Reactivate
export const verifyCustomerStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    let { status, action, reason } = req.body;

    if (!status && action) {
      if (action === 'APPROVE') status = 'APPROVED';
      else if (action === 'REJECT') status = 'REJECTED';
      else if (action === 'SUSPEND') status = 'SUSPENDED';
      else if (action === 'REACTIVATE') status = 'APPROVED';
    }

    const validStatuses = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ACTIVE'];
    if (!status || !validStatuses.includes(status)) {
      return errorResponse(res, `Invalid status. Allowed: ${validStatuses.join(', ')}`, 400);
    }

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    const isApproved = status === 'APPROVED' || status === 'ACTIVE';
    const isDeactivated = status === 'REJECTED' || status === 'SUSPENDED';

    if (isApproved) {
      if (['APPROVED', 'ACTIVE'].includes(customer.status)) {
        return errorResponse(res, 'Customer is already approved and active.', 409);
      }
      if (customer.status !== 'PENDING_APPROVAL') {
        return errorResponse(res, `Only customers with PENDING_APPROVAL status can be approved (current: ${customer.status}).`, 400);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      let activatedSubscription = null;

      if (isApproved) {
        const pendingSub = await tx.subscription.findFirst({
          where: { customerId: id, status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          include: { plan: true },
        });

        // A pending registration must have a subscription to activate.
        // Previously this was optional, allowing a customer to become ACTIVE
        // with no ACTIVE subscription; QR attendance then always failed.
        if (!pendingSub) {
          const err = new Error('Cannot approve customer: no pending subscription exists. Assign a plan and collect its payment first.');
          err.statusCode = 400;
          throw err;
        }

        const verifiedPayments = await tx.payment.findMany({
          where: { customerId: id, status: 'VERIFIED' },
          include: {
            invoice: { select: { id: true, customerId: true } },
          },
          orderBy: { verifiedAt: 'desc' },
        });

        const verifierIds = verifiedPayments.map((p) => p.verifiedById).filter(Boolean);
        const authorizedVerifiers = verifierIds.length > 0
          ? await tx.user.findMany({
              where: { id: { in: verifierIds }, role: { in: ['ADMIN', 'SUPER_ADMIN'] } },
              select: { id: true },
            })
          : [];
        const authorizedVerifierSet = new Set(authorizedVerifiers.map((u) => u.id));

        const validAdminVerifiedPayments = verifiedPayments.filter(
          (p) =>
            p.customerId === id &&
            p.verifiedById &&
            authorizedVerifierSet.has(p.verifiedById) &&
            (!p.invoice || p.invoice.customerId === id)
        );

        if (validAdminVerifiedPayments.length === 0) {
          const err = new Error('Cannot approve customer: no admin-verified registration payment found.');
          err.statusCode = 400;
          throw err;
        }

        const requiredAmount = Number(pendingSub.amount || pendingSub.plan?.price || 0);
        const totalVerifiedAmount = validAdminVerifiedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

        if (totalVerifiedAmount <= 0 || totalVerifiedAmount < requiredAmount) {
          const err = new Error('Cannot approve customer: verified payment amount does not satisfy the required registration amount.');
          err.statusCode = 400;
          throw err;
        }

        if (pendingSub) {
          activatedSubscription = await tx.subscription.update({
            where: { id: pendingSub.id },
            data: { status: 'ACTIVE' },
          });
        }
      }

      const updatedCustomer = await tx.customer.update({
        where: { id },
        data: {
          status,
          ...(isApproved && {
            approvedById: req.user.id,
            approvedAt: new Date(),
            rejectionReason: null,
          }),
          ...(isDeactivated && {
            rejectionReason: reason || `Action marked as ${status} by owner`,
          }),
        },
      });

      if (customer.user) {
        await tx.user.update({
          where: { id: customer.user.id },
          data: {
            isActive: !isDeactivated,
          },
        });
      }

      return { updatedCustomer, activatedSubscription };
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(req.user.id, `CUSTOMER_${status}`, 'Customer', id, {
      status,
      reason,
      approvedById: isApproved ? req.user.id : null,
      activatedSubscriptionId: result.activatedSubscription?.id || null,
    }, req);

    return successResponse(res, `ग्राहकाची स्थिती ${status} म्हणून नोंदवली गेली.`, {
      customer: result.updatedCustomer,
      subscription: result.activatedSubscription,
    });
  } catch (error) {
    next(error);
  }
};

// Owner Manual Verify Phone Number
export const manualVerifyPhone = async (req, res, next) => {
  try {
    const { id } = req.params;
    const customer = await prisma.customer.update({
      where: { id },
      data: { phoneVerified: true },
    });

    await logAudit(req.user.id, 'MANUAL_PHONE_VERIFIED', 'Customer', id, null, req);
    return successResponse(res, 'ग्राहकाचा मोबाइल नंबर प्रमाणित करण्यात आला.', { customer });
  } catch (error) {
    next(error);
  }
};

// Owner Reset Customer Password / PIN
export const ownerResetCustomerPassword = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || newPassword.length < 4) {
      return errorResponse(res, 'नवीन पासवर्ड किंवा पिन किमान ४ अक्षरांचा असणे आवश्यक आहे.', 400);
    }

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!customer || !customer.user) {
      return errorResponse(res, 'Customer or associated user account not found.', 404);
    }

    const passwordHash = await ensureBcryptHash(newPassword.trim(), 10);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: customer.user.id },
        data: {
          passwordHash,
          mustChangePassword: true,
        },
      });
      await tx.customer.update({
        where: { id: customer.id },
        data: { mustChangePassword: true },
      });
    });

    await logAudit(req.user.id, 'OWNER_RESET_CUSTOMER_PASSWORD', 'Customer', id, null, req);

    return successResponse(res, 'ग्राहकाचा पासवर्ड यशस्वीरीत्या बदलण्यात आला.');
  } catch (error) {
    next(error);
  }
};

// ==========================================
// PIXEL-FAITHFUL CUSTOMER DASHBOARD CONTROLLERS
// ==========================================

/**
 * Helper to calculate total expected meals in a month based on subscription plan's included meals.
 * - Lunch only: 1 meal/day (1x)
 * - Dinner only: 1 meal/day (1x)
 * - Lunch + Dinner: 2 meals/day (2x)
 * - Breakfast + Lunch + Dinner: 3 meals/day (3x)
 */
export const calculateTotalMeals = (includedMeals, durationDays, daysInMonth = 30) => {
  let mealsPerDay = 2;
  if (Array.isArray(includedMeals) && includedMeals.length > 0) {
    mealsPerDay = includedMeals.length;
  }
  const totalDays = durationDays || daysInMonth;
  return totalDays * mealsPerDay;
};

// 1. GET /api/customer/dashboard (with ?month=11&year=2026 support)
export const getCustomerDashboard = async (req, res, next) => {
  const handlerStartHr = performance.now();
  logTimingEvent('customer_dashboard_start', { reqId: req.requestId });
  try {
    // SECURITY: Always take customer from authenticated user, ignore body/query customerId
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found for this account.', 403);
    }

    const todayStr = getTodayIST();
    const currentHour = getCurrentHourIST();
    const config = await getBusinessConfig();

    // Determine greeting
    let greeting = 'Good morning';
    if (currentHour >= 12 && currentHour < 17) {
      greeting = 'Good afternoon';
    } else if (currentHour >= 17) {
      greeting = 'Good evening';
    }

    // Input validation for month/year query
    const now = new Date();
    let targetMonth = now.getMonth() + 1;
    let targetYear = now.getFullYear();

    if (req.query.month) {
      const parsedMonth = parseInt(req.query.month, 10);
      if (isNaN(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
        return errorResponse(res, 'Invalid month (must be between 1 and 12).', 400);
      }
      targetMonth = parsedMonth;
    }
    if (req.query.year) {
      const parsedYear = parseInt(req.query.year, 10);
      if (isNaN(parsedYear) || parsedYear < 2020 || parsedYear > 2035) {
        return errorResponse(res, 'Invalid year parameter.', 400);
      }
      targetYear = parsedYear;
    }

    const startOfMonthStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const endOfMonth = new Date(Date.UTC(targetYear, targetMonth, 0));
    const endOfMonthStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(endOfMonth.getUTCDate()).padStart(2, '0')}`;

    // Parallel fetch
    const [customer, allTimeMealsCount, monthlyAttendances, todayMenu, todayDabbas, recentFeedback, balanceData, allCustomerPayments, allApprovedExtras] = await Promise.all([
      prisma.customer.findUnique({
        where: { id: customerId },
        include: {
          subscriptions: {
            where: { status: { in: ['ACTIVE', 'PAUSED'] } },
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.attendance.count({
        where: { customerId },
      }),
      prisma.attendance.findMany({
        where: {
          customerId,
          date: { gte: startOfMonthStr, lte: endOfMonthStr },
        },
      }),
      prisma.foodMenu.findMany({
        where: { date: todayStr },
      }),
      prisma.dailyDabba.findMany({
        where: { customerId, date: todayStr },
      }),
      prisma.feedback.findFirst({
        where: { customerId, mealDate: todayStr },
        orderBy: { createdAt: 'desc' },
      }),
      // Centralized financial calculation in integer paise
      calculateCustomerBalance(customerId, targetMonth, targetYear),
      prisma.payment.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, status: true, verifiedAt: true, createdAt: true },
      }),
      prisma.extraMeal.findMany({
        where: { customerId, status: 'APPROVED' },
        select: { totalAmount: true, status: true },
      }),
    ]);

    const activeSubsList = customer?.subscriptions || [];
    const activeOnlySubs = activeSubsList.filter((s) => s.status === 'ACTIVE');
    const pausedSub = activeSubsList.find((s) => s.status === 'PAUSED') || null;
    const activeSub = selectCurrentValidSubscription(activeOnlySubs, todayStr);
    const upcomingSub = selectUpcomingSubscription(activeOnlySubs, todayStr);
    const billingMode = classifyCustomerBillingMode(activeSubsList);
    const displaySub = activeSub || pausedSub || upcomingSub || null;

    // Plan progress calculation
    let planName = activeSub?.plan?.name || upcomingSub?.plan?.name || 'Lunch + Dinner plan';
    let daysLeft = 0;
    let progressPercent = 0;
    if (activeSub?.startDate && activeSub?.endDate) {
      const start = new Date(activeSub.startDate).getTime();
      const end = new Date(activeSub.endDate).getTime();
      const current = now.getTime();
      const totalDuration = Math.max(1, end - start);
      const elapsed = Math.max(0, current - start);
      progressPercent = Math.min(100, Math.round((elapsed / totalDuration) * 100));
      daysLeft = Math.max(0, Math.ceil((end - current) / (1000 * 60 * 60 * 24)));
    }

    // Today's meals details
    const lunchMenu = todayMenu.find((m) => m.mealType === 'LUNCH');
    const dinnerMenu = todayMenu.find((m) => m.mealType === 'DINNER');
    const lunchDabba = todayDabbas.find((d) => d.mealType === 'LUNCH');
    const dinnerDabba = todayDabbas.find((d) => d.mealType === 'DINNER');
    const lunchAttendance = monthlyAttendances.find((a) => a.date === todayStr && a.mealType === 'LUNCH');
    const dinnerAttendance = monthlyAttendances.find((a) => a.date === todayStr && a.mealType === 'DINNER');

    const formatMenuItems = (menu, fallback) => {
      if (!menu?.items) return fallback;
      if (Array.isArray(menu.items)) return menu.items.join(', ');
      return String(menu.items);
    };

    const lunchDelivered = Boolean(lunchDabba?.status === 'GIVEN' || lunchAttendance);
    const dinnerDelivered = Boolean(dinnerDabba?.status === 'GIVEN' || dinnerAttendance);

    const lunchItems = formatMenuItems(lunchMenu, 'Chapati, dal, aloo sabzi, rice');
    const dinnerItems = formatMenuItems(dinnerMenu, 'Paneer masala, jeera rice, salad');

    // Date formatted as "Wed, 25 Nov"
    const dateFormatted = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(now);

    // Server-side cutoff enforcement
    const lunchCutoffPassed = checkMealCutoffPassed('LUNCH', config, now);
    const dinnerCutoffPassed = checkMealCutoffPassed('DINNER', config, now);

    // Calendar statuses derived honestly from actual records & subscription range (leap-year safe, zero synthetic ABSENT)
    const daysInMonth = endOfMonth.getUTCDate();
    const [curYearStr, curMonthStr, curDayStr] = todayStr.split('-');
    const todayDayNumber =
      targetYear === Number(curYearStr) && targetMonth === Number(curMonthStr)
        ? parseInt(curDayStr, 10)
        : null;

    const monthSkips = await prisma.mealRequest.findMany({
      where: {
        customerId,
        requestType: 'MEAL_SKIP',
        status: 'APPROVED',
        startDate: { lte: endOfMonth },
        endDate: { gte: new Date(startOfMonthStr) },
      },
    });

    const calendarDays = buildMonthCalendarDays({
      targetYear,
      targetMonth,
      todayStr,
      activeSub,
      monthlyAttendances,
      monthSkips,
      perMealRate: config.defaultPerMealRate,
    });

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthName = monthNames[targetMonth - 1];
    const eatenCount = monthlyAttendances.length;
    const mealsPerDay = (Array.isArray(activeSub?.plan?.includedMeals) && activeSub.plan.includedMeals.length > 0)
      ? activeSub.plan.includedMeals.length
      : 2;
    const totalDays = activeSub?.plan?.durationDays || daysInMonth;
    const totalMonthMeals = totalDays * mealsPerDay;

    logTimingEvent('customer_dashboard_complete', {
      reqId: req.requestId,
      durationMs: Math.round(performance.now() - handlerStartHr),
    });

    return successResponse(res, 'Customer dashboard data fetched', {
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        customerCode: customer.customerCode,
        greeting,
      },
      settings: {
        ownerPhone: config.ownerPhone,
        ownerUpiId: config.ownerUpiId,
        ownerUpiName: config.ownerUpiName,
      },
      plan: {
        name: displaySub?.plan?.name || (billingMode === 'PAY_PER_MEAL' ? 'Pay Per Meal' : planName),
        billingMode,
        status: activeSub ? 'ACTIVE' : pausedSub ? 'PAUSED' : upcomingSub ? 'UPCOMING' : 'NONE',
        startDate: displaySub?.startDate || null,
        endDate: displaySub?.endDate || null,
        amount: Number(displaySub?.amount || 0),
        includedMeals: displaySub?.plan?.includedMeals || [],
        daysLeft,
        totalDays: displaySub?.plan?.durationDays || 30,
        progressPercent,
      },
      upcomingSubscription: upcomingSub
        ? {
            id: upcomingSub.id,
            status: 'UPCOMING',
            planName: upcomingSub.plan?.name || null,
            startDate: upcomingSub.startDate,
            endDate: upcomingSub.endDate,
          }
        : null,
      todayMeals: {
        dateFormatted,
        lunch: {
          title: 'Lunch',
          items: lunchItems,
          delivered: lunchDelivered,
          statusLabel: lunchDelivered ? 'Delivered' : 'Preparing',
        },
        dinner: {
          title: 'Dinner',
          items: dinnerItems,
          delivered: dinnerDelivered,
          statusLabel: dinnerDelivered ? 'Delivered' : 'Coming 8 PM',
        },
      },
      cutoff: {
        lunchCutoff: config.lunchCutoffTime,
        dinnerCutoff: config.dinnerCutoffTime,
        lunchCutoffPassed,
        dinnerCutoffPassed,
      },
      balance: (() => {
        const verifiedPaymentsList = (allCustomerPayments || []).filter((p) => p.status === 'VERIFIED');
        const pendingPaymentsList = (allCustomerPayments || []).filter((p) => p.status === 'PENDING');
        const rejectedPaymentsList = (allCustomerPayments || []).filter((p) => p.status === 'REJECTED');
        const verifiedPaise = verifiedPaymentsList.reduce((acc, p) => acc + Math.round(Number(p.amount || 0) * 100), 0);
        const pendingPaise = pendingPaymentsList.reduce((acc, p) => acc + Math.round(Number(p.amount || 0) * 100), 0);
        const totalSubscriptionAmount = Number(
          activeSub?.amount || upcomingSub?.amount || balanceData.breakdown?.planCharges || 0
        );
        const totalPaid = verifiedPaise / 100;
        const pendingPaymentAmount = pendingPaise / 100;
        const remainingAmount = Number(balanceData.pendingBalance || 0);
        const paymentProgressPercent =
          totalSubscriptionAmount > 0
            ? Math.min(100, Math.round((totalPaid / totalSubscriptionAmount) * 100))
            : remainingAmount === 0 && totalPaid > 0
            ? 100
            : 0;
        const latestVerified = verifiedPaymentsList[0] || null;
        const latestAny = allCustomerPayments?.[0] || null;
        const lastPaymentDate =
          latestVerified?.verifiedAt ||
          latestVerified?.createdAt ||
          latestAny?.createdAt ||
          null;
        const verificationStatus =
          pendingPaymentsList.length > 0
            ? 'PENDING'
            : verifiedPaymentsList.length > 0
            ? 'VERIFIED'
            : rejectedPaymentsList.length > 0
            ? 'REJECTED'
            : 'NONE';

        const payPerMeal = calculatePayPerMealBalance({
          verifiedPayments: verifiedPaymentsList,
          approvedExtraMeals: allApprovedExtras,
          attendanceCount: allTimeMealsCount,
          perMealRate: config.defaultPerMealRate || 60,
        });

        return {
          billingMode,
          pendingBalance: balanceData.pendingBalance,
          paidThisMonth: balanceData.paidThisMonth,
          breakdown: balanceData.breakdown,
          totalSubscriptionAmount,
          totalPaid,
          remainingAmount,
          availableBalance: payPerMeal.availableBalance,
          payPerMeal,
          pendingPaymentAmount,
          pendingPaymentCount: pendingPaymentsList.length,
          verificationStatus,
          lastPaymentDate,
          paymentProgressPercent,
          gatewayConfigured: false,
        };
      })(),
      monthCalendar: {
        month: targetMonth,
        monthName,
        year: targetYear,
        eatenCount,
        totalMeals: totalMonthMeals,
        allTimeMealsCount,
        perMealRate: Number(config.defaultPerMealRate || 0),
        todayDayNumber,
        days: calendarDays,
      },
      feedback: {
        prompt: 'How was lunch?',
        lastRating: recentFeedback?.rating || null,
      },
    });
  } catch (error) {
    next(error);
  }
};

// 2. GET /api/customer/day/:date (Bottom Sheet Day Details API)
export const getDayDetails = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const { date } = req.params;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return errorResponse(res, 'Invalid date format (must be YYYY-MM-DD).', 400);
    }

    const dayDate = new Date(`${date}T12:00:00.000Z`);
    const startOfDay = getStartOfDayIST(date);
    const endOfDay = getEndOfDayIST(date);

    const [attendances, dabbas, skips, extras, menus] = await Promise.all([
      prisma.attendance.findMany({
        where: { customerId, date },
        orderBy: { markedAt: 'asc' },
      }),
      prisma.dailyDabba.findMany({
        where: { customerId, date },
      }),
      prisma.mealRequest.findMany({
        where: {
          customerId,
          requestType: 'MEAL_SKIP',
          status: 'APPROVED',
          startDate: { lte: endOfDay },
          endDate: { gte: startOfDay },
        },
      }),
      prisma.extraMeal.findMany({
        where: { customerId, date, status: 'APPROVED' },
      }),
      prisma.foodMenu.findMany({
        where: { date },
      }),
    ]);

    const mealsServed = [];
    let charge = 0;
    let status = 'UPCOMING';

    const now = new Date();
    const isPast = dayDate < new Date(getTodayIST() + 'T00:00:00.000Z');
    const isToday = date === getTodayIST();

    if (attendances.length > 0 || dabbas.some((d) => d.status === 'GIVEN')) {
      status = 'ATE';
      charge = 140; // Standard day cost
      attendances.forEach((a) => {
        mealsServed.push({
          mealType: a.mealType,
          label: a.mealType === 'LUNCH' ? 'Lunch' : 'Dinner',
          time: new Date(a.markedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
          method: a.scanMethod || 'QR_SCAN',
        });
      });
    } else if (skips.length > 0) {
      status = 'SKIPPED';
      const rebateCount = skips.filter(isRebateEligibleMealSkip).length;
      charge = rebateCount > 0 ? -70 * rebateCount : 0;
    } else if (dayDate.getDay() === 0 && isPast) {
      status = 'HOLIDAY';
      charge = 0;
    } else if (isPast) {
      status = 'ABSENT';
      charge = 0;
    }

    return successResponse(res, 'Day details fetched successfully', {
      date,
      formattedDate: new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(dayDate),
      status,
      charge,
      mealsServed,
      menus: menus.map((m) => ({ mealType: m.mealType, title: m.title, items: m.items })),
      extraMealsCount: extras.length,
      skipsCount: skips.length,
    });
  } catch (error) {
    next(error);
  }
};

// 2b. GET /api/customer/skip-status (Server-authoritative eligibility, cutoffs, monthly quota & history)
export const getCustomerSkipOverview = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const overview = await getCustomerMealSkipOverview({ db: prisma, customerId });
    return successResponse(res, 'Meal skip status fetched', overview);
  } catch (error) {
    next(error);
  }
};

// 3. POST /api/customer/skip (One-tap meal skip: same-day cutoff / future 24h notice, extension-only, concurrency-safe)
export const skipMealCustomer = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const { mealType = 'DINNER', date, targetDate, reason } = req.body;
    const result = await submitMealSkipRequest({
      db: prisma,
      customerId,
      actorUserId: req.user.id,
      actorRole: req.user.role,
      requestedCustomerId: req.body?.customerId || null,
      mealType,
      targetDate: targetDate || date || null,
      reason,
    });

    return res.status(result.statusCode || 200).json({
      success: true,
      message: result.message,
      data: {
        request: result.request,
        extension: result.extension,
        alreadySkipped: false,
      },
    });
  } catch (error) {
    if (error instanceof MealSkipError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        ...error.extra,
      });
    }
    next(error);
  }
};

// 4. POST /api/customer/extra (Starts as PENDING, only counts when approved)
export const requestExtraCustomer = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const { mealType = 'DINNER', count = 1, requestReason } = req.body;
    if (!['LUNCH', 'DINNER'].includes(mealType)) {
      return errorResponse(res, 'Invalid meal type (must be LUNCH or DINNER).', 400);
    }

    const parsedCount = parseInt(count, 10);
    if (isNaN(parsedCount) || parsedCount < 1 || parsedCount > 10) {
      return errorResponse(res, 'Count must be an integer between 1 and 10.', 400);
    }

    const config = await getBusinessConfig();
    const chargePerMeal = mealType === 'LUNCH' ? config.extraLunchPrice : config.extraDinnerPrice;
    const totalAmount = chargePerMeal * parsedCount;
    const todayStr = getTodayIST();

    // RULE: Extras start as PENDING and only count after owner approval
    const extra = await prisma.extraMeal.create({
      data: {
        customerId,
        mealType,
        date: todayStr,
        count: parsedCount,
        chargePerMeal,
        totalAmount,
        status: 'PENDING',
        requestReason: requestReason?.trim() || 'Extra meal requested from customer app',
      },
    });

    return successResponse(res, 'Extra meal request submitted for owner approval.', { extra }, 201);
  } catch (error) {
    next(error);
  }
};

// 5. POST /api/customer/feedback (1 rating per meal per day, maps 1, 3, 5)
export const submitFeedbackCustomer = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const { rating, comments, mealType = 'LUNCH' } = req.body;
    const parsedRating = parseInt(rating, 10);
    if (isNaN(parsedRating) || ![1, 2, 3, 4, 5].includes(parsedRating)) {
      return errorResponse(res, 'Rating must be an integer between 1 and 5 (1 = Sad, 3 = Neutral, 5 = Happy).', 400);
    }

    if (!['LUNCH', 'DINNER'].includes(mealType)) {
      return errorResponse(res, 'Invalid meal type.', 400);
    }

    const todayStr = getTodayIST();

    // RULE: Allow one rating per meal per day (update if already exists)
    const existingFeedback = await prisma.feedback.findFirst({
      where: { customerId, mealDate: todayStr, mealType },
    });

    let feedback;
    if (existingFeedback) {
      feedback = await prisma.feedback.update({
        where: { id: existingFeedback.id },
        data: {
          rating: parsedRating,
          comments: comments?.trim() || existingFeedback.comments,
        },
      });
    } else {
      feedback = await prisma.feedback.create({
        data: {
          customerId,
          rating: parsedRating,
          comments: comments?.trim() || null,
          mealDate: todayStr,
          mealType,
        },
      });
    }

    return successResponse(res, 'Thank you! Your feedback has been recorded.', { feedback });
  } catch (error) {
    next(error);
  }
};

// 6. GET /api/customer/bills/:month
export const getCustomerBillByMonth = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const month = parseInt(req.params.month, 10);
    if (isNaN(month) || month < 1 || month > 12) {
      return errorResponse(res, 'Invalid month (must be between 1 and 12).', 400);
    }

    const year = parseInt(req.query.year, 10) || new Date().getFullYear();

    const invoice = await prisma.invoice.findFirst({
      where: {
        customerId,
        billingMonth: month,
        billingYear: year,
      },
      include: {
        items: true,
        payments: true,
        customer: true,
      },
    });

    return successResponse(res, 'Customer bill fetched', { invoice });
  } catch (error) {
    next(error);
  }
};
