import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { storageService } from '../integrations/storage.js';
import { persistUpload } from '../utils/persistUpload.js';

// Get Public Business Settings (for Website / Public Pages / Footer)
export const getPublicSettings = async (req, res, next) => {
  try {
    let settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
    if (!settings) {
      settings = await prisma.businessSettings.create({ data: { id: 'default' } });
    }

    // Exclude sensitive WhatsApp keys from public response
    const { whatsappAccessToken, whatsappPhoneId, whatsappAccountId, ...publicData } = settings;

    return successResponse(res, 'Public settings fetched', { settings: publicData });
  } catch (error) {
    next(error);
  }
};

// Get Full Admin Settings
export const getAdminSettings = async (req, res, next) => {
  try {
    let settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
    if (!settings) {
      settings = await prisma.businessSettings.create({ data: { id: 'default' } });
    }

    return successResponse(res, 'Admin settings fetched', { settings });
  } catch (error) {
    next(error);
  }
};

// Update Business Settings (Admin)
export const updateSettings = async (req, res, next) => {
  try {
    const data = req.body || {};

    const priceFields = ['extraBreakfastPrice', 'extraLunchPrice', 'extraDinnerPrice', 'guestMealPrice'];
    for (const field of priceFields) {
      if (data[field] !== undefined && data[field] !== '') {
        const parsed = Number(data[field]);
        if (!Number.isFinite(parsed) || parsed < 0) {
          return errorResponse(res, `Invalid value for ${field}: must be a non-negative number.`, 400);
        }
      }
    }

    let upiQrImage;
    if (req.file) {
      upiQrImage = await persistUpload(req.file, {
        bucket: storageService.buckets.BUSINESS_ASSETS,
        folder: 'upi',
        isPrivate: false,
      });
    }

    const sanitizedPayload = {
      ...(data.businessName && { businessName: String(data.businessName).trim() }),
      ...(data.tagline && { tagline: String(data.tagline).trim() }),
      ...(data.phone && { phone: String(data.phone).trim() }),
      ...(data.email && { email: String(data.email).trim() }),
      ...(data.address && { address: String(data.address).trim() }),
      ...(data.googleMapsUrl !== undefined && { googleMapsUrl: data.googleMapsUrl }),
      ...(data.upiId && { upiId: String(data.upiId).trim() }),
      ...(data.upiPayeeName && { upiPayeeName: String(data.upiPayeeName).trim() }),
      ...(upiQrImage && { upiQrImage }),
      ...(data.breakfastStartTime && { breakfastStartTime: data.breakfastStartTime }),
      ...(data.breakfastEndTime && { breakfastEndTime: data.breakfastEndTime }),
      ...(data.lunchStartTime && { lunchStartTime: data.lunchStartTime }),
      ...(data.lunchEndTime && { lunchEndTime: data.lunchEndTime }),
      ...(data.dinnerStartTime && { dinnerStartTime: data.dinnerStartTime }),
      ...(data.dinnerEndTime && { dinnerEndTime: data.dinnerEndTime }),
      ...(data.extraBreakfastPrice !== undefined && data.extraBreakfastPrice !== '' && { extraBreakfastPrice: Number(data.extraBreakfastPrice) }),
      ...(data.extraLunchPrice !== undefined && data.extraLunchPrice !== '' && { extraLunchPrice: Number(data.extraLunchPrice) }),
      ...(data.extraDinnerPrice !== undefined && data.extraDinnerPrice !== '' && { extraDinnerPrice: Number(data.extraDinnerPrice) }),
      ...(data.guestMealPrice !== undefined && data.guestMealPrice !== '' && { guestMealPrice: Number(data.guestMealPrice) }),
      ...(data.expiryReminderDays && { expiryReminderDays: data.expiryReminderDays }),
      ...(data.whatsappEnabled !== undefined && { whatsappEnabled: Boolean(data.whatsappEnabled === 'true' || data.whatsappEnabled === true) }),
      ...(data.whatsappAccessToken !== undefined && { whatsappAccessToken: data.whatsappAccessToken }),
      ...(data.whatsappPhoneId !== undefined && { whatsappPhoneId: data.whatsappPhoneId }),
      ...(data.whatsappAccountId !== undefined && { whatsappAccountId: data.whatsappAccountId }),
      ...(data.whatsappApiVersion !== undefined && { whatsappApiVersion: data.whatsappApiVersion }),
    };

    const updated = await prisma.businessSettings.upsert({
      where: { id: 'default' },
      update: sanitizedPayload,
      create: {
        id: 'default',
        ...sanitizedPayload,
      },
    });

    const { whatsappAccessToken: _redactedToken, ...auditSafeBody } = req.body || {};
    await logAudit(req.user.id, 'UPDATE_SETTINGS', 'BusinessSettings', 'default', auditSafeBody, req);

    return successResponse(res, 'Settings updated successfully', { settings: updated });
  } catch (error) {
    next(error);
  }
};
