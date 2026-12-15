import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import net from 'net';
import bcrypt from 'bcryptjs';

import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { verifyToken } from '../src/utils/tokens.js';

function dispatchRequest(appInstance, { method = 'POST', url = '/', headers = {}, body = null, ip = '127.0.0.1' }) {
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

    req.ip = ip;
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

test('Customer Registration Schema Compatibility, Validation, Rollback & Auth Regressions (Mocked Prisma)', async (t) => {
  const existingPassHash = await bcrypt.hash('ExistingPass@2026', 8);
  const adminPassHash = await bcrypt.hash('AdminPass@2026', 8);
  const staffPassHash = await bcrypt.hash('StaffPass@2026', 8);

  const plans = [
    { id: 'plan-1', code: 'M-LUNCH-ONLY', name: '1 Time Meal Plan', price: 1800, durationDays: 30, isActive: true },
    { id: 'plan-2', code: 'M-FULL-2MEAL', name: '2 Time Meal Plan', price: 3500, durationDays: 30, isActive: true },
  ];

  const users = [
    {
      id: 'usr-existing-1',
      email: '9822000999@customer.baramatimesswala.com',
      passwordHash: existingPassHash,
      role: 'CUSTOMER',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      staff: null,
    },
    {
      id: 'usr-admin-reg-1',
      email: 'owner.reg@messmate.local',
      passwordHash: adminPassHash,
      role: 'SUPER_ADMIN',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      customer: null,
      staff: null,
    },
    {
      id: 'usr-staff-reg-1',
      email: 'staff.reg@messmate.local',
      passwordHash: staffPassHash,
      role: 'STAFF',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      customer: null,
      staff: {
        id: 'staff-reg-1',
        userId: 'usr-staff-reg-1',
        staffCode: 'STF-99',
        name: 'Reg Staff',
        phone: '9822998877',
        isActive: true,
      },
    },
  ];

  const customers = [
    {
      id: 'cust-existing-1',
      userId: 'usr-existing-1',
      customerCode: 'BMW-2026-010',
      name: 'Existing Customer',
      phone: '9822000999',
      email: '9822000999@customer.baramatimesswala.com',
      status: 'ACTIVE',
      mustChangePassword: false,
      subscriptions: [],
    },
  ];
  users[0].customer = customers[0];

  const subscriptions = [];

  let simulateMissingUserMustChangeCol = false;
  let simulateOtherCustomerSchemaError = false;
  let simulateMidTransactionFailure = false;

  const makeP2022 = (column) => {
    const err = new Error(`The column \`${column}\` does not exist in the current database.`);
    err.code = 'P2022';
    err.meta = { column };
    return err;
  };

  const origBusinessFindFirst = prisma.businessSettings.findFirst;
  const origCustomerFindFirst = prisma.customer.findFirst;
  const origCustomerFindMany = prisma.customer.findMany;
  const origStaffFindFirst = prisma.staff.findFirst;
  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindMany = prisma.user.findMany;
  const origUserUpdate = prisma.user.update;
  const origAuditCreate = prisma.auditLog.create;
  const origTransaction = prisma.$transaction;

  prisma.businessSettings.findFirst = async () => ({ id: 'default', phone: '9209184035' });

  prisma.customer.findFirst = async (args) => {
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022('User.must_change_password');
    }
    const orList = args?.where?.OR || [];
    const exactPhones = orList.map((o) => o.phone).filter((p) => typeof p === 'string');
    const containsPhones = orList.map((o) => o.phone?.contains).filter(Boolean);
    const matched = customers.find(
      (c) =>
        exactPhones.includes(c.phone) ||
        containsPhones.some((needle) => String(c.phone || '').includes(needle))
    );
    if (!matched) return null;
    const u = users.find((x) => x.id === matched.userId);
    return { ...matched, user: u ? { ...u, customer: matched } : null };
  };

  prisma.customer.findMany = async () => customers.map((c) => ({ customerCode: c.customerCode }));

  prisma.staff.findFirst = async (args) => {
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022('User.must_change_password');
    }
    const phones = (args?.where?.OR || []).map((o) => o.phone).filter(Boolean);
    const matched = users.find((u) => u.staff && phones.includes(u.staff.phone));
    return matched ? { ...matched.staff, user: { ...matched } } : null;
  };

  prisma.user.findUnique = async (args) => {
    const wantsMustChange =
      !args?.select || Boolean(args.select.mustChangePassword);
    if (simulateMissingUserMustChangeCol && wantsMustChange) {
      throw makeP2022('User.must_change_password');
    }
    const matched = users.find(
      (u) =>
        (args?.where?.id && u.id === args.where.id) ||
        (args?.where?.email && u.email === args.where.email)
    );
    return matched ? { ...matched } : null;
  };

  prisma.user.findMany = async (args) => {
    if (simulateMissingUserMustChangeCol && !args?.select) {
      throw makeP2022('User.must_change_password');
    }
    if (args?.where?.role?.in) {
      return users.filter((u) => args.where.role.in.includes(u.role)).map((u) => ({ ...u }));
    }
    return [];
  };

  prisma.user.update = async (args) => {
    if (simulateMissingUserMustChangeCol && args?.data && 'mustChangePassword' in args.data) {
      throw makeP2022('User.must_change_password');
    }
    if (simulateMissingUserMustChangeCol && !args?.select) {
      throw makeP2022('User.must_change_password');
    }
    const matched = users.find((u) => u.id === args?.where?.id);
    if (matched) matched.lastLogin = args?.data?.lastLogin || new Date();
    return matched ? { ...matched } : null;
  };

  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-reg-1', ...data });

  prisma.$transaction = async (fn) => {
    const usersSnap = [...users];
    const customersSnap = [...customers];
    const subsSnap = [...subscriptions];

    const tx = {
      customer: {
        findMany: async () => customers.map((c) => ({ customerCode: c.customerCode })),
        create: async ({ data }) => {
          if (simulateOtherCustomerSchemaError) {
            throw makeP2022('Customer.unknown_column');
          }
          if (simulateMidTransactionFailure) {
            throw new Error('Simulated mid-transaction failure');
          }
          const created = { id: `cust-${customers.length + 1}`, subscriptions: [], ...data };
          customers.push(created);
          return created;
        },
      },
      user: {
        create: async ({ data, select }) => {
          if (simulateMissingUserMustChangeCol && 'mustChangePassword' in data) {
            throw makeP2022('User.must_change_password');
          }
          if (simulateMissingUserMustChangeCol && !select) {
            throw makeP2022('User.must_change_password');
          }
          const created = {
            id: `usr-${users.length + 1}`,
            createdAt: new Date(),
            updatedAt: new Date(),
            lastLogin: null,
            ...data,
          };
          users.push(created);
          return created;
        },
      },
      subscriptionPlan: {
        findUnique: async ({ where }) => plans.find((p) => p.id === where?.id) || null,
        findFirst: async ({ where }) =>
          plans.find((p) => p.code === where?.code && p.isActive) || null,
      },
      subscription: {
        create: async ({ data }) => {
          const created = { id: `sub-${subscriptions.length + 1}`, ...data };
          subscriptions.push(created);
          return created;
        },
      },
    };

    try {
      return await fn(tx);
    } catch (err) {
      // Atomic rollback
      users.length = 0;
      users.push(...usersSnap);
      customers.length = 0;
      customers.push(...customersSnap);
      subscriptions.length = 0;
      subscriptions.push(...subsSnap);
      throw err;
    }
  };

  try {
    await t.test('1. Successful student registration succeeds both with and without User.must_change_password (P2022 fallback)', async () => {
      // Case A: Migrated DB (User.must_change_password present)
      const resMigrated = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822111001',
          password: 'ValidPass@123',
          age: 21,
          gender: 'MALE',
          mealType: 'TWO_TIMES',
          role: 'ADMIN', // must be ignored & forced to CUSTOMER
        },
      });
      assert.equal(resMigrated.status, 201);
      const bodyMigrated = await resMigrated.json();
      assert.equal(bodyMigrated.success, true);
      assert.equal(bodyMigrated.customer.status, 'PENDING_APPROVAL');
      assert.equal(bodyMigrated.data.user.role, 'CUSTOMER');
      assert.equal(subscriptions.length, 1);

      // Case B: Un-migrated DB (User.must_change_password missing -> P2022 fallback before $transaction!)
      simulateMissingUserMustChangeCol = true;
      const resLegacyDb = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822111002',
          password: 'ValidPass@123',
          age: 22,
          gender: 'FEMALE',
          mealType: 'ONE_TIME',
        },
      });
      simulateMissingUserMustChangeCol = false;

      assert.equal(resLegacyDb.status, 201);
      const bodyLegacy = await resLegacyDb.json();
      assert.equal(bodyLegacy.success, true);
      assert.equal(bodyLegacy.customer.phone, '9822111002');
      assert.equal(bodyLegacy.customer.status, 'PENDING_APPROVAL');
      assert.equal(subscriptions.length, 2);
    });

    await t.test('2-4. Rejects duplicate mobile (409), invalid mobile (400), and missing required fields (400)', async () => {
      const dupRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822000999',
          password: 'ValidPass@123',
          age: 20,
          gender: 'MALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(dupRes.status, 409);

      const badPhoneRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '12345',
          password: 'ValidPass@123',
          age: 20,
          gender: 'MALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(badPhoneRes.status, 400);
      assert.equal((await badPhoneRes.json()).code, 'INVALID_MOBILE_FORMAT');

      const missingFieldRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822111003',
          password: 'ValidPass@123',
          gender: 'MALE',
          mealType: 'ONE_TIME',
          // age missing
        },
      });
      assert.equal(missingFieldRes.status, 400);
    });

    await t.test('5-6. Non-User P2022 returns safe 503 and mid-transaction failure rolls back User atomically', async () => {
      const usersBefore = users.length;
      const customersBefore = customers.length;

      simulateOtherCustomerSchemaError = true;
      const schemaErrRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822111004',
          password: 'ValidPass@123',
          age: 23,
          gender: 'MALE',
          mealType: 'TWO_TIMES',
        },
      });
      simulateOtherCustomerSchemaError = false;
      assert.equal(schemaErrRes.status, 503);
      assert.equal((await schemaErrRes.json()).code, 'SERVICE_CONFIGURATION_ERROR');
      assert.equal(users.length, usersBefore, 'User must roll back atomically on schema error');
      assert.equal(customers.length, customersBefore);

      simulateMidTransactionFailure = true;
      const txErrRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822111005',
          password: 'ValidPass@123',
          age: 23,
          gender: 'MALE',
          mealType: 'TWO_TIMES',
        },
      });
      simulateMidTransactionFailure = false;
      assert.equal(txErrRes.status, 500);
      assert.equal(users.length, usersBefore, 'User must roll back atomically on transaction failure');
      assert.equal(customers.length, customersBefore);
    });

    await t.test('7-8. Existing customer, admin, and staff logins continue working after registration changes', async () => {
      const custLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822000999', password: 'ExistingPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(custLogin.status, 200);
      assert.equal(verifyToken((await custLogin.json()).data.token).role, 'CUSTOMER');

      const adminLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: 'owner.reg@messmate.local', password: 'AdminPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(adminLogin.status, 200);
      assert.equal(verifyToken((await adminLogin.json()).data.token).role, 'SUPER_ADMIN');

      const staffLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822998877', password: 'StaffPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(staffLogin.status, 200);
      assert.equal(verifyToken((await staffLogin.json()).data.token).role, 'STAFF');
    });
  } finally {
    prisma.businessSettings.findFirst = origBusinessFindFirst;
    prisma.customer.findFirst = origCustomerFindFirst;
    prisma.customer.findMany = origCustomerFindMany;
    prisma.staff.findFirst = origStaffFindFirst;
    prisma.user.findUnique = origUserFindUnique;
    prisma.user.findMany = origUserFindMany;
    prisma.user.update = origUserUpdate;
    prisma.auditLog.create = origAuditCreate;
    prisma.$transaction = origTransaction;
  }
});
