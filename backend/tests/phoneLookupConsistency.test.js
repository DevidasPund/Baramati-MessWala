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

test('Registration & Login Phone Lookup Consistency (14 Scenarios, Mocked Prisma)', async (t) => {
  const passHash = await bcrypt.hash('ValidPass@2026', 8);
  const adminHash = await bcrypt.hash('AdminPass@2026', 8);
  const staffHash = await bcrypt.hash('StaffPass@2026', 8);

  const plans = [
    { id: 'plan-1', code: 'M-LUNCH-ONLY', name: '1 Time Meal Plan', price: 1800, durationDays: 30, isActive: true },
    { id: 'plan-2', code: 'M-FULL-2MEAL', name: '2 Time Meal Plan', price: 3500, durationDays: 30, isActive: true },
  ];

  const users = [
    {
      id: 'usr-plus91',
      email: '9822554433@customer.baramatimesswala.com',
      passwordHash: passHash,
      role: 'CUSTOMER',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      staff: null,
    },
    {
      id: 'usr-inactive',
      email: '9822665544@customer.baramatimesswala.com',
      passwordHash: passHash,
      role: 'CUSTOMER',
      isActive: false,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      staff: null,
    },
    {
      id: 'usr-admin-1',
      email: 'owner.consist@messmate.local',
      passwordHash: adminHash,
      role: 'SUPER_ADMIN',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      customer: null,
      staff: null,
    },
    {
      id: 'usr-staff-1',
      email: 'staff.consist@messmate.local',
      passwordHash: staffHash,
      role: 'STAFF',
      isActive: true,
      lastLogin: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      customer: null,
      staff: {
        id: 'staff-1',
        userId: 'usr-staff-1',
        staffCode: 'STF-11',
        name: 'Consistency Staff',
        phone: '9822776655',
        isActive: true,
      },
    },
  ];

  const customers = [
    {
      id: 'cust-plus91',
      userId: 'usr-plus91',
      customerCode: 'BMW-2026-201',
      name: 'Formatted Phone Customer',
      phone: '+91 9822554433', // stored with +91 and space!
      email: '9822554433@customer.baramatimesswala.com',
      status: 'ACTIVE',
      mustChangePassword: false,
      createdAt: new Date(Date.UTC(2026, 0, 1)),
      subscriptions: [],
    },
    {
      id: 'cust-inactive',
      userId: 'usr-inactive',
      customerCode: 'BMW-2026-202',
      name: 'Inactive User Customer',
      phone: '9822665544',
      email: '9822665544@customer.baramatimesswala.com',
      status: 'ACTIVE',
      mustChangePassword: false,
      createdAt: new Date(Date.UTC(2026, 0, 2)),
      subscriptions: [],
    },
    {
      id: 'cust-orphaned',
      userId: 'usr-missing-user',
      customerCode: 'BMW-2026-203',
      name: 'Orphaned Customer',
      phone: '9822887766',
      email: '9822887766@customer.baramatimesswala.com',
      status: 'ACTIVE',
      mustChangePassword: false,
      createdAt: new Date(Date.UTC(2026, 0, 3)),
      subscriptions: [],
    },
  ];
  users[0].customer = customers[0];
  users[1].customer = customers[1];

  let simulateMissingUserMustChangeCol = false;
  const makeP2022 = (col = 'User.must_change_password') => {
    const err = new Error(`Column ${col} does not exist`);
    err.code = 'P2022';
    err.meta = { column: col };
    return err;
  };

  const matchOr = (c, orList = []) =>
    orList.some((cond) => {
      if (typeof cond.phone === 'string') return c.phone === cond.phone;
      if (cond.phone?.contains) return String(c.phone || '').includes(cond.phone.contains);
      return false;
    });

  const origBusinessFindFirst = prisma.businessSettings.findFirst;
  const origCustomerFindMany = prisma.customer.findMany;
  const origCustomerFindFirst = prisma.customer.findFirst;
  const origStaffFindFirst = prisma.staff.findFirst;
  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindMany = prisma.user.findMany;
  const origUserUpdate = prisma.user.update;
  const origAuditCreate = prisma.auditLog.create;
  const origTransaction = prisma.$transaction;

  prisma.businessSettings.findFirst = async () => ({ id: 'default', phone: '9209184035' });

  prisma.customer.findMany = async (args) => {
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022();
    }
    const list = args?.where?.OR ? customers.filter((c) => matchOr(c, args.where.OR)) : customers;
    return list.map((c) => {
      const u = users.find((x) => x.id === c.userId) || null;
      return { ...c, user: u ? { ...u, customer: c } : null };
    });
  };

  prisma.customer.findFirst = async (args) => {
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022();
    }
    const list = await prisma.customer.findMany(args);
    return list[0] || null;
  };

  prisma.staff.findFirst = async (args) => {
    const phones = (args?.where?.OR || []).map((o) => o.phone).filter(Boolean);
    const matched = users.find((u) => u.staff && phones.includes(u.staff.phone));
    return matched ? { ...matched.staff, user: { ...matched } } : null;
  };

  prisma.user.findUnique = async (args) => {
    const wantsMustChange = !args?.select || Boolean(args.select.mustChangePassword);
    if (simulateMissingUserMustChangeCol && wantsMustChange) throw makeP2022();
    const matched = users.find(
      (u) =>
        (args?.where?.id && u.id === args.where.id) ||
        (args?.where?.email && u.email === args.where.email)
    );
    return matched ? { ...matched } : null;
  };

  prisma.user.findMany = async (args) => {
    if (simulateMissingUserMustChangeCol && !args?.select) throw makeP2022();
    if (args?.where?.role?.in) {
      return users.filter((u) => args.where.role.in.includes(u.role)).map((u) => ({ ...u }));
    }
    return [];
  };

  prisma.user.update = async (args) => {
    if (simulateMissingUserMustChangeCol && (args?.data && 'mustChangePassword' in args.data || !args?.select)) {
      throw makeP2022();
    }
    const matched = users.find((u) => u.id === args?.where?.id);
    if (matched) matched.lastLogin = args?.data?.lastLogin || new Date();
    return matched ? { ...matched } : null;
  };

  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-consist-1', ...data });

  prisma.$transaction = async (fn) => {
    const tx = {
      customer: {
        findMany: async () => customers.map((c) => ({ customerCode: c.customerCode })),
        create: async ({ data }) => {
          const created = { id: `cust-${customers.length + 1}`, subscriptions: [], ...data, createdAt: new Date() };
          customers.push(created);
          const u = users.find((x) => x.id === created.userId);
          if (u) u.customer = created;
          return created;
        },
      },
      user: {
        create: async ({ data, select }) => {
          if (simulateMissingUserMustChangeCol && ('mustChangePassword' in data || !select)) {
            throw makeP2022();
          }
          const created = { id: `usr-${users.length + 1}`, createdAt: new Date(), updatedAt: new Date(), lastLogin: null, ...data };
          users.push(created);
          return created;
        },
      },
      subscriptionPlan: {
        findUnique: async ({ where }) => plans.find((p) => p.id === where?.id) || null,
        findFirst: async ({ where }) => plans.find((p) => p.code === where?.code && p.isActive) || null,
      },
      subscription: {
        create: async ({ data }) => ({ id: `sub-${Date.now()}`, ...data }),
      },
    };
    return fn(tx);
  };

  try {
    await t.test('1-4. New customer registers and logs in with same mobile (+91 and 10-digit), and duplicate mobile returns 409', async () => {
      const regRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '+91 9822123456',
          password: 'NewUserPass@123',
          age: 21,
          gender: 'MALE',
          mealType: 'TWO_TIMES',
        },
      });
      assert.equal(regRes.status, 201);

      // Duplicate registration using non-+91 format is caught consistently
      const dupRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822123456',
          password: 'NewUserPass@123',
          age: 21,
          gender: 'MALE',
          mealType: 'TWO_TIMES',
        },
      });
      assert.equal(dupRes.status, 409);
      assert.equal((await dupRes.json()).code, 'DUPLICATE_MOBILE');

      // Simulate owner approval, then log in with +91, 0-prefix, and 10-digit formats
      const createdCust = customers.find((c) => c.phone === '9822123456');
      createdCust.status = 'ACTIVE';

      for (const fmt of ['9822123456', '+919822123456', '09822123456']) {
        const loginRes = await dispatchRequest(app, {
          url: '/api/auth/login',
          body: { emailOrPhone: fmt, password: 'NewUserPass@123', loginMode: 'CUSTOMER' },
        });
        assert.equal(loginRes.status, 200, `Login failed for format ${fmt}`);
      }
    });

    await t.test('5. Existing customer stored with "+91 9822554433" is recognized by BOTH registration (409) and login (200)', async () => {
      const regRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822554433',
          password: 'ValidPass@2026',
          age: 22,
          gender: 'FEMALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(regRes.status, 409);
      assert.equal((await regRes.json()).code, 'DUPLICATE_MOBILE');

      const loginRes = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822554433', password: 'ValidPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(loginRes.status, 200);
      assert.equal((await loginRes.json()).data.user.customer.id, 'cust-plus91');
    });

    await t.test('6. Orphaned Customer without User returns 409 ORPHANED_ACCOUNT on both registration and login (no "does not exist" or auto-repair)', async () => {
      const regRes = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822887766',
          password: 'ValidPass@2026',
          age: 22,
          gender: 'MALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(regRes.status, 409);
      const regBody = await regRes.json();
      assert.equal(regBody.code, 'ORPHANED_ACCOUNT');
      assert.doesNotMatch(regBody.message, /Please log in/i);

      const loginRes = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822887766', password: 'ValidPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(loginRes.status, 409);
      const loginBody = await loginRes.json();
      assert.equal(loginBody.code, 'ORPHANED_ACCOUNT');
      assert.doesNotMatch(loginBody.message, /does not exist/i);
    });

    await t.test('7-10. Inactive User, incorrect password, unknown mobile & duplicate email handled accurately', async () => {
      const regInactive = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822665544',
          password: 'ValidPass@2026',
          age: 22,
          gender: 'MALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(regInactive.status, 409);
      assert.equal((await regInactive.json()).code, 'ACCOUNT_DISABLED');

      const loginInactive = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822665544', password: 'ValidPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(loginInactive.status, 403);
      assert.equal((await loginInactive.json()).code, 'ACCOUNT_DISABLED');

      const badPw = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.1.0.1',
        body: { emailOrPhone: '9822554433', password: 'WrongPassword!', loginMode: 'CUSTOMER' },
      });
      assert.equal(badPw.status, 401);
      assert.equal((await badPw.json()).code, 'INVALID_PASSWORD');

      const unknown = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.1.0.2',
        body: { emailOrPhone: '9999911111', password: 'ValidPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(unknown.status, 401);
      assert.equal((await unknown.json()).code, 'ACCOUNT_NOT_FOUND');

      const dupEmail = await dispatchRequest(app, {
        url: '/api/auth/register-customer',
        body: {
          registrationMode: 'STUDENT',
          phone: '9822333444',
          email: 'owner.consist@messmate.local',
          password: 'ValidPass@2026',
          age: 22,
          gender: 'MALE',
          mealType: 'ONE_TIME',
        },
      });
      assert.equal(dupEmail.status, 409);
      assert.equal((await dupEmail.json()).code, 'DUPLICATE_EMAIL');
    });

    await t.test('11-14. User.must_change_password missing-column fallback, admin/staff login & /api/auth/me regressions', async () => {
      simulateMissingUserMustChangeCol = true;

      const custLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.1.0.3',
        body: { emailOrPhone: '9822554433', password: 'ValidPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(custLogin.status, 200);
      const custToken = (await custLogin.json()).data.token;

      const meRes = await dispatchRequest(app, {
        method: 'GET',
        url: '/api/auth/me',
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(meRes.status, 200);
      assert.equal((await meRes.json()).data.user.id, 'usr-plus91');

      const adminLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.1.0.4',
        body: { emailOrPhone: 'owner.consist@messmate.local', password: 'AdminPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(adminLogin.status, 200);
      assert.equal(verifyToken((await adminLogin.json()).data.token).role, 'SUPER_ADMIN');

      const staffLogin = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.1.0.5',
        body: { emailOrPhone: '9822776655', password: 'StaffPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(staffLogin.status, 200);
      assert.equal(verifyToken((await staffLogin.json()).data.token).role, 'STAFF');

      simulateMissingUserMustChangeCol = false;
    });
  } finally {
    prisma.businessSettings.findFirst = origBusinessFindFirst;
    prisma.customer.findMany = origCustomerFindMany;
    prisma.customer.findFirst = origCustomerFindFirst;
    prisma.staff.findFirst = origStaffFindFirst;
    prisma.user.findUnique = origUserFindUnique;
    prisma.user.findMany = origUserFindMany;
    prisma.user.update = origUserUpdate;
    prisma.auditLog.create = origAuditCreate;
    prisma.$transaction = origTransaction;
  }
});
