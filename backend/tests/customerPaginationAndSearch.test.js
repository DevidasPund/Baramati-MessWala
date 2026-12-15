import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import net from 'net';

import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import {
  queryAdminCustomers,
  queryStaffCustomers,
  parseAdminCustomerQuery,
  CustomerQueryValidationError,
} from '../src/services/customerSearchService.js';

function dispatchRequest(appInstance, { method = 'GET', url = '/', headers = {}, body = null }) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {};
    for (const [k, v] of Object.entries(headers)) {
      req.headers[k.toLowerCase()] = v;
    }

    const payload = body ? (typeof body === 'object' ? JSON.stringify(body) : String(body)) : null;
    if (payload) {
      req.headers['content-type'] = req.headers['content-type'] || 'application/json';
      req.headers['content-length'] = String(Buffer.byteLength(payload));
    }

    req.ip = '127.0.0.1';
    req.connection = socket;

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    let resBody = '';
    res.write = (chunk) => {
      if (chunk) resBody += chunk.toString();
      return true;
    };
    res.end = (chunk) => {
      if (chunk) resBody += chunk.toString();
      let parsed = {};
      try {
        parsed = JSON.parse(resBody);
      } catch {
        parsed = resBody;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        json: async () => parsed,
        text: async () => resBody,
      });
    };

    appInstance(req, res);
    if (payload) req.push(Buffer.from(payload));
    req.push(null);
  });
}

function projectSelect(record, select) {
  if (!select) return { ...record };
  const out = {};
  for (const [key, spec] of Object.entries(select)) {
    if (spec === true) {
      out[key] = record[key];
    } else if (spec && typeof spec === 'object') {
      if (key === 'subscriptions') {
        const list = Array.isArray(record.subscriptions) ? record.subscriptions : [];
        const filtered = spec.where?.status
          ? list.filter((s) => s.status === spec.where.status)
          : list;
        const limited = typeof spec.take === 'number' ? filtered.slice(0, spec.take) : filtered;
        out[key] = limited.map((item) => projectSelect(item, spec.select));
      } else if (key === 'invoices') {
        const list = Array.isArray(record.invoices) ? record.invoices : [];
        const filtered = list.filter((inv) => {
          if (spec.where?.status?.in && !spec.where.status.in.includes(inv.status)) return false;
          if (spec.where?.balanceDue?.gt !== undefined && !(Number(inv.balanceDue) > spec.where.balanceDue.gt)) {
            return false;
          }
          return true;
        });
        out[key] = filtered.map((item) => projectSelect(item, spec.select));
      } else if (key === 'plan') {
        out[key] = record.plan ? projectSelect(record.plan, spec.select) : null;
      }
    }
  }
  return out;
}

