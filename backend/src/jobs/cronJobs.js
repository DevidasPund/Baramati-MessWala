import cron from 'node-cron';
import prisma from '../config/db.js';
import { performDatabaseBackup } from '../utils/backupService.js';
import { generateDailyOwnerReminders } from '../services/reminderService.js';

let cronInitialized = false;

/**
 * Acquires a PostgreSQL transaction/session advisory lock so multiple Render instances
 * cannot run the same scheduled job concurrently.
 */
export const withAdvisoryLock = async (lockId, jobName, fn, db = prisma) => {
  let acquired = false;
  try {
    const rows = await db.$queryRaw`SELECT pg_try_advisory_lock(${lockId}) AS acquired;`;
    acquired = Boolean(rows?.[0]?.acquired);
    if (!acquired) {
      console.log(`[Cron Lock] Skipping ${jobName}: lock ${lockId} held by another instance.`);
      return { executed: false, skippedBecauseLocked: true };
    }
    const result = await fn();
    return { executed: true, skippedBecauseLocked: false, result };
  } finally {
    if (acquired) {
      await db.$queryRaw`SELECT pg_advisory_unlock(${lockId});`.catch(() => {});
    }
  }
};

export const runDailyRemindersJob = async ({ db = prisma, referenceDate = new Date() } = {}) => {
  return withAdvisoryLock(
    800001,
    'DailyWhatsAppReminders',
    async () => {
      console.log('[Cron Job: 08:00 AM IST] Preparing daily owner WhatsApp reminder list...');
      const summary = await generateDailyOwnerReminders({ db, referenceDate });
      console.log(
        `[Daily Reminders] Prepared ${summary.generatedCount} reminders (expiry3d=${summary.expiryCount}, paymentDue=${summary.paymentCount}, skippedDupes=${summary.skippedDuplicatesCount})`
      );
      return summary;
    },
    db
  );
};

// Backwards-compatible export alias
export const runExpiryRemindersJob = runDailyRemindersJob;

export const runAutoExpireJob = async () => {
  await withAdvisoryLock(800002, 'AutoExpire', async () => {
    console.log('[Cron Job: 00:05 AM IST] Marking past subscriptions as EXPIRED...');
    const now = new Date();

    const expiredSubs = await prisma.subscription.updateMany({
      where: {
        status: 'ACTIVE',
        endDate: { lt: now },
      },
      data: {
        status: 'EXPIRED',
      },
    });

    if (expiredSubs.count > 0) {
      console.log(`[Cron Job] Marked ${expiredSubs.count} expired subscriptions.`);
    }
  });
};

export const runNightlyBackupJob = async () => {
  await withAdvisoryLock(800003, 'NightlyBackup', async () => {
    console.log('[Cron Job: 02:00 AM IST] Executing automated database backup...');
    const backupResult = await performDatabaseBackup('NIGHTLY_CRON_0200_IST');
    console.log(`[Cron Job: 02:00 AM IST] Backup completed successfully: ${backupResult.fileName}`);
  });
};

export const initCronJobs = () => {
  if (cronInitialized) {
    console.log('[Cron Jobs] Already initialized in this process; skipping duplicate registration.');
    return;
  }

  if (process.env.ENABLE_CRON_JOBS === 'false') {
    console.log('[Cron Jobs] Disabled via ENABLE_CRON_JOBS=false.');
    return;
  }

  cronInitialized = true;
  console.log('[Cron Jobs] Initializing automated background schedulers (Asia/Kolkata)...');

  // 1. Daily morning job at 08:00 AM IST: Check expiring subscriptions and send deduplicated reminders
  cron.schedule(
    '0 8 * * *',
    async () => {
      try {
        await runExpiryRemindersJob();
      } catch (error) {
        console.error('[Cron Job Error - Expiry Reminders]:', error.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );

  // 2. Midnight job at 00:05 AM IST: Auto-expire past subscriptions (idempotent updateMany)
  cron.schedule(
    '5 0 * * *',
    async () => {
      try {
        await runAutoExpireJob();
      } catch (error) {
        console.error('[Cron Job Error - Auto Expire]:', error.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );

  // 3. Nightly Database Backup at 02:00 AM IST (keeps last 14 backups)
  cron.schedule(
    '0 2 * * *',
    async () => {
      try {
        await runNightlyBackupJob();
      } catch (err) {
        console.error('[Cron Job Error - Nightly Database Backup]:', err.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );
};
