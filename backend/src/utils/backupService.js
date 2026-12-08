import fs from 'fs';
import path from 'path';
import prisma from '../config/db.js';
import { TIMEZONE_IST } from './timezone.js';
import { storageService } from '../integrations/storage.js';

const BACKUP_DIR = path.resolve('backend/backups');
const MAX_BACKUPS = 14;

/**
 * Perform a database backup of all core tables, keep the latest 14 backups, and log the operation.
 * @param {string} [triggeredBy='SYSTEM_CRON']
 * @returns {Promise<Object>}
 */
export async function performDatabaseBackup(triggeredBy = 'SYSTEM_CRON') {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }

    const now = new Date();
    const istDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE_IST,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    const istTimeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: TIMEZONE_IST,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now).replace(/:/g, '-');

    const fileName = `backup-${istDateStr}_${istTimeStr}.json`;
    const filePath = path.join(BACKUP_DIR, fileName);

    const [
      customers,
      subscriptions,
      plans,
      attendances,
      invoices,
      payments,
      dailyDabbas,
      extraMeals,
      mealRequests,
    ] = await Promise.all([
      prisma.customer.findMany(),
      prisma.subscription.findMany(),
      prisma.subscriptionPlan.findMany(),
      prisma.attendance.findMany(),
      prisma.invoice.findMany(),
      prisma.payment.findMany(),
      prisma.dailyDabba.findMany(),
      prisma.extraMeal.findMany(),
      prisma.mealRequest.findMany(),
    ]);

    const backupData = {
      version: '2.0.0',
      timestamp: now.toISOString(),
      timezone: TIMEZONE_IST,
      triggeredBy,
      counts: {
        customers: customers.length,
        subscriptions: subscriptions.length,
        plans: plans.length,
        attendances: attendances.length,
        invoices: invoices.length,
        payments: payments.length,
        dailyDabbas: dailyDabbas.length,
        extraMeals: extraMeals.length,
        mealRequests: mealRequests.length,
      },
      data: {
        customers,
        subscriptions,
        plans,
        attendances,
        invoices,
        payments,
        dailyDabbas,
        extraMeals,
        mealRequests,
      },
    };

    const jsonPayload = JSON.stringify(backupData, null, 2);
    const payloadBytes = Buffer.byteLength(jsonPayload, 'utf8');

    // Upload to permanent Supabase Storage so backups survive Render ephemeral container restarts
    let remoteStorageUploaded = false;
    let remoteStoragePath = null;
    if (storageService.isConfigured && storageService.client) {
      try {
        const fileBuffer = Buffer.from(jsonPayload, 'utf8');
        const uploadRes = await storageService.uploadFile({
          bucket: storageService.buckets.DATABASE_BACKUPS || 'database-backups',
          filePath: `nightly/${fileName}`,
          fileBuffer,
          mimeType: 'application/json',
        });
        if (uploadRes?.path) {
          remoteStorageUploaded = true;
          remoteStoragePath = uploadRes.path;
          console.log('[Backup Service] Backup successfully persisted to permanent Supabase Storage:', fileName);
        }
      } catch (remoteErr) {
        if (process.env.NODE_ENV === 'production') {
          throw new Error(`Remote backup upload failed in production: ${remoteErr.message}`);
        }
        console.warn('[Backup Service] Remote storage upload warning (local backup preserved):', remoteErr.message);
      }
    } else if (process.env.NODE_ENV === 'production') {
      throw new Error('Supabase Storage must be configured for production database backups.');
    }

    let stats = { size: payloadBytes };
    if (process.env.NODE_ENV !== 'production') {
      fs.writeFileSync(filePath, jsonPayload, 'utf8');
      stats = fs.statSync(filePath);
    }

    // Prune older backups, keeping only the last MAX_BACKUPS (14)
    const existingFiles = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('backup-') && f.endsWith('.json'))
      .map((f) => ({
        name: f,
        path: path.join(BACKUP_DIR, f),
        time: fs.statSync(path.join(BACKUP_DIR, f)).mtime.getTime(),
      }))
      .sort((a, b) => b.time - a.time);

    if (existingFiles.length > MAX_BACKUPS) {
      const filesToDelete = existingFiles.slice(MAX_BACKUPS);
      for (const item of filesToDelete) {
        try {
          fs.unlinkSync(item.path);
        } catch (delErr) {
          console.warn('Failed to prune old backup file:', item.name, delErr);
        }
      }
    }

    // Log to audit log
    await prisma.auditLog.create({
      data: {
        action: 'DATABASE_BACKUP_SUCCESS',
        entity: 'SystemBackup',
        details: {
          fileName,
          sizeBytes: stats.size,
          counts: backupData.counts,
          triggeredBy,
          remoteStorageUploaded,
          remoteStoragePath,
        },
      },
    }).catch(() => null);

    return {
      success: true,
      fileName,
      sizeBytes: stats.size,
      recordCounts: backupData.counts,
      totalBackupsRetained: Math.min(existingFiles.length, MAX_BACKUPS),
      remoteStorageUploaded,
      remoteStoragePath,
      createdAt: now.toISOString(),
    };
  } catch (err) {
    console.error('[Backup Error]:', err);

    await prisma.auditLog.create({
      data: {
        action: 'DATABASE_BACKUP_FAILURE',
        entity: 'SystemBackup',
        details: {
          error: err.message,
          triggeredBy,
        },
      },
    }).catch(() => null);

    throw err;
  }
}
