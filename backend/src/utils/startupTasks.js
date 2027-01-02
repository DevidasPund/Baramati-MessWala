/**
 * Runs optional non-blocking startup tasks after the HTTP server is already listening,
 * ensuring /health remains available even if storage, DB, or plan sync fail.
 */
export const runNonBlockingStartupTasks = async ({
  initBuckets,
  ensureCanonicalTwoPlans,
  initCronJobs,
}) => {
  await Promise.allSettled([
    Promise.resolve()
      .then(() => initBuckets?.())
      .catch((err) => {
        console.warn('[Storage Service] Bucket initialization warning:', err?.message || err);
      }),
    Promise.resolve()
      .then(() => ensureCanonicalTwoPlans?.({ forceUpdate: true }))
      .catch((err) => {
        console.warn('[Plans Sync] Subscription plans sync warning:', err?.message || err);
      }),
  ]);

  try {
    initCronJobs?.();
  } catch (err) {
    console.warn('[Cron Jobs] Initialization warning:', err?.message || err);
  }
};
