import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  readDashboardCache,
  writeDashboardCache,
  clearDashboardCache,
  DASHBOARD_STALE_TIME_MS,
  DASHBOARD_MAX_AGE_MS,
} from '../src/services/dashboardCache.js';
import {
  formatCurrencyOrUnavailable,
  formatCountOrUnavailable,
  computeCollectionRatePercent,
} from '../src/utils/dashboardMetrics.js';

const readFrontend = (relPath) =>
  fs.readFileSync(path.join(process.cwd(), 'frontend', relPath), 'utf8');

test('Phase 5 dashboardCache: first visit, valid cache, stale-while-revalidate, expiry, and role/user isolation', () => {
  clearDashboardCache();

  const adminUser = { id: 'usr-admin-1', role: 'ADMIN' };
  const staffUser = { id: 'usr-staff-1', role: 'STAFF' };
  const customerA = { id: 'usr-cust-1', role: 'CUSTOMER' };
  const customerB = { id: 'usr-cust-2', role: 'CUSTOMER' };

  // 1. First visit with no cache
  assert.equal(readDashboardCache({ user: customerA, key: 'customer_dashboard', token: 'tok-a' }), null);

  // 2. Write & returning visit within staleTimeMs
  const t0 = 1_700_000_000_000;
  writeDashboardCache({
    user: customerA,
    key: 'customer_dashboard',
    token: 'tok-a',
    now: t0,
    data: { balance: { availableBalance: 3220 } },
  });

  const freshHit = readDashboardCache({
    user: customerA,
    key: 'customer_dashboard',
    token: 'tok-a',
    now: t0 + 5_000,
  });
  assert.ok(freshHit);
  assert.equal(freshHit.isStale, false);
  assert.equal(freshHit.data.balance.availableBalance, 3220);

  // 3. Stale-while-revalidate (past staleTimeMs, before maxAgeMs)
  const staleHit = readDashboardCache({
    user: customerA,
    key: 'customer_dashboard',
    token: 'tok-a',
    now: t0 + DASHBOARD_STALE_TIME_MS + 1_000,
  });
  assert.ok(staleHit);
  assert.equal(staleHit.isStale, true);

  // 4. Separate cache entries for different roles and different users in same role
  writeDashboardCache({ user: adminUser, key: 'admin_dashboard', token: 'tok-admin', now: t0, data: { kpis: { totalCustomers: 12 } } });
  writeDashboardCache({ user: staffUser, key: 'staff_dashboard', token: 'tok-staff', now: t0, data: { todayAttendance: { total: 4 } } });
  writeDashboardCache({ user: customerB, key: 'customer_dashboard', token: 'tok-b', now: t0, data: { balance: { availableBalance: 500 } } });

  assert.equal(readDashboardCache({ user: customerB, key: 'customer_dashboard', token: 'tok-b', now: t0 })?.data?.balance?.availableBalance, 500);
  assert.equal(readDashboardCache({ user: customerA, key: 'customer_dashboard', token: 'tok-a', now: t0 })?.data?.balance?.availableBalance, 3220);
  // Customer cannot read Admin's key even if key name matches
  assert.equal(readDashboardCache({ user: customerA, key: 'admin_dashboard', token: 'tok-a', now: t0 }), null);

  // 5. Expired cache past maxAgeMs returns null
  const expiredHit = readDashboardCache({
    user: customerA,
    key: 'customer_dashboard',
    token: 'tok-a',
    now: t0 + DASHBOARD_MAX_AGE_MS + 1_000,
  });
  assert.equal(expiredHit, null);

  // 6. Logout / session expiry clears all entries
  clearDashboardCache();
  assert.equal(readDashboardCache({ user: adminUser, key: 'admin_dashboard', token: 'tok-admin', now: t0 }), null);
  assert.equal(readDashboardCache({ user: staffUser, key: 'staff_dashboard', token: 'tok-staff', now: t0 }), null);
});

test('Phase 5 dashboardMetrics: distinguishes missing/unavailable data from genuine zero and never fakes 100%', () => {
  assert.equal(formatCurrencyOrUnavailable(undefined), '—');
  assert.equal(formatCurrencyOrUnavailable(null), '—');
  assert.equal(formatCurrencyOrUnavailable(Number.NaN), '—');
  assert.equal(formatCurrencyOrUnavailable(0), '₹0');
  assert.equal(formatCurrencyOrUnavailable(18550), '₹18,550');

  assert.equal(formatCountOrUnavailable(undefined), '—');
  assert.equal(formatCountOrUnavailable(null), '—');
  assert.equal(formatCountOrUnavailable(0), '0');
  assert.equal(formatCountOrUnavailable(42), '42');

  // Zero denominator or missing values -> null (rendered as "—", never 100%)
  assert.equal(computeCollectionRatePercent(0, 0), null);
  assert.equal(computeCollectionRatePercent(null, 500), null);
  assert.equal(computeCollectionRatePercent(500, undefined), null);
  assert.equal(computeCollectionRatePercent(0, 1000), 0);
  assert.equal(computeCollectionRatePercent(500, 500), 50);
  assert.equal(computeCollectionRatePercent(1000, 0), 100);
});

test('Phase 5 dashboards and AuthContext wire SWR cache, Updating tag, refresh failure retention, and cleanup', () => {
  const adminSrc = readFrontend('src/pages/admin/AdminDashboardPage.jsx');
  const customerSrc = readFrontend('src/pages/customer/CustomerDashboardPage.jsx');
  const staffSrc = readFrontend('src/pages/staff/StaffDashboardPage.jsx');
  const primitivesSrc = readFrontend('src/components/common/StatePrimitives.jsx');
  const authSrc = readFrontend('src/context/AuthContext.jsx');
  const apiSrc = readFrontend('src/services/api.js');

  assert.match(primitivesSrc, /अपडेट होत आहे · Updating…/);
  assert.match(primitivesSrc, /CachedRefreshWarning/);

  for (const src of [adminSrc, customerSrc, staffSrc]) {
    assert.match(src, /readDashboardCache/);
    assert.match(src, /writeDashboardCache/);
    assert.match(src, /DashboardUpdatingTag/);
    assert.match(src, /CachedRefreshWarning/);
  }

  assert.match(adminSrc, /Promise\.all/);
  assert.match(adminSrc, /requestInFlightRef/);
  assert.match(adminSrc, /computeCollectionRatePercent/);
  assert.match(adminSrc, /kpis\?\.monthlyCollection/);
  assert.match(adminSrc, /kpis\.todayCollection/);
  const monthlyRevenueBlock = adminSrc.slice(
    adminSrc.indexOf('const monthlyRevenue'),
    adminSrc.indexOf('const totalPendingAmount')
  );
  assert.equal(/paymentsList/.test(monthlyRevenueBlock), false, 'monthlyRevenue must not fall back to page-1 paymentsList');
  assert.match(customerSrc, /Promise\.all/);
  assert.match(customerSrc, /requestInFlightRef/);
  assert.match(staffSrc, /inFlightRef/);
  assert.match(staffSrc, /formatCountOrUnavailable/);

  assert.match(authSrc, /clearDashboardCache\(\)/);
  assert.match(apiSrc, /clearDashboardCache\(\)/);
});
