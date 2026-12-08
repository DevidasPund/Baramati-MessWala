import cron from 'node-cron';
import prisma from '../config/db.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { performDatabaseBackup } from '../utils/backupService.js';
import { getStartOfDayIST } from '../utils/timezone.js';

let cronInitialized = false;

/**
 * Acquires a PostgreSQL transaction/session advisory lock so multiple Render instances
 * cannot run the same scheduled job concurrently.
 */
const withAdvisoryLock = async (lockId, jobName, fn) => {
  let acquired = false;
  try {
    const rows = await prisma.$queryRaw`SELECT pg_try_advisory_lock(${lockId}) AS acquired;`;
    acquired = Boolean(rows?.[0]?.acquired);
    if (!acquired) {
      console.log(`[Cron Lock] Skipping ${jobName}: lock ${lockId} held by another instance.`);
      return;
    }
    await fn();
  } finally {
    if (acquired) {
      await prisma.$queryRaw`SELECT pg_advisory_unlock(${lockId});`.catch(() => {});
    }
  }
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
        await withAdvisoryLock(800001, 'ExpiryReminders', async () => {
          console.log('[Cron Job: 08:00 AM IST] Checking subscriptions for expiry reminders...');
          const settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
          const reminderDays = (settings?.expiryReminderDays || '7,3,1')
            .split(',')
            .map((d) => parseInt(d.trim(), 10))
            .filter(Boolean);

          const now = new Date();
          now.setHours(0, 0, 0, 0);
          const todayStartIST = getStartOfDayIST();

          const activeSubscriptions = await prisma.subscription.findMany({
            where: { status: 'ACTIVE' },
            include: { customer: true, plan: true },
          });

          for (const sub of activeSubscriptions) {
            const endDate = new Date(sub.endDate);
            endDate.setHours(0, 0, 0, 0);

            const diffTime = endDate.getTime() - now.getTime();
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (reminderDays.includes(diffDays)) {
              const templateType = diffDays === 1 ? 'RENEWAL_REMINDER' : 'EXPIRY_REMINDER';

              const alreadySentToday = await prisma.notification.findFirst({
                where: {
                  customerId: sub.customerId,
                  type: templateType,
                  createdAt: { gte: todayStartIST },
                },
                select: { id: true },
              });

              if (alreadySentToday) {
                continue;
              }

              console.log(`[Expiry Alert] Customer ${sub.customer.name} has ${diffDays} day(s) left on plan ${sub.plan.name}`);

              await whatsappService.sendNotification({
                customerId: sub.customerId,
                phone: sub.customer.phone,
                templateType,
                data: {
                  customerName: sub.customer.name,
                  planName: sub.plan.name,
                  endDate: endDate.toLocaleDateString(),
                  daysLeft: diffDays,
                },
              });
            }
          }
        });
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
        await withAdvisoryLock(800003, 'NightlyBackup', async () => {
          console.log('[Cron Job: 02:00 AM IST] Executing automated database backup...');
          const backupResult = await performDatabaseBackup('NIGHTLY_CRON_0200_IST');
          console.log(`[Cron Job: 02:00 AM IST] Backup completed successfully: ${backupResult.fileName}`);
        });
      } catch (err) {
        console.error('[Cron Job Error - Nightly Database Backup]:', err.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );
};
