import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  executeDedupedGet,
  invalidateCacheForMutation,
  clearApiCache,
  resolveStaticCacheTtl,
} from '../src/services/apiCache.js';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Phase 5: PaymentManagementPage and PaymentsPage avoid fake ₹0 on loading/error and provide retry', () => {
  const pmSrc = read('frontend/src/pages/admin/PaymentManagementPage.jsx');
  const pSrc = read('frontend/src/pages/admin/PaymentsPage.jsx');
  const dashSrc = read('frontend/src/pages/admin/AdminDashboardPage.jsx');

  // PaymentManagementPage must initialize stats to null (never 0) and gate KPI rendering
  assert.match(pmSrc, /useState\(null\)/);
  assert.match(pmSrc, /loading && !stats && !accessDeniedMessage/);
  assert.match(pmSrc, /loadError && !stats && !accessDeniedMessage/);
  assert.match(pmSrc, /<ErrorState[\s\S]*onRetry=\{\(\) => fetchData\(true\)\}/);
  assert.match(pmSrc, /Promise\.allSettled/);

  // PaymentsPage must show skeleton and ErrorState with retry on API failure
  assert.match(pSrc, /<PaymentsSkeleton\s*\/>/);
  assert.match(pSrc, /<ErrorState[\s\S]*onRetry=\{\(\) => fetchPayments\(true\)\}/);

  // AdminDashboardPage preserves loading skeleton & ErrorState
  assert.match(dashSrc, /if \(loading && !stats\)/);
  assert.match(dashSrc, /if \(error && !stats\)/);
});

test('Phase 5: apiCache deduplicates concurrent GETs, caches static data, and invalidates on mutation', async () => {
  clearApiCache();

  // 1. Concurrent identical GETs only invoke fetcher once
  let dynamicCalls = 0;
  const fetcherDynamic = async () => {
    dynamicCalls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { data: { totalCollected: 24700 } };
  };

  const [a, b] = await Promise.all([
    executeDedupedGet({ url: '/payments/stats', token: 'tok-user-1', fetcher: fetcherDynamic }),
    executeDedupedGet({ url: '/payments/stats', token: 'tok-user-1', fetcher: fetcherDynamic }),
  ]);
  assert.equal(dynamicCalls, 1);
  assert.equal(a.data.totalCollected, 24700);
  assert.equal(b.data.totalCollected, 24700);

  // Sequential call to dynamic endpoint must NOT use stale TTL cache
  assert.equal(resolveStaticCacheTtl('/payments/stats'), 0);
  await executeDedupedGet({ url: '/payments/stats', token: 'tok-user-1', fetcher: fetcherDynamic });
  assert.equal(dynamicCalls, 2);

  // 2. Static endpoint (/subscriptions/plans) caches within TTL, respects forceRefresh & mutation invalidation
  let planCalls = 0;
  const fetcherPlans = async () => {
    planCalls += 1;
    return { data: { plans: [{ id: 'p1' }] } };
  };

  await executeDedupedGet({ url: '/subscriptions/plans', token: 'tok-user-1', fetcher: fetcherPlans });
  await executeDedupedGet({ url: '/subscriptions/plans', token: 'tok-user-1', fetcher: fetcherPlans });
  assert.equal(planCalls, 1);

  // forceRefresh bypasses cache
  await executeDedupedGet({ url: '/subscriptions/plans', config: { forceRefresh: true }, token: 'tok-user-1', fetcher: fetcherPlans });
  assert.equal(planCalls, 2);

  // Mutation invalidates static cache
  invalidateCacheForMutation('/subscriptions/plans/p1');
  await executeDedupedGet({ url: '/subscriptions/plans', token: 'tok-user-1', fetcher: fetcherPlans });
  assert.equal(planCalls, 3);

  // Different token / account does not share cached entry
  await executeDedupedGet({ url: '/subscriptions/plans', token: 'tok-user-2', fetcher: fetcherPlans });
  assert.equal(planCalls, 4);

  // clearApiCache wipes all entries (e.g. logout)
  clearApiCache();
  await executeDedupedGet({ url: '/subscriptions/plans', token: 'tok-user-1', fetcher: fetcherPlans });
  assert.equal(planCalls, 5);
});

test('Phase 5: api.js never caches POST/PUT/PATCH/DELETE and AuthContext clears cache on login/logout', () => {
  const apiSrc = read('frontend/src/services/api.js');
  const authSrc = read('frontend/src/context/AuthContext.jsx');

  assert.match(apiSrc, /api\.get\s*=\s*\([^)]*\)\s*=>[\s\S]*?executeDedupedGet/);
  assert.match(apiSrc, /api\.post\s*=\s*\([^)]*\)\s*=>[\s\S]*?rawPost[\s\S]*?invalidateCacheForMutation/);
  assert.match(apiSrc, /api\.put\s*=\s*\([^)]*\)\s*=>[\s\S]*?rawPut[\s\S]*?invalidateCacheForMutation/);
  assert.match(apiSrc, /api\.patch\s*=\s*\([^)]*\)\s*=>[\s\S]*?rawPatch[\s\S]*?invalidateCacheForMutation/);
  assert.match(apiSrc, /api\.delete\s*=\s*\([^)]*\)\s*=>[\s\S]*?rawDelete[\s\S]*?invalidateCacheForMutation/);
  assert.match(apiSrc, /clearApiCache\(\)/);
  assert.match(authSrc, /clearApiCache\(\)/);
});