function matchesCustomerWhere(c, where) {
  if (!where || Object.keys(where).length === 0) return true;
  if (Array.isArray(where.AND)) {
    return where.AND.every((sub) => matchesCustomerWhere(c, sub));
  }
  if (Array.isArray(where.OR)) {
    return where.OR.some((sub) => matchesCustomerWhere(c, sub));
  }
  if (where.id?.in) {
    return where.id.in.includes(c.id);
  }
  if (where.status) {
    if (typeof where.status === 'string') {
      if (c.status !== where.status) return false;
    } else if (Array.isArray(where.status.in)) {
      if (!where.status.in.includes(c.status)) return false;
    }
  }
  if (where.name?.contains !== undefined) {
    const hay = String(c.name || '').toLowerCase();
    const needle = String(where.name.contains || '').toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (where.phone?.contains !== undefined) {
    const hay = String(c.phone || '');
    const needle = String(where.phone.contains || '');
    if (!hay.includes(needle)) return false;
  }
  if (where.customerCode?.contains !== undefined) {
    const hay = String(c.customerCode || '').toLowerCase();
    const needle = String(where.customerCode.contains || '').toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (where.email?.contains !== undefined) {
    const hay = String(c.email || '').toLowerCase();
    const needle = String(where.email.contains || '').toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  if (where.subscriptions?.some) {
    const cond = where.subscriptions.some;
    const match = (c.subscriptions || []).some((s) => {
      if (cond.planId && s.planId !== cond.planId) return false;
      if (cond.status) {
        if (typeof cond.status === 'string' && s.status !== cond.status) return false;
        if (Array.isArray(cond.status.in) && !cond.status.in.includes(s.status)) return false;
      }
      if (cond.endDate) {
        const end = new Date(s.endDate).getTime();
        if (cond.endDate.gte && end < new Date(cond.endDate.gte).getTime()) return false;
        if (cond.endDate.lte && end > new Date(cond.endDate.lte).getTime()) return false;
      }
      return true;
    });
    if (!match) return false;
  }
  if (where.invoices?.some) {
    const cond = where.invoices.some;
    const match = (c.invoices || []).some((inv) => {
      if (cond.status?.in && !cond.status.in.includes(inv.status)) return false;
      if (cond.balanceDue?.gt !== undefined && !(Number(inv.balanceDue) > cond.balanceDue.gt)) return false;
      return true;
    });
    if (!match) return false;
  }
  if (where.invoices?.none) {
    const cond = where.invoices.none;
    const match = (c.invoices || []).some((inv) => {
      if (cond.status?.in && !cond.status.in.includes(inv.status)) return false;
      if (cond.balanceDue?.gt !== undefined && !(Number(inv.balanceDue) > cond.balanceDue.gt)) return false;
      return true;
    });
    if (match) return false;
  }
  return true;
}

function compareOrderSpec(a, b, orderByList = []) {
  for (const spec of orderByList) {
    const [field, dir] = Object.entries(spec)[0];
    const mult = dir === 'desc' ? -1 : 1;
    let va = a[field];
    let vb = b[field];
    if (va instanceof Date || vb instanceof Date) {
      va = va ? new Date(va).getTime() : 0;
      vb = vb ? new Date(vb).getTime() : 0;
    } else {
      va = String(va ?? '');
      vb = String(vb ?? '');
    }
    if (va < vb) return -1 * mult;
    if (va > vb) return 1 * mult;
  }
  return 0;
}

test('Improvement 10: Server-side customer pagination, search, sorting, validation, RBAC & security (17 Scenarios)', async (t) => {
  const sampleCustomers = Array.from({ length: 12 }, (_, idx) => {
    const num = idx + 1;
    const padded = String(num).padStart(3, '0');
    const isEven = num % 2 === 0;
    const status = num === 11 ? 'PENDING_APPROVAL' : num === 12 ? 'PAUSED' : 'ACTIVE';
    const names = [
      'Aarav Kulkarni',
      'Bhavna Joshi',
      'Chetan Deshmukh',
      'Deepak Pawar',
      'Esha Shinde',
      'Farhan Shaikh',
      'Gaurav Patil',
      'Harsha Kale',
      'Ishan More',
      'Janhavi Gokhale',
      'Karan Jagtap',
      'Rahul Mane',
    ];
    return {
      id: `00000000-0000-4000-8000-${String(1000 + num).padStart(12, '0')}`,
      userId: `usr-${padded}`,
      customerCode: `BMW-2026-${padded}`,
      name: names[idx],
      phone: `9822000${padded}`,
      email: `cust${padded}@baramati.local`,
      address: 'Baramati MIDC',
      emergencyContact: '9822000000',
      profilePhoto: null,
      joiningDate: new Date(Date.UTC(2026, 0, num)),
      status,
      approvedAt: new Date(Date.UTC(2026, 0, num)),
      rejectionReason: null,
      phoneVerified: true,
      notes: 'Vegetarian',
      advanceBalance: 0,
      deliveryRoute: 'Route-1',
      qrToken: `SENSITIVE_QR_TOKEN_${padded}`,
      firebaseUid: `SENSITIVE_FB_UID_${padded}`,
      mustChangePassword: false,
      passwordHash: `$2b$10$SENSITIVE_HASH_${padded}`,
      createdAt: new Date(Date.UTC(2026, 0, num, 10, 0, 0)),
      updatedAt: new Date(Date.UTC(2026, 0, num, 10, 0, 0)),
      subscriptions: [
        {
          id: `sub-${padded}`,
          planId: 'plan-2time',
          startDate: new Date(Date.UTC(2026, 0, num)),
          endDate: new Date(Date.UTC(2026, 1, 30 - num)),
          amount: 3500,
          discount: 0,
          paidAmount: isEven ? 3500 : 1500,
          status: status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
          autoRenewal: false,
          createdAt: new Date(Date.UTC(2026, 0, num)),
          plan: {
            id: 'plan-2time',
            name: '2 Time Meal Plan',
            code: 'TWO-TIME',
            planType: 'MONTHLY',
            durationDays: 30,
            price: 3500,
            includedMeals: ['LUNCH', 'DINNER'],
          },
        },
      ],
      invoices: isEven
        ? []
        : [
            {
              id: `inv-${padded}`,
              invoiceNumber: `INV-2026-${padded}`,
              balanceDue: 100 * num,
              dueDate: new Date(Date.UTC(2026, 1, 15)),
              status: 'PENDING',
            },
          ],
    };
  });

  // Two customers with identical createdAt to guarantee deterministic tie-breaker
  sampleCustomers[0].createdAt = new Date(Date.UTC(2026, 5, 1, 12, 0, 0));
  sampleCustomers[1].createdAt = new Date(Date.UTC(2026, 5, 1, 12, 0, 0));

  const users = [
    {
      id: 'usr-admin-1',
      email: 'admin@test.local',
      role: 'ADMIN',
      isActive: true,
      mustChangePassword: false,
      passwordHash: '$2b$10$ADMIN_HASH',
      customer: null,
      staff: null,
    },
    {
      id: 'usr-staff-1',
      email: 'staff@test.local',
      role: 'STAFF',
      isActive: true,
      mustChangePassword: false,
      passwordHash: '$2b$10$STAFF_HASH',
      customer: null,
      staff: { id: 'staff-1', name: 'Staff Member', staffCode: 'STF-01' },
    },
    {
      id: 'usr-cust-1',
      email: 'cust@test.local',
      role: 'CUSTOMER',
      isActive: true,
      mustChangePassword: false,
      passwordHash: '$2b$10$CUST_HASH',
      customer: {
        id: sampleCustomers[0].id,
        name: sampleCustomers[0].name,
        customerCode: sampleCustomers[0].customerCode,
        phone: sampleCustomers[0].phone,
        status: 'ACTIVE',
      },
      staff: null,
    },
  ];

  const queryCalls = [];
  const origUserFindUnique = prisma.user.findUnique;
  const origCustomerCount = prisma.customer.count;
  const origCustomerFindMany = prisma.customer.findMany;
  const origSubscriptionCount = prisma.subscription.count;
  const origQueryRaw = prisma.$queryRaw;

  prisma.user.findUnique = async ({ where }) => {
    return users.find((u) => u.id === where?.id) || null;
  };

  prisma.customer.count = async ({ where } = {}) => {
    return sampleCustomers.filter((c) => matchesCustomerWhere(c, where)).length;
  };

  prisma.customer.findMany = async ({ where, skip = 0, take, orderBy, select, include } = {}) => {
    queryCalls.push({ where, skip, take, orderBy, select });
    const filtered = sampleCustomers.filter((c) => matchesCustomerWhere(c, where));
    const sorted = orderBy ? [...filtered].sort((a, b) => compareOrderSpec(a, b, orderBy)) : filtered;
    const sliced = typeof take === 'number' ? sorted.slice(skip, skip + take) : sorted.slice(skip);
    return sliced.map((row) => (select ? projectSelect(row, select) : { ...row }));
  };

  prisma.subscription.count = async () => 2;

  // Mock $queryRaw only for verifying computed sort path without scanning in Node
  prisma.$queryRaw = async (sqlObj) => {
    const sqlText = sqlObj?.strings ? sqlObj.strings.join(' ') : String(sqlObj);
    const values = sqlObj?.values || [];
    const take = values[values.length - 2] ?? 20;
    const skip = values[values.length - 1] ?? 0;

    let sorted;
    if (sqlText.includes('pending_balance')) {
      sorted = [...sampleCustomers].sort((a, b) => {
        const balA = (a.invoices || []).reduce((s, inv) => s + Number(inv.balanceDue || 0), 0);
        const balB = (b.invoices || []).reduce((s, inv) => s + Number(inv.balanceDue || 0), 0);
        if (balB !== balA) return balB - balA;
        return a.id.localeCompare(b.id);
      });
    } else {
      sorted = [...sampleCustomers].sort((a, b) => {
        const endA = a.subscriptions?.[0]?.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const endB = b.subscriptions?.[0]?.endDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
        if (endA !== endB) return endA - endB;
        return a.id.localeCompare(b.id);
      });
    }
    return sorted.slice(skip, skip + take).map((c) => ({ id: c.id }));
  };

  const adminToken = generateToken({ userId: users[0].id, role: users[0].role });
  const staffToken = generateToken({ userId: users[1].id, role: users[1].role });
  const custToken = generateToken({ userId: users[2].id, role: users[2].role });

  try {
    await t.test('1. Pagination defaults & explicit page/limit skip/take behavior', async () => {
      queryCalls.length = 0;
      const resDefault = await dispatchRequest(app, {
        url: '/api/customers',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resDefault.status, 200);
      const bodyDefault = await resDefault.json();
      assert.equal(bodyDefault.data.pagination.page, 1);
      assert.equal(bodyDefault.data.pagination.limit, 20);
      assert.equal(bodyDefault.data.pagination.total, 12);
      assert.equal(bodyDefault.data.pagination.totalPages, 1);
      assert.equal(queryCalls[0].skip, 0);
      assert.equal(queryCalls[0].take, 20);

      queryCalls.length = 0;
      const resPage2 = await dispatchRequest(app, {
        url: '/api/customers?page=2&limit=5&sortBy=name_asc',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resPage2.status, 200);
      const bodyPage2 = await resPage2.json();
      assert.equal(bodyPage2.data.pagination.page, 2);
      assert.equal(bodyPage2.data.pagination.limit, 5);
      assert.equal(bodyPage2.data.pagination.totalPages, 3);
      assert.equal(bodyPage2.data.customers.length, 5);
      assert.equal(queryCalls[0].skip, 5);
      assert.equal(queryCalls[0].take, 5);
    });

    await t.test('2. Page and limit validation rejects 0, negative, non-numeric, floats with 400', async () => {
      const badUrls = [
        '/api/customers?page=0',
        '/api/customers?page=-2',
        '/api/customers?page=abc',
        '/api/customers?page=1.5',
        '/api/customers?limit=0',
        '/api/customers?limit=-10',
        '/api/customers?limit=xyz',
        '/api/staff/customers-search?page=-1',
        '/api/staff/customers-search?limit=bad',
      ];
      for (const url of badUrls) {
        const res = await dispatchRequest(app, {
          url,
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(res.status, 400, `Expected 400 for ${url}, got ${res.status}`);
      }
    });

    await t.test('3. Maximum page size enforcement caps limit > 100 to 100', async () => {
      queryCalls.length = 0;
      const res = await dispatchRequest(app, {
        url: '/api/customers?limit=500',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.pagination.limit, 100);
      assert.equal(queryCalls[0].take, 100);

      queryCalls.length = 0;
      const staffRes = await dispatchRequest(app, {
        url: '/api/staff/customers-search?limit=250',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(staffRes.status, 200);
      const staffBody = await staffRes.json();
      assert.equal(staffBody.data.pagination.limit, 100);
      assert.equal(queryCalls[0].take, 100);
    });

    await t.test('4. Case-insensitive search by name', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?search=rahul',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.customers.length, 1);
      assert.equal(body.data.customers[0].name, 'Rahul Mane');
    });

    await t.test('5. Search by phone number', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?search=9822000005',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.customers.length, 1);
      assert.equal(body.data.customers[0].customerCode, 'BMW-2026-005');
    });

    await t.test('6. Search by customer code (case-insensitive)', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?search=bmw-2026-007',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.customers.length, 1);
      assert.equal(body.data.customers[0].name, 'Gaurav Patil');
    });

    await t.test('7. Search combined with status filter', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?search=a&status=PENDING_APPROVAL',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.customers.length, 1);
      assert.equal(body.data.customers[0].customerCode, 'BMW-2026-011');
      assert.equal(body.data.customers[0].status, 'PENDING_APPROVAL');
    });

    await t.test('8. Sorting with valid allowlisted fields and sortOrder', async () => {
      const resNameDesc = await dispatchRequest(app, {
        url: '/api/customers?sortBy=name&sortOrder=desc&limit=3',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resNameDesc.status, 200);
      const bodyDesc = await resNameDesc.json();
      const names = bodyDesc.data.customers.map((c) => c.name);
      assert.deepEqual(names, ['Rahul Mane', 'Karan Jagtap', 'Janhavi Gokhale']);

      const resOutstanding = await dispatchRequest(app, {
        url: '/api/customers?sortBy=outstanding_desc&limit=3',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resOutstanding.status, 200);
      const bodyOut = await resOutstanding.json();
      assert.equal(bodyOut.data.customers[0].customerCode, 'BMW-2026-011');
      assert.equal(bodyOut.data.customers[0].pendingBalance, 1100);
    });

    await t.test('9. Rejects invalid sortBy, sortOrder, or filter parameters with 400', async () => {
      const invalidSortUrls = [
        '/api/customers?sortBy=passwordHash',
        '/api/customers?sortBy=qrToken',
        '/api/customers?sortBy=name&sortOrder=sideways',
        '/api/customers?status=UNKNOWN_STATUS',
        '/api/customers?paymentStatus=HACKED',
        '/api/staff/customers-search?sortBy=outstanding_desc',
      ];
      for (const url of invalidSortUrls) {
        const res = await dispatchRequest(app, {
          url,
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(res.status, 400, `Expected 400 for ${url}, got ${res.status}`);
      }
      assert.throws(
        () => parseAdminCustomerQuery({ sortBy: 'nonExistentField' }),
        CustomerQueryValidationError
      );
    });

    await t.test('10. Deterministic ordering across pages uses secondary id tie-breaker (no duplicates/gaps)', async () => {
      queryCalls.length = 0;
      const page1Res = await dispatchRequest(app, {
        url: '/api/customers?sortBy=createdAt&sortOrder=desc&page=1&limit=4',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const page2Res = await dispatchRequest(app, {
        url: '/api/customers?sortBy=createdAt&sortOrder=desc&page=2&limit=4',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const page3Res = await dispatchRequest(app, {
        url: '/api/customers?sortBy=createdAt&sortOrder=desc&page=3&limit=4',
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.deepEqual(queryCalls[0].orderBy, [{ createdAt: 'desc' }, { id: 'asc' }]);

      const p1Ids = (await page1Res.json()).data.customers.map((c) => c.id);
      const p2Ids = (await page2Res.json()).data.customers.map((c) => c.id);
      const p3Ids = (await page3Res.json()).data.customers.map((c) => c.id);
      const combined = [...p1Ids, ...p2Ids, ...p3Ids];
      assert.equal(combined.length, 12);
      assert.equal(new Set(combined).size, 12);
    });

    await t.test('11. Empty search results return empty array and zero totalPages', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?search=NO_SUCH_CUSTOMER_99999',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.data.customers, []);
      assert.equal(body.data.pagination.total, 0);
      assert.equal(body.data.pagination.totalPages, 0);
    });

    await t.test('12. Out-of-range page returns empty array with accurate pagination metadata', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/customers?page=99&limit=5',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.data.customers, []);
      assert.equal(body.data.pagination.page, 99);
      assert.equal(body.data.pagination.total, 12);
      assert.equal(body.data.pagination.totalPages, 3);
    });

    await t.test('13. Unauthenticated request blocked with 401', async () => {
      const r1 = await dispatchRequest(app, { url: '/api/customers' });
      const r2 = await dispatchRequest(app, { url: '/api/staff/customers-search?search=Rahul' });
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
    });

    await t.test('14. Customer role blocked from admin & staff customer directory with 403', async () => {
      const r1 = await dispatchRequest(app, {
        url: '/api/customers',
        headers: { Authorization: `Bearer ${custToken}` },
      });
      const r2 = await dispatchRequest(app, {
        url: '/api/staff/customers-search?search=Rahul',
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
    });

    await t.test('15. Staff role allowed on /api/staff/customers-search and blocked on /api/customers', async () => {
      const adminListRes = await dispatchRequest(app, {
        url: '/api/customers',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(adminListRes.status, 403);

      const staffRes = await dispatchRequest(app, {
        url: '/api/staff/customers-search?search=Rahul&page=1&limit=10',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(staffRes.status, 200);
      const body = await staffRes.json();
      assert.equal(body.data.customers.length, 1);
      assert.equal(body.data.pagination.total, 1);
    });

    await t.test('16. Admin role allowed on both /api/customers and /api/staff/customers-search', async () => {
      const adminRes = await dispatchRequest(app, {
        url: '/api/customers?page=1&limit=2',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const staffRes = await dispatchRequest(app, {
        url: '/api/staff/customers-search?page=1&limit=2',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminRes.status, 200);
      assert.equal(staffRes.status, 200);
    });

    await t.test('17. Sensitive fields excluded from both admin and staff customer list responses', async () => {
      const adminRes = await dispatchRequest(app, {
        url: '/api/customers?page=1&limit=5',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const adminBody = await adminRes.json();
      for (const c of adminBody.data.customers) {
        assert.equal(c.passwordHash, undefined);
        assert.equal(c.qrToken, undefined);
        assert.equal(c.firebaseUid, undefined);
        assert.equal(c.mustChangePassword, undefined);
        assert.equal(c.user, undefined);
      }

      const staffRes = await dispatchRequest(app, {
        url: '/api/staff/customers-search?page=1&limit=5',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      const staffBody = await staffRes.json();
      for (const c of staffBody.data.customers) {
        assert.equal(c.passwordHash, undefined);
        assert.equal(c.qrToken, undefined);
        assert.equal(c.firebaseUid, undefined);
        assert.equal(c.email, undefined);
        assert.equal(c.invoices, undefined);
        assert.equal(c.advanceBalance, undefined);
      }

      // Direct service sanity check
      const directAdmin = await queryAdminCustomers({ page: '1', limit: '3' }, prisma);
      assert.equal(directAdmin.customers.length, 3);
      const directStaff = await queryStaffCustomers({ page: '1', limit: '3' }, prisma);
      assert.equal(directStaff.customers.length, 3);
    });
  } finally {
    prisma.user.findUnique = origUserFindUnique;
    prisma.customer.count = origCustomerCount;
    prisma.customer.findMany = origCustomerFindMany;
    prisma.subscription.count = origSubscriptionCount;
    prisma.$queryRaw = origQueryRaw;
  }
});
