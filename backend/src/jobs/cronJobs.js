import cron from 'node-cron';
import prisma from '../config/db.js';
import { performDatabaseBackup } from '../utils/backupService.js';
import { getTodayIST } from '../utils/timezone.js';
import {
  runSubscriptionExpiryReminders,
  sendNightlyOwnerSummary,
} from '../services/ownerAutomation.service.js';

let cronInitialized = false;

/**
 * Acquires a PostgreSQL session advisory lock so multiple backend instances
 * cannot execute the same scheduled job concurrently.
 */
const withAdvisoryLock = async (lockId, jobName, fn) => {
  let acquired = false;
  try {
    const rows = await prisma.$queryRaw`SELECT pg_try_advisory_lock(${lockId}) AS acquired;`;
    acquired = Boolean(rows?.[0]?.acquired);
    if (!acquired) {
      console.log(`[Cron Lock] Skipping ${jobName}: lock ${lockId} held by another instance.`);
      return { skippedLock: true };
    }
    return await fn();
  } finally {
    if (acquired) {
      await prisma.$queryRaw`SELECT pg_advisory_unlock(${lockId});`.catch(() => {});
    }
  }
};

export const runExpiryRemindersJob = async (options = {}) => {
  return withAdvisoryLock(800001, 'ExpiryReminders', async () => {
    console.log('[Cron Job: 08:00 AM IST] Running subscription expiry reminders (3d & 1d IST)...');
    const summary = await runSubscriptionExpiryReminders({
      baseDateKey: options.baseDateKey || getTodayIST(),
      targetDays: options.targetDays || [3, 1],
    });
    console.log(
      `[Cron Job: 08:00 AM IST] Expiry reminders checked=${summary.checked}, 3d=${summary.sent3Day}, 1d=${summary.sent1Day}, skipped=${summary.skippedDuplicate}`
    );
    return summary;
  });
};

export const runAutoExpireJob = async () => {
  return withAdvisoryLock(800002, 'AutoExpire', async () => {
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
    return { expiredCount: expiredSubs.count };
  });
};

export const runNightlySummaryJob = async (options = {}) => {
  return withAdvisoryLock(800004, 'NightlyOwnerSummary', async () => {
    console.log('[Cron Job: 21:30 IST] Generating and delivering nightly owner summary...');
    const result = await sendNightlyOwnerSummary({
      targetDateStr: options.targetDateStr || getTodayIST(),
      force: Boolean(options.force),
    });
    console.log(
      `[Cron Job: 21:30 IST] Nightly summary ${result.skipped ? 'skipped (already sent)' : `delivered via ${result.channel}`}`
    );
    return result;
  });
};

export const runNightlyBackupJob = async () => {
  return withAdvisoryLock(800003, 'NightlyBackup', async () => {
    console.log('[Cron Job: 02:00 AM IST] Executing automated database backup...');
    const backupResult = await performDatabaseBackup('NIGHTLY_CRON_0200_IST');
    console.log(`[Cron Job: 02:00 AM IST] Backup completed successfully: ${backupResult.fileName}`);
    return backupResult;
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

  // 1. Auto-expire past subscriptions at 00:05 IST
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

  // 2. Nightly Database Backup at 02:00 IST (validates archive, keeps newest 14, alerts on failure)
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

  // 3. Subscription expiry reminders (3d & 1d ahead) at 08:00 IST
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

  // 4. Nightly owner operations summary at 21:30 IST
  cron.schedule(
    '30 21 * * *',
    async () => {
      try {
        await runNightlySummaryJob();
      } catch (error) {
        console.error('[Cron Job Error - Nightly Owner Summary]:', error.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );
};
