import fs from 'fs';
import path from 'path';
import prisma from '../config/db.js';
import { TIMEZONE_IST } from './timezone.js';
import { storageService } from '../integrations/storage.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { emailService } from '../integrations/emailService.js';
import { getBusinessConfig } from './businessConfig.js';

export const DEFAULT_MAX_BACKUPS = 14;

export const getBackupDirectory = () =>
  path.resolve(process.env.BACKUP_DIR || 'backend/backups');

/**
 * Validates a backup file according to its actual format (.dump PostgreSQL custom archive or .json).
 * Never attempts JSON.parse on a binary PostgreSQL .dump archive.
 */
export const validateBackupFile = (filePath) => {
  if (!filePath || !fs.existsSync(filePath)) {
    return { valid: false, reason: 'Backup file does not exist on disk.', format: 'unknown', sizeBytes: 0 };
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size <= 0) {
    return { valid: false, reason: 'Backup file is empty (0 bytes).', format: 'unknown', sizeBytes: stat.size || 0 };
  }

  const lower = filePath.toLowerCase();
  if (lower.endsWith('.dump')) {
    // Verify PostgreSQL custom archive magic header "PGDMP"
    const fd = fs.openSync(filePath, 'r');
    try {
      const headerBuf = Buffer.alloc(5);
      const bytesRead = fs.readSync(fd, headerBuf, 0, 5, 0);
      if (bytesRead < 5 || headerBuf.toString('ascii') !== 'PGDMP') {
        return {
          valid: false,
          reason: 'Invalid PostgreSQL custom .dump archive header (missing PGDMP signature).',
          format: 'pg_dump',
          sizeBytes: stat.size,
        };
      }
      return { valid: true, format: 'pg_dump', sizeBytes: stat.size };
    } finally {
      fs.closeSync(fd);
    }
  }

  // JSON format validation
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.data || !parsed.counts) {
      return {
        valid: false,
        reason: 'Backup JSON is missing required "data" or "counts" properties.',
        format: 'json',
        sizeBytes: stat.size,
      };
    }
    return { valid: true, format: 'json', sizeBytes: stat.size };
  } catch (err) {
    return {
      valid: false,
      reason: `Backup JSON validation failed: ${err.message}`,
      format: 'json',
      sizeBytes: stat.size,
    };
  }
};

/**
 * Retains the newest N valid backup files in the target directory.
 * Never deletes any older backup unless at least 1 valid newest backup exists.
 */
export const pruneOldLocalBackups = (backupDir = getBackupDirectory(), maxBackups = DEFAULT_MAX_BACKUPS) => {
  if (!fs.existsSync(backupDir)) {
    return { totalScanned: 0, validCount: 0, deleted: [] };
  }

  const candidates = fs
    .readdirSync(backupDir)
    .filter((f) => /^backup-.*\.(json|dump)$/i.test(f))
    .map((name) => {
      const fullPath = path.join(backupDir, name);
      const stat = fs.statSync(fullPath);
      const validation = validateBackupFile(fullPath);
      return {
        name,
        path: fullPath,
        mtimeMs: stat.mtimeMs,
        sizeBytes: stat.size,
        ...validation,
      };
    })
    .sort((a, b) => {
      if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
      return b.name.localeCompare(a.name);
    });

  const validBackups = candidates.filter((item) => item.valid);
  // Safety guarantee: do not delete any older backups if newest backup is not valid
  if (validBackups.length === 0) {
    return { totalScanned: candidates.length, validCount: 0, deleted: [] };
  }

  const toDelete = validBackups.slice(maxBackups);
  const deleted = [];
  for (const item of toDelete) {
    try {
      fs.unlinkSync(item.path);
      deleted.push(item.name);
    } catch (delErr) {
      console.warn('[Backup Service] Failed to prune old backup file:', item.name, delErr.message);
    }
  }

  return {
    totalScanned: candidates.length,
    validCount: Math.min(validBackups.length, maxBackups),
    deleted,
  };
};

/**
 * Retains the newest 14 remote backups in Supabase Storage (`database-backups/nightly/`).
 */
