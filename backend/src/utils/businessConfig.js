/**
 * Centralized Business Settings & Cutoff Configuration
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

import prisma from '../config/db.js';
import { getCurrentHourIST, getCurrentHoursMinutesIST } from './timezone.js';

export const getBusinessConfig = async () => {
  try {
    const settings = await prisma.businessSettings.findFirst();
    return {
      ownerPhone: process.env.OWNER_PHONE || settings?.phone || '9209184035',
      ownerUpiId: process.env.OWNER_UPI_ID || settings?.upiId || 'devidaspund@okaxis',
      ownerUpiName: process.env.OWNER_UPI_NAME || settings?.upiPayeeName || 'Baramati Messwala',
      lunchCutoffTime: process.env.LUNCH_CUTOFF_TIME || '10:00', // 10:00 AM IST
      dinnerCutoffTime: process.env.DINNER_CUTOFF_TIME || '17:00', // 05:00 PM IST
      lunchStartTime: settings?.lunchStartTime || '12:00',
      dinnerStartTime: settings?.dinnerStartTime || '19:30',
      extraLunchPrice: Number(process.env.EXTRA_LUNCH_PRICE || settings?.extraLunchPrice || 80.00),
      extraDinnerPrice: Number(process.env.EXTRA_DINNER_PRICE || settings?.extraDinnerPrice || 80.00),
      defaultPerMealRate: Number(process.env.DEFAULT_PER_MEAL_RATE || 70.00),
    };
  } catch (err) {
    console.error('Error fetching business settings, using defaults:', err.message);
    return {
      ownerPhone: '9209184035',
      ownerUpiId: 'devidaspund@okaxis',
      ownerUpiName: 'Baramati Messwala',
      lunchCutoffTime: '10:00',
      dinnerCutoffTime: '17:00',
      lunchStartTime: '12:00',
      dinnerStartTime: '19:30',
      extraLunchPrice: 80.00,
      extraDinnerPrice: 80.00,
      defaultPerMealRate: 70.00,
    };
  }
};

/**
 * Checks whether the cutoff time for a given meal has passed in Asia/Kolkata (IST).
 * @param {'LUNCH'|'DINNER'} mealType
 * @param {Object} config Business config containing lunchCutoffTime & dinnerCutoffTime
 * @param {Date} [now=new Date()]
 * @returns {boolean} true if cutoff has passed
 */
export const checkMealCutoffPassed = (mealType, config, now = new Date()) => {
  const currentHm = getCurrentHoursMinutesIST(now); // e.g. "10:15"
  const cutoffTime = mealType === 'LUNCH'
    ? (config?.lunchCutoffTime || '10:00')
    : (config?.dinnerCutoffTime || '17:00');

  return currentHm >= cutoffTime;
};
