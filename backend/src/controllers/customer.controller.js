import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { sanitizeTenDigitPhone } from '../utils/phoneSanitizer.js';
import { getTodayIST, getCurrentHourIST, getStartOfDayIST, getEndOfDayIST, getCurrentHoursMinutesIST } from '../utils/timezone.js';
import { getBusinessConfig, checkMealCutoffPassed } from '../utils/businessConfig.js';
import { calculateCustomerBalance } from '../services/billingCalculator.js';
import { getNextCustomerCode, executeCustomerCreationWithRetry } from '../utils/customerCodeGenerator.js';
import { issueSignedCustomerQrToken } from '../utils/qrToken.js';

export const getCustomers = async (req, res, next) => {
  try {
    const {
      search = '',
      status,
      planId,
      paymentStatus,
      sortBy = 'newest',
      page = 1,
      limit = 10,
    } = req.query;

    const currentPage = Math.max(1, Number(page) || 1);
    const take = Math.max(1, Math.min(200, Number(limit) || 10));
    const skip = (currentPage - 1) * take;
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 86400000);

    const where = {};

    if (status && status !== 'ALL') {
      if (status === 'ACTIVE' || status === 'APPROVED') {
        where.status = { in: ['ACTIVE', 'APPROVED'] };
      } else if (status === 'INACTIVE') {
        where.status = { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] };
      } else if (status === 'EXPIRING_SOON') {
        where.subscriptions = {
          some: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } },
        };
      } else {
        where.status = status;
      }
    }

    if (planId && planId !== 'ALL') {
      where.subscriptions = {
        some: { planId, status: { in: ['ACTIVE', 'PAUSED'] } },
      };
    }

    if (paymentStatus === 'UNPAID') {
      where.invoices = {
        some: { status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] }, balanceDue: { gt: 0 } },
      };
    } else if (paymentStatus === 'PAID') {
      where.invoices = {
        none: { status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] }, balanceDue: { gt: 0 } },
      };
    }

    if (search.trim()) {
      where.OR = [
        { name: { contains: search.trim(), mode: 'insensitive' } },
        { phone: { contains: search.trim() } },
        { customerCode: { contains: search.trim(), mode: 'insensitive' } },
        { email: { contains: search.trim(), mode: 'insensitive' } },
      ];
    }

    const dbOrderBy =
      sortBy === 'oldest'
        ? { createdAt: 'asc' }
        : sortBy === 'name_asc'
        ? { name: 'asc' }
        : { createdAt: 'desc' };

    const requiresMemorySort = sortBy === 'outstanding_desc' || sortBy === 'expiry_asc';

    const customerInclude = {
      subscriptions: {
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      invoices: {
        where: {
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
          balanceDue: { gt: 0 },
        },
        select: {
          id: true,
          invoiceNumber: true,
          balanceDue: true,
          dueDate: true,
          status: true,
        },
      },
    };

    const [
      total,
      rawCustomers,
      totalCustomers,
      activeCount,
      pendingCount,
      inactiveCount,
      expiringSubCount,
    ] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        ...(requiresMemorySort ? {} : { skip, take }),
        orderBy: dbOrderBy,
        include: customerInclude,
      }),
      prisma.customer.count(),
      prisma.customer.count({ where: { status: { in: ['ACTIVE', 'APPROVED'] } } }),
      prisma.customer.count({ where: { status: 'PENDING_APPROVAL' } }),
      prisma.customer.count({ where: { status: { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] } } }),
      prisma.subscription.count({
        where: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } },
      }),
    ]);

    const enriched = rawCustomers.map((c) => {
      const pendingBalance = (c.invoices || []).reduce((s, inv) => s + Number(inv.balanceDue || 0), 0);
      return { ...c, pendingBalance };
    });

    let finalList = enriched;
    if (sortBy === 'outstanding_desc') {
      finalList = [...enriched].sort((a, b) => b.pendingBalance - a.pendingBalance).slice(skip, skip + take);
    } else if (sortBy === 'expiry_asc') {
      finalList = [...enriched]
        .sort((a, b) => {
          const aEnd = a.subscriptions?.[0]?.endDate ? new Date(a.subscriptions[0].endDate).getTime() : Number.MAX_SAFE_INTEGER;
          const bEnd = b.subscriptions?.[0]?.endDate ? new Date(b.subscriptions[0].endDate).getTime() : Number.MAX_SAFE_INTEGER;
          return aEnd - bEnd;
        })
        .slice(skip, skip + take);
    }

    return successResponse(res, 'Customers fetched', {
      customers: finalList,
      summary: {
        totalCustomers,
        activeCustomers: activeCount,
        pendingApprovals: pendingCount,
        inactiveCustomers: inactiveCount,
        expiringSubscriptions: expiringSubCount,
      },
      pagination: {
        total,
        page: currentPage,
        limit: take,
        totalPages: Math.max(1, Math.ceil(total / take)),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getCustomerById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const customer = await prisma.customer.findUnique({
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
    });

    if (!customer) {
      return errorResponse(res, 'Customer not found.', 404);
    }

    return successResponse(res, 'Customer details fetched', { customer });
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

    const passwordHash = await bcrypt.hash(pinString, 10);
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
            const startDate = subscriptionStartDate ? new Date(subscriptionStartDate) : new Date();
            const safeStart = Number.isNaN(startDate.getTime()) ? new Date() : startDate;
            const endDate = new Date(safeStart);
            endDate.setDate(endDate.getDate() + plan.durationDays);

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

            const invMonth = safeStart.getMonth() + 1;
            const invYear = safeStart.getFullYear();
            invoice = await tx.invoice.create({
              data: {
                invoiceNumber: `INV-${invYear}-${customer.customerCode.replace('BMW-', '')}`,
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
              await tx.payment.create({
                data: {
                  paymentNumber: `PAY-${invYear}-${customer.customerCode.replace('BMW-', '')}`,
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
          await tx.payment.create({
            data: {
              paymentNumber: `PAY-${yr}-DEP-${customer.customerCode.replace('BMW-', '')}-${uniqueSuffix}`,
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
    const toISTKey = (dt) => {
      if (!dt) return null;
      return new Date(dt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    };

    const activeSubscription = (customer.subscriptions || []).find((sub) => {
      if (sub.status !== 'ACTIVE') return false;
      const startKey = toISTKey(sub.startDate);
      const endKey = toISTKey(sub.endDate);
      return startKey && endKey && startKey <= todayStr && endKey >= todayStr;
    }) || null;

    const latestSubscription = customer.subscriptions?.[0] || null;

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
      latestSubscriptionStatus: latestSubscription?.status || 'NONE',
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
    const mealPricePerMeal = currentSub?.plan?.price ? Math.round(Number(currentSub.plan.price) / (daysInMonth * (currentSub.plan.mealsPerDay || 2))) : 70;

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

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: customer.user.id },
      data: { passwordHash },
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
    const endOfMonth = new Date(targetYear, targetMonth, 0);
    const endOfMonthStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`;

    // Parallel fetch
    const [customer, activeSub, monthlyAttendances, todayMenu, todayDabbas, recentFeedback, balanceData] = await Promise.all([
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
      prisma.subscription.findFirst({
        where: { customerId, status: 'ACTIVE' },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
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
    ]);

    // Plan progress calculation
    let planName = activeSub?.plan?.name || 'Lunch + Dinner plan';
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

    // Calendar statuses for days 1 to daysInMonth
    const todayDayNumber = parseInt(todayStr.split('-')[2], 10);
    const daysInMonth = endOfMonth.getDate();
    const calendarDays = [];

    const monthSkips = await prisma.mealRequest.findMany({
      where: {
        customerId,
        requestType: 'MEAL_SKIP',
        status: 'APPROVED',
        startDate: { lte: endOfMonth },
        endDate: { gte: new Date(startOfMonthStr) },
      },
    });

    for (let day = 1; day <= daysInMonth; day++) {
      const dStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayDate = new Date(dStr);
      const isToday = day === todayDayNumber;
      const isPast = day < todayDayNumber;

      let status = 'EMPTY';
      let mealsServed = [];

      const dayAtts = monthlyAttendances.filter((a) => a.date === dStr);
      const isSkipped = monthSkips.some((s) => {
        const sStart = new Date(s.startDate).toISOString().split('T')[0];
        const sEnd = s.endDate ? new Date(s.endDate).toISOString().split('T')[0] : sStart;
        return dStr >= sStart && dStr <= sEnd;
      });

      if (dayAtts.length > 0) {
        status = 'ATE';
        mealsServed = dayAtts.map((a) => (a.mealType === 'LUNCH' ? 'Lunch' : 'Dinner'));
      } else if (isSkipped) {
        status = 'SKIPPED';
        mealsServed = ['Meal Skipped (Rebate credited)'];
      } else if (dayDate.getDay() === 0 && dayDate < now) {
        status = 'HOLIDAY';
        mealsServed = ['Mess Holiday'];
      } else if (isPast) {
        status = 'ABSENT';
        mealsServed = ['Absent (No attendance)'];
      } else if (isToday) {
        status = lunchDelivered ? 'ATE' : 'EMPTY';
        mealsServed = lunchDelivered ? ['Lunch Delivered'] : [];
      } else {
        status = 'EMPTY';
      }

      calendarDays.push({
        dayNumber: day,
        date: dStr,
        status,
        isToday,
        mealsServed,
        charge: status === 'ATE' ? (config.defaultPerMealRate * 2) : (status === 'SKIPPED' ? -config.defaultPerMealRate : 0),
      });
    }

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
        name: planName,
        daysLeft,
        totalDays: activeSub?.plan?.durationDays || 30,
        progressPercent,
      },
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
      balance: {
        pendingBalance: balanceData.pendingBalance,
        paidThisMonth: balanceData.paidThisMonth,
        breakdown: balanceData.breakdown,
      },
      monthCalendar: {
        month: targetMonth,
        monthName,
        year: targetYear,
        eatenCount,
        totalMeals: totalMonthMeals,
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
      charge = -70 * skips.length;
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

// 3. POST /api/customer/skip (Server-enforced cutoff, idempotent, no delivered skips)
export const skipMealCustomer = async (req, res, next) => {
  try {
    const customerId = req.user.customer?.id;
    if (!customerId) {
      return errorResponse(res, 'Customer profile not found.', 403);
    }

    const { mealType = 'DINNER', reason } = req.body;
    if (!['LUNCH', 'DINNER'].includes(mealType)) {
      return errorResponse(res, 'Invalid meal type (must be LUNCH or DINNER).', 400);
    }

    const config = await getBusinessConfig();
    const now = new Date();

    // SERVER-SIDE CUTOFF ENFORCEMENT in Asia/Kolkata time
    const cutoffPassed = checkMealCutoffPassed(mealType, config, now);
    if (cutoffPassed) {
      return res.status(400).json({
        success: false,
        message: 'Cutoff passed, call the owner',
        cutoffPassed: true,
        cutoffTime: mealType === 'LUNCH' ? config.lunchCutoffTime : config.dinnerCutoffTime,
      });
    }

    const todayStr = getTodayIST();
    const start = getStartOfDayIST(todayStr);
    const end = getEndOfDayIST(todayStr);

    // RULE 1: Delivered meals CANNOT be skipped
    const [existingAttendance, existingDabba] = await Promise.all([
      prisma.attendance.findFirst({
        where: { customerId, date: todayStr, mealType },
      }),
      prisma.dailyDabba.findFirst({
        where: { customerId, date: todayStr, mealType, status: 'GIVEN' },
      }),
    ]);

    if (existingAttendance || existingDabba) {
      return errorResponse(res, 'Delivered meals cannot be skipped.', 400);
    }

    // RULE 2: IDEMPOTENCY — second skip returns existing request
    const existingSkip = await prisma.mealRequest.findFirst({
      where: {
        customerId,
        requestType: 'MEAL_SKIP',
        mealType,
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });

    if (existingSkip) {
      return successResponse(res, `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} is already marked as skipped.`, {
        request: existingSkip,
        alreadySkipped: true,
      });
    }

    const mealReq = await prisma.mealRequest.create({
      data: {
        customerId,
        requestType: 'MEAL_SKIP',
        startDate: start,
        endDate: end,
        mealType,
        reason: reason?.trim() || 'Customer marked skip from dashboard',
        status: 'APPROVED',
      },
    });

    return successResponse(res, `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} skipped successfully. Your bill has been adjusted.`, {
      request: mealReq,
      alreadySkipped: false,
    });
  } catch (error) {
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