export const pruneRemoteBackups = async (maxBackups = DEFAULT_MAX_BACKUPS) => {
  if (!storageService.isConfigured || !storageService.client) {
    return { remoteConfigured: false, deleted: [] };
  }

  const bucket = storageService.buckets.DATABASE_BACKUPS || 'database-backups';
  const files = await storageService.listFiles(bucket, 'nightly');
  const backupObjects = files
    .filter((f) => f?.name && /^backup-.*\.(json|dump)$/i.test(f.name))
    .sort((a, b) => {
      const aTime = new Date(a.created_at || 0).getTime();
      const bTime = new Date(b.created_at || 0).getTime();
      if (bTime !== aTime) return bTime - aTime;
      return b.name.localeCompare(a.name);
    });

  if (backupObjects.length <= maxBackups) {
    return { remoteConfigured: true, retained: backupObjects.length, deleted: [] };
  }

  const removePaths = backupObjects.slice(maxBackups).map((f) => `nightly/${f.name}`);
  await storageService.removeFiles(bucket, removePaths);
  return {
    remoteConfigured: true,
    retained: maxBackups,
    deleted: removePaths,
  };
};

/**
 * Alerts the owner via WhatsApp -> Email -> safe log whenever backup creation or validation fails.
 */
export const notifyOwnerBackupFailure = async ({
  errorMessage,
  triggeredBy = 'SYSTEM_CRON',
  fileName = null,
}) => {
  const safeReason = String(errorMessage || 'Unknown backup error').slice(0, 300);
  const alertText = [
    '🚨 *MessMate Backup Alert*',
    `Status: FAILED`,
    `Triggered By: ${triggeredBy}`,
    fileName ? `File: ${fileName}` : null,
    `Reason: ${safeReason}`,
    'Existing valid backups were preserved (no files deleted).',
  ]
    .filter(Boolean)
    .join('\n');

  let channelUsed = 'LOG';
  try {
    const config = await getBusinessConfig();
    const ownerPhone = config?.ownerPhone;
    const ownerEmail = process.env.OWNER_EMAIL || null;

    if (whatsappService.isEnabled && ownerPhone) {
      const waRes = await whatsappService.sendDirectText({
        phone: ownerPhone,
        message: alertText,
        label: 'BACKUP_FAILURE_ALERT',
      });
      if (waRes.status === 'SENT') channelUsed = 'WHATSAPP';
    }

    if (channelUsed === 'LOG' && emailService.isEnabled && ownerEmail) {
      const mailRes = await emailService.sendEmail({
        to: ownerEmail,
        subject: '🚨 MessMate Database Backup Failure Alert',
        text: alertText,
        html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${alertText}</pre>`,
      });
      if (mailRes.status === 'SENT') channelUsed = 'EMAIL';
    }
  } catch (alertErr) {
    console.error('[Backup Failure Alert Delivery Error]:', alertErr.message);
  }

  console.error(`[BACKUP FAILURE ALERT - ${channelUsed}]`, alertText);

  await prisma.auditLog
    .create({
      data: {
        action: 'DATABASE_BACKUP_FAILURE',
        entity: 'SystemBackup',
        details: {
          error: safeReason,
          fileName,
          triggeredBy,
          alertChannel: channelUsed,
        },
      },
    })
    .catch(() => null);

  return { alerted: true, channel: channelUsed };
};

/**
 * Perform a database backup of all core tables, validate the archive BEFORE pruning,
 * keep the latest 14 valid backups locally & remotely, and alert on failure.
 */
export async function performDatabaseBackup(triggeredBy = 'SYSTEM_CRON', options = {}) {
  const backupDir = options.backupDir ? path.resolve(options.backupDir) : getBackupDirectory();
  const maxBackups = options.maxBackups || DEFAULT_MAX_BACKUPS;
  let fileName = null;

  try {
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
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
    })
      .format(now)
      .replace(/:/g, '-');

    fileName = `backup-${istDateStr}_${istTimeStr}.json`;
    const filePath = path.join(backupDir, fileName);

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
      version: '2.1.0',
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

    // Write & strictly validate new local file BEFORE uploading or pruning older backups
    fs.writeFileSync(filePath, jsonPayload, 'utf8');
    const validation = validateBackupFile(filePath);
    if (!validation.valid) {
      throw new Error(`New backup validation failed: ${validation.reason}`);
    }

    // Upload to permanent Supabase Storage so backups survive Render container restarts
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
          console.log('[Backup Service] Backup persisted to Supabase Storage:', fileName);
          await pruneRemoteBackups(maxBackups);
        }
      } catch (remoteErr) {
        if (process.env.NODE_ENV === 'production') {
          throw new Error(`Remote backup upload failed in production: ${remoteErr.message}`);
        }
        console.warn('[Backup Service] Remote upload warning (local valid backup preserved):', remoteErr.message);
      }
    } else if (process.env.NODE_ENV === 'production') {
      throw new Error('Supabase Storage must be configured for production database backups.');
    }

    // Prune older local backups ONLY AFTER new backup is confirmed valid (retains newest 14)
    const pruneSummary = pruneOldLocalBackups(backupDir, maxBackups);

    await prisma.auditLog
      .create({
        data: {
          action: 'DATABASE_BACKUP_SUCCESS',
          entity: 'SystemBackup',
          details: {
            fileName,
            format: validation.format,
            sizeBytes: validation.sizeBytes || payloadBytes,
            counts: backupData.counts,
            triggeredBy,
            remoteStorageUploaded,
            remoteStoragePath,
            totalBackupsRetained: pruneSummary.validCount,
            prunedCount: pruneSummary.deleted.length,
          },
        },
      })
      .catch(() => null);

    return {
      success: true,
      fileName,
      format: validation.format,
      sizeBytes: validation.sizeBytes || payloadBytes,
      recordCounts: backupData.counts,
      totalBackupsRetained: pruneSummary.validCount,
      remoteStorageUploaded,
      remoteStoragePath,
      createdAt: now.toISOString(),
    };
  } catch (err) {
    console.error('[Backup Error]:', err.message);
    await notifyOwnerBackupFailure({
      errorMessage: err.message,
      triggeredBy,
      fileName,
    });
    throw err;
  }
}

/**
 * Inspect local backup files + latest AuditLog entries for GET /api/admin/backup-status.
 */
export async function getBackupStatusReport(backupDir = getBackupDirectory()) {
  const [recentLogs, businessConfig] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        action: { in: ['DATABASE_BACKUP_SUCCESS', 'DATABASE_BACKUP_FAILURE'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        action: true,
        details: true,
        createdAt: true,
      },
    }),
    getBusinessConfig(),
  ]);

  let localFiles = [];
  if (fs.existsSync(backupDir)) {
    localFiles = fs
      .readdirSync(backupDir)
      .filter((f) => /\.(json|dump)$/i.test(f))
      .map((name) => {
        const fullPath = path.join(backupDir, name);
        const stat = fs.statSync(fullPath);
        const validation = validateBackupFile(fullPath);
        return {
          fileName: name,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          format: validation.format,
          valid: validation.valid,
          reason: validation.reason || null,
        };
      })
      .sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());
  }

  const latestLog = recentLogs[0] || null;
  const latestLocal = localFiles[0] || null;
  const validLocalCount = localFiles.filter((f) => f.valid).length;

  return {
    retentionLimit: DEFAULT_MAX_BACKUPS,
    scheduleIST: '02:00 Asia/Kolkata',
    remoteConfigured: Boolean(storageService.isConfigured && storageService.client),
    ownerAlertPhoneConfigured: Boolean(businessConfig?.ownerPhone),
    totalLocalFiles: localFiles.length,
    validLocalFiles: validLocalCount,
    lastResult: latestLog
      ? latestLog.action === 'DATABASE_BACKUP_SUCCESS'
        ? 'SUCCESS'
        : 'FAILED'
      : latestLocal
      ? latestLocal.valid
        ? 'SUCCESS'
        : 'FAILED'
      : 'UNKNOWN',
    lastBackupAt: latestLog?.createdAt || latestLocal?.modifiedAt || null,
    lastFileName: latestLog?.details?.fileName || latestLocal?.fileName || null,
    lastSizeBytes: Number(latestLog?.details?.sizeBytes ?? latestLocal?.sizeBytes ?? 0),
    lastError: latestLog?.action === 'DATABASE_BACKUP_FAILURE' ? latestLog?.details?.error || null : null,
    localBackups: localFiles.slice(0, DEFAULT_MAX_BACKUPS),
    recentHistory: recentLogs,
  };
}
