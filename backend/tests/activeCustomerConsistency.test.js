import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from '../src/utils/timezone.js';

const addDaysIST = (dateKey, days) => {
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  d.setDate(d.getDate() + days);
  return getTodayIST(d);
};
import {
  ACTIVE_CUSTOMER_STATUSES,
  isCustomerActiveToday,
  countActiveCustomers,
  findActiveCustomersForBroadcast,
} from '../src/services/activeCustomerService.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanIds = [];
const createdMenuIds = [];

const authHeader = (token) => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
});

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdMenuIds.length > 0) {
    await prisma.notification.deleteMany({
      where: { customerId: { in: createdCustomerIds } },
    });
    await prisma.foodMenu.deleteMany({ where: { id: { in: createdMenuIds } } });
  }
  if (createdCustomerIds.length > 0) {
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanIds.length > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: createdPlanIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Unit: isCustomerActiveToday enforces status + IST subscription validity across all scenarios', () => {
  const today = getTodayIST();
  const yesterday = addDaysIST(today, -1);
  const tomorrow = addDaysIST(today, 1);

  const validSub = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(yesterday),
    endDate: getEndOfDayIST(tomorrow),
  };
  const boundaryTodaySub = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(today),
    endDate: getEndOfDayIST(today),
  };
  const expiredStatusSub = {
    status: 'EXPIRED',
    startDate: getStartOfDayIST(addDaysIST(today, -30)),
    endDate: getEndOfDayIST(yesterday),
  };
  const expiredDateActiveStatusSub = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(addDaysIST(today, -30)),
    endDate: getEndOfDayIST(yesterday),
  };
  const upcomingSub = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(tomorrow),
    endDate: getEndOfDayIST(addDaysIST(today, 30)),
  };

  assert.deepEqual(ACTIVE_CUSTOMER_STATUSES, ['ACTIVE', 'APPROVED']);

  // Eligible
  assert.equal(isCustomerActiveToday({ status: 'APPROVED', subscriptions: [validSub] }, today), true);
  assert.equal(isCustomerActiveToday({ status: 'ACTIVE', subscriptions: [validSub] }, today), true);
  assert.equal(isCustomerActiveToday({ status: 'APPROVED', subscriptions: [boundaryTodaySub] }, today), true);
  assert.equal(
    isCustomerActiveToday({ status: 'APPROVED', subscriptions: [expiredDateActiveStatusSub, validSub] }, today),
    true
  );

  // Ineligible
  assert.equal(isCustomerActiveToday({ status: 'APPROVED', subscriptions: [expiredStatusSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'ACTIVE', subscriptions: [expiredDateActiveStatusSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'APPROVED', subscriptions: [upcomingSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'APPROVED', subscriptions: [] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'PAUSED', subscriptions: [validSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'SUSPENDED', subscriptions: [validSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'REJECTED', subscriptions: [validSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'PENDING_APPROVAL', subscriptions: [validSub] }, today), false);
  assert.equal(isCustomerActiveToday({ status: 'INACTIVE', subscriptions: [validSub] }, today), false);
});

test('Integration: Dashboard KPI, Customer List Summary, Menu Ration Planner, and Broadcast use identical active-customer count', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const pwHash = await bcrypt.hash('TestPass@123', 10);
  const today = getTodayIST();
  const yesterday = addDaysIST(today, -1);
  const tomorrow = addDaysIST(today, 1);

  const adminUser = await prisma.user.create({
    data: {
      email: `act_cons_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  // Measure baseline counts before inserting synthetic records
  const [baseDashRes, baseCustRes, baseRationRes, baseActiveCount] = await Promise.all([
    fetch(`${baseUrl}/api/admin/dashboard-stats`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/customers?page=1&limit=10`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/admin/ration-planner?date=${today}`, { headers: authHeader(adminToken) }),
    countActiveCustomers(prisma, today),
  ]);
  const baseDash = await baseDashRes.json();
  const baseCust = await baseCustRes.json();
  const baseRation = await baseRationRes.json();

  assert.equal(baseDash.data.kpis.activeCustomers, baseActiveCount);
  assert.equal(baseCust.data.summary.activeCustomers, baseActiveCount);

  const plan = await prisma.subscriptionPlan.create({
    data: {
      code: `ACP_${suffix}`,
      name: `ACT_CONS_PLAN_${suffix}`,
      durationDays: 30,
      price: 3000,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
  });
  createdPlanIds.push(plan.id);

  // Use a far-future unique date for menu check OR today's menu slot?
  // Wait: FoodMenu has @@unique([date, mealType]), so create on a synthetic date or check existing today menu!
  const syntheticMenuDate = today;
  let menu = await prisma.foodMenu.findUnique({
    where: { unique_date_meal_menu: { date: syntheticMenuDate, mealType: 'BREAKFAST' } },
  });
  if (!menu) {
    menu = await prisma.foodMenu.create({
      data: {
        date: syntheticMenuDate,
        mealType: 'BREAKFAST',
        title: `ACT_CONS_MENU_${suffix}`,
        items: ['Poha', 'Tea'],
        isPublished: true,
      },
    });
    createdMenuIds.push(menu.id);
  }

  let phoneCounter = 9100000000 + Math.floor(Math.random() * 100000);
  const createSyntheticCustomer = async (tag, status, subConfigs) => {
    phoneCounter += 1;
    const phone = String(phoneCounter);
    const user = await prisma.user.create({
      data: {
        email: `act_${tag}_${suffix}@test.local`,
        passwordHash: pwHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    });
    createdUserIds.push(user.id);

    const customer = await prisma.customer.create({
      data: {
        userId: user.id,
        customerCode: `AC-${suffix}-${tag}`,
        qrToken: `QR-${suffix}-${tag}`,
        name: `ACT_CONS ${tag}`,
        phone,
        status,
      },
    });
    createdCustomerIds.push(customer.id);

    for (const subCfg of subConfigs) {
      await prisma.subscription.create({
        data: {
          customerId: customer.id,
          planId: plan.id,
          status: subCfg.status,
          startDate: subCfg.startDate,
          endDate: subCfg.endDate,
          amount: 3000,
        },
      });
    }
    return customer;
  };

  const validRange = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(yesterday),
    endDate: getEndOfDayIST(tomorrow),
  };
  const expiredRange = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(addDaysIST(today, -30)),
    endDate: getEndOfDayIST(yesterday),
  };
  const expiredStatusRange = {
    status: 'EXPIRED',
    startDate: getStartOfDayIST(addDaysIST(today, -30)),
    endDate: getEndOfDayIST(yesterday),
  };
  const upcomingRange = {
    status: 'ACTIVE',
    startDate: getStartOfDayIST(tomorrow),
    endDate: getEndOfDayIST(addDaysIST(today, 30)),
  };

  // 3 customers SHOULD be counted as active (each counted once):
  const cApprovedValid = await createSyntheticCustomer('APP_VAL', 'APPROVED', [validRange]);
  const cActiveValid = await createSyntheticCustomer('ACT_VAL', 'ACTIVE', [validRange]);
  const cMultiValid = await createSyntheticCustomer('MULTI', 'APPROVED', [validRange, validRange, expiredRange]);

  // 8 customers should NOT be counted as active:
  await createSyntheticCustomer('EXP_ST', 'APPROVED', [expiredStatusRange]);
  await createSyntheticCustomer('EXP_DT', 'ACTIVE', [expiredRange]);
  await createSyntheticCustomer('UPCOM', 'APPROVED', [upcomingRange]);
  await createSyntheticCustomer('NOSUB', 'APPROVED', []);
  await createSyntheticCustomer('PAUSE', 'PAUSED', [validRange]);
  await createSyntheticCustomer('SUSP', 'SUSPENDED', [validRange]);
  await createSyntheticCustomer('REJ', 'REJECTED', [validRange]);
  await createSyntheticCustomer('PEND', 'PENDING_APPROVAL', [validRange]);
  await createSyntheticCustomer('INACT', 'INACTIVE', [validRange]);

  // Verify Dashboard KPI, Customer List Summary, Ration Planner, and Broadcast recipients
  const [dashRes, custRes, rationRes, searchRes, broadcastList, broadcastApiRes] = await Promise.all([
    fetch(`${baseUrl}/api/admin/dashboard-stats`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/customers?page=1&limit=10`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/admin/ration-planner?date=${today}`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/customers?page=1&limit=2&search=ACT_CONS`, { headers: authHeader(adminToken) }),
    findActiveCustomersForBroadcast(prisma, today),
    fetch(`${baseUrl}/api/menu/${menu.id}/broadcast`, {
      method: 'POST',
      headers: authHeader(adminToken),
    }),
  ]);

  assert.equal(dashRes.status, 200);
  assert.equal(custRes.status, 200);
  assert.equal(rationRes.status, 200);
  assert.equal(searchRes.status, 200);
  assert.equal(broadcastApiRes.status, 200);

  const dash = await dashRes.json();
  const cust = await custRes.json();
  const ration = await rationRes.json();
  const search = await searchRes.json();
  const broadcastApi = await broadcastApiRes.json();

  const expectedActive = baseActiveCount + 3;

  assert.equal(dash.data.kpis.activeCustomers, expectedActive);
  assert.equal(cust.data.summary.activeCustomers, expectedActive);
  assert.equal(ration.data.lunch.activeSubscribers, baseRation.data.lunch.activeSubscribers + 3);
  assert.equal(ration.data.dinner.activeSubscribers, baseRation.data.dinner.activeSubscribers + 3);
  assert.equal(broadcastList.length, expectedActive);
  assert.equal(broadcastApi.message, `Menu broadcast queued to ${expectedActive} active members.`);

  // Verify exact synthetic active IDs in broadcast list (and no duplicates)
  const syntheticIdsInBroadcast = broadcastList
    .map((c) => c.id)
    .filter((id) => createdCustomerIds.includes(id));
  assert.deepEqual(
    syntheticIdsInBroadcast.sort(),
    [cApprovedValid.id, cActiveValid.id, cMultiValid.id].sort()
  );

  // Verify pagination and search still work properly
  assert.equal(search.data.customers.length, 2);
  assert.equal(search.data.pagination.total, 12);
  assert.equal(search.data.summary.activeCustomers, expectedActive);

  // Verify original scenario: expiring the single APPROVED+valid customer reduces active count by 1
  await prisma.subscription.updateMany({
    where: { customerId: cApprovedValid.id },
    data: { status: 'EXPIRED', endDate: getEndOfDayIST(yesterday) },
  });
  const afterExpireCount = await countActiveCustomers(prisma, today);
  assert.equal(afterExpireCount, expectedActive - 1);
});
