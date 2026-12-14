import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { logAudit } from '../middleware/auditLogger.js';
import {
  listOwnerReminders,
  markOwnerReminderHandled,
  generateDailyOwnerReminders,
} from '../services/reminderService.js';
import { withAdvisoryLock } from '../jobs/cronJobs.js';

export const getNotifications = async (req, res, next) => {
  try {
    const { customerId, isRead, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);

    const where = {};
    if (req.user.role === 'CUSTOMER') {
      where.customerId = req.user.customer?.id;
    } else if (customerId) {
      where.customerId = customerId;
    }

    if (isRead !== undefined) {
      where.isRead = isRead === 'true';
    }

    const [total, notifications] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, customerCode: true, phone: true } },
        },
      }),
    ]);

    return successResponse(res, 'Notifications fetched', {
      notifications,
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

export const markAsRead = async (req, res, next) => {
  try {
    const { id } = req.params;

    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) {
      return errorResponse(res, 'Notification not found', 404);
    }

    if (req.user.role === 'CUSTOMER' && existing.customerId !== req.user.customer?.id) {
      return errorResponse(res, 'Access denied.', 403);
    }

    const notification = await prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });

    return successResponse(res, 'Marked as read', { notification });
  } catch (error) {
    next(error);
  }
};

export const sendAnnouncement = async (req, res, next) => {
  try {
    const { title, message, targetGroup = 'ALL' } = req.body;

    if (!title || !message) {
      return errorResponse(res, 'Title and message are required', 400);
    }

    const where = targetGroup === 'ACTIVE' ? { status: 'ACTIVE' } : {};
    const customers = await prisma.customer.findMany({
      where,
      select: { id: true, name: true, phone: true },
    });

    for (const cust of customers) {
      whatsappService.sendNotification({
        customerId: cust.id,
        phone: cust.phone,
        templateType: 'ANNOUNCEMENT',
        data: {
          announcementTitle: title,
          message,
        },
      }).catch(err => console.error('Announcement err:', err));
    }

    return successResponse(res, `Announcement sent to ${customers.length} customers.`);
  } catch (error) {
    next(error);
  }
};

// Owner-only: Fetch prepared daily WhatsApp reminder list (subscription expiry 3d + pending dues)
export const getOwnerReminders = async (req, res, next) => {
  try {
    const { category = 'ALL', status = 'ALL', limit = 100 } = req.query;
    const reminders = await listOwnerReminders({ category, status, limit });

    const summary = {
      total: reminders.length,
      pending: reminders.filter((r) => !r.handledByOwner).length,
      handled: reminders.filter((r) => r.handledByOwner).length,
      expiry3d: reminders.filter((r) => r.category === 'SUBSCRIPTION_EXPIRY_3D').length,
      paymentDue: reminders.filter((r) => r.category === 'PENDING_PAYMENT_DUE').length,
      invalidPhone: reminders.filter((r) => !r.phoneValid).length,
    };

    return successResponse(res, 'Owner WhatsApp reminder list fetched', {
      reminders,
      summary,
    });
  } catch (error) {
    next(error);
  }
};

// Owner-only: Manually run today's reminder list generation safely (idempotent & locked across instances)
export const generateOwnerRemindersNow = async (req, res, next) => {
  try {
    const lockOutcome = await withAdvisoryLock(800001, 'DailyWhatsAppRemindersManual', async () =>
      generateDailyOwnerReminders({ db: prisma, referenceDate: new Date() })
    );

    if (lockOutcome?.skippedBecauseLocked) {
      return errorResponse(
        res,
        'रिमाइंडर तयार करण्याची प्रक्रिया आधीच सुरू आहे. कृपया काही सेकंदांनी पुन्हा प्रयत्न करा.',
        409,
        { code: 'REMINDER_JOB_IN_PROGRESS' }
      );
    }

    const summary = lockOutcome?.result || { generatedCount: 0, skippedDuplicatesCount: 0 };
    await logAudit(
      req.user.id,
      'GENERATE_DAILY_WHATSAPP_REMINDERS',
      'Notification',
      null,
      {
        dateKey: summary.dateKey,
        generatedCount: summary.generatedCount,
        skippedDuplicatesCount: summary.skippedDuplicatesCount,
      },
      req
    );

    const reminders = await listOwnerReminders({ category: 'ALL', status: 'ALL', limit: 100 });
    return successResponse(
      res,
      summary.generatedCount > 0
        ? `आजची ${summary.generatedCount} नवीन WhatsApp स्मरणपत्रे तयार झाली.`
        : 'आजची सर्व स्मरणपत्रे आधीच तयार आहेत (नवीन दुबार नोंदी टाळल्या).',
      {
        generationSummary: {
          dateKey: summary.dateKey,
          targetExpiryDateKey: summary.targetExpiryDateKey,
          generatedCount: summary.generatedCount,
          skippedDuplicatesCount: summary.skippedDuplicatesCount,
          expiryCount: summary.expiryCount,
          paymentCount: summary.paymentCount,
        },
        reminders,
      }
    );
  } catch (error) {
    next(error);
  }
};

// Owner-only: Explicitly mark or unmark a prepared reminder as handled by the owner
export const toggleOwnerReminderHandled = async (req, res, next) => {
  try {
    const { id } = req.params;
    const handled = req.body?.handled !== false;

    const updated = await markOwnerReminderHandled({
      db: prisma,
      notificationId: id,
      ownerUserId: req.user.id,
      handled,
    });

    if (!updated) {
      return errorResponse(res, 'Reminder record not found.', 404);
    }

    await logAudit(
      req.user.id,
      handled ? 'MARK_REMINDER_HANDLED' : 'REOPEN_REMINDER',
      'Notification',
      id,
      { handled },
      req
    );

    return successResponse(
      res,
      handled ? 'स्मरणपत्र पूर्ण (Handled) म्हणून नोंदवले.' : 'स्मरणपत्र पुन्हा प्रलंबित केले.',
      { reminder: updated }
    );
  } catch (error) {
    next(error);
  }
};
