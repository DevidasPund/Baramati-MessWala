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

test('Production Login Fix: Root cause P2022 User.must_change_password fallback, phone normalization, error handling & regressions', async (t) => {
  const custPasswordHash = await bcrypt.hash('CustPass@2026', 8);
  const staffPasswordHash = await bcrypt.hash('StaffPass@2026', 8);
  const adminPasswordHash = await bcrypt.hash('AdminPass@2026', 8);

  const custUser = {
    id: 'usr-cust-prod-1',
    email: '9822112233@messmate.local',
    passwordHash: custPasswordHash,
    role: 'CUSTOMER',
    isActive: true,
    lastLogin: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    staff: null,
    customer: {
      id: 'cust-prod-1',
      userId: 'usr-cust-prod-1',
      customerCode: 'BMW-2026-501',
      name: 'Rajesh Sharma',
      phone: '9822112233',
      status: 'ACTIVE',
      mustChangePassword: false,
      subscriptions: [],
    },
  };

  const staffUser = {
    id: 'usr-staff-prod-1',
    email: 'staff@messmate.local',
    passwordHash: staffPasswordHash,
    role: 'STAFF',
    isActive: true,
    lastLogin: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    customer: null,
    staff: {
      id: 'staff-prod-1',
      userId: 'usr-staff-prod-1',
      staffCode: 'STF-01',
      name: 'Ramesh Staff',
      phone: '9822445566',
      isActive: true,
    },
  };

  const adminUser = {
    id: 'usr-admin-prod-1',
    email: 'owner@messmate.local',
    passwordHash: adminPasswordHash,
    role: 'SUPER_ADMIN',
    isActive: true,
    lastLogin: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    customer: null,
    staff: null,
  };

  const allUsers = [custUser, staffUser, adminUser];

  let simulateMissingUserMustChangeCol = false;
  let simulateDbDown = false;
  let simulateOtherSchemaError = false;

  const makeP2022 = (column = 'User.must_change_password') => {
    const err = new Error(`The column \`${column}\` does not exist in the current database.`);
    err.code = 'P2022';
    err.meta = { column };
    return err;
  };

  const makeDbInitError = () => {
    const err = new Error("Can't reach database server at `db.example.supabase.co:5432`");
    err.name = 'PrismaClientInitializationError';
    err.code = 'P1001';
    return err;
  };

  const origBusinessFindFirst = prisma.businessSettings.findFirst;
  const origCustomerFindMany = prisma.customer.findMany;
  const origCustomerFindFirst = prisma.customer.findFirst;
  const origStaffFindFirst = prisma.staff.findFirst;
  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindMany = prisma.user.findMany;
  const origUserUpdate = prisma.user.update;
  const origAuditCreate = prisma.auditLog.create;

  prisma.businessSettings.findFirst = async () => {
    if (simulateDbDown) throw makeDbInitError();
    if (simulateOtherSchemaError) throw makeP2022('BusinessSettings.non_existent');
    return { id: 'default', phone: '9209184035' };
  };

  prisma.customer.findMany = async (args) => {
    if (simulateDbDown) throw makeDbInitError();
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022('User.must_change_password');
    }
    const orList = args?.where?.OR || [];
    const phones = orList.map((o) => o.phone).filter((p) => typeof p === 'string');
    const containsPhones = orList.map((o) => o.phone?.contains).filter(Boolean);
    const code = args?.where?.customerCode;
    return allUsers
      .filter(
        (u) =>
          u.customer &&
          (phones.includes(u.customer.phone) ||
            containsPhones.some((needle) => String(u.customer.phone || '').includes(needle)) ||
            (code && u.customer.customerCode === code))
      )
      .map((matched) => ({
        ...matched.customer,
        user: { ...matched },
      }));
  };

  prisma.customer.findFirst = async (args) => {
    const list = await prisma.customer.findMany(args);
    return list[0] || null;
  };

  prisma.staff.findFirst = async (args) => {
    if (simulateDbDown) throw makeDbInitError();
    if (simulateMissingUserMustChangeCol && args?.include?.user?.include) {
      throw makeP2022('User.must_change_password');
    }
    const phones = (args?.where?.OR || []).map((o) => o.phone).filter(Boolean);
    const matched = allUsers.find((u) => u.staff && phones.includes(u.staff.phone));
    if (!matched) return null;
    return {
      ...matched.staff,
      user: { ...matched },
    };
  };

  prisma.user.findUnique = async (args) => {
    if (simulateDbDown) throw makeDbInitError();
    if (simulateMissingUserMustChangeCol && !args?.select) {
      throw makeP2022('User.must_change_password');
    }
    const matched = allUsers.find(
      (u) =>
        (args?.where?.id && u.id === args.where.id) ||
        (args?.where?.email && u.email === args.where.email)
    );
    return matched ? { ...matched } : null;
  };

  prisma.user.findMany = async (args) => {
    if (simulateDbDown) throw makeDbInitError();
    if (simulateMissingUserMustChangeCol && !args?.select) {
      throw makeP2022('User.must_change_password');
    }
    if (args?.where?.role?.in) {
      return allUsers.filter((u) => args.where.role.in.includes(u.role)).map((u) => ({ ...u }));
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
    const matched = allUsers.find((u) => u.id === args?.where?.id);
    if (matched) matched.lastLogin = args?.data?.lastLogin || new Date();
    return matched ? { ...matched } : null;
  };

  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-login-1', ...data });

  const origJwtSecret = process.env.JWT_SECRET;

  try {
    await t.test('1-5. Valid customer login (without +91, with +91), invalid password, unknown mobile & valid JWT', async () => {
      // Without +91
      const resOk = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(resOk.status, 200);
      const bodyOk = await resOk.json();
      assert.equal(bodyOk.success, true);
      assert.ok(bodyOk.data.token);
      assert.equal(verifyToken(bodyOk.data.token).userId, custUser.id);
      assert.equal(bodyOk.data.user.role, 'CUSTOMER');

      // With +91 and spaces
      const resPlus91 = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '+91 9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(resPlus91.status, 200);

      // Invalid password
      const resBadPw = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822112233', password: 'WrongPassword!', loginMode: 'CUSTOMER' },
      });
      assert.equal(resBadPw.status, 401);
      assert.equal((await resBadPw.json()).code, 'INVALID_PASSWORD');

      // Unknown mobile
      const resUnknown = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9999900001', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(resUnknown.status, 401);
      assert.equal((await resUnknown.json()).code, 'ACCOUNT_NOT_FOUND');
    });

    await t.test('6. Existing customer, staff & admin login succeed via schema fallback when User.must_change_password is missing (P2022)', async () => {
      simulateMissingUserMustChangeCol = true;

      const custRes = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      assert.equal(custRes.status, 200);
      const custBody = await custRes.json();
      assert.ok(custBody.data.token);

      // Session restoration (/api/auth/me) also works with missing User.must_change_password
      const meRes = await dispatchRequest(app, {
        method: 'GET',
        url: '/api/auth/me',
        headers: { Authorization: `Bearer ${custBody.data.token}` },
      });
      assert.equal(meRes.status, 200);
      assert.equal((await meRes.json()).data.user.id, custUser.id);

      // Admin email login succeeds even when column is missing
      const adminRes = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: 'owner@messmate.local', password: 'AdminPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(adminRes.status, 200);
      assert.equal((await adminRes.json()).data.user.role, 'SUPER_ADMIN');

      // Staff phone login succeeds even when column is missing
      const staffRes = await dispatchRequest(app, {
        url: '/api/auth/login',
        body: { emailOrPhone: '9822445566', password: 'StaffPass@2026', loginMode: 'ADMIN' },
      });
      assert.equal(staffRes.status, 200);
      assert.equal((await staffRes.json()).data.user.role, 'STAFF');

      simulateMissingUserMustChangeCol = false;
    });

    await t.test('7-10. Missing JWT_SECRET, DB unavailable & unexpected Prisma errors return safe 503 without leaking secrets/stack', async () => {
      // Missing JWT_SECRET
      delete process.env.JWT_SECRET;
      const resNoJwt = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.0.1.1',
        body: { emailOrPhone: '9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      process.env.JWT_SECRET = origJwtSecret;
      assert.equal(resNoJwt.status, 503);
      const noJwtBody = await resNoJwt.json();
      assert.equal(noJwtBody.code, 'AUTH_SERVICE_MISCONFIGURED');
      assert.doesNotMatch(JSON.stringify(noJwtBody), /JWT_SECRET|FATAL SECURITY ERROR/i);

      // Database connection failure
      simulateDbDown = true;
      const resDbDown = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.0.1.2',
        body: { emailOrPhone: '9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      simulateDbDown = false;
      assert.equal(resDbDown.status, 503);
      const dbDownBody = await resDbDown.json();
      assert.equal(dbDownBody.code, 'DATABASE_UNAVAILABLE');
      assert.doesNotMatch(JSON.stringify(dbDownBody), /supabase\.co|5432/i);

      // Non-User P2022 schema error
      simulateOtherSchemaError = true;
      const resSchemaErr = await dispatchRequest(app, {
        url: '/api/auth/login',
        ip: '10.0.1.3',
        body: { emailOrPhone: '9822112233', password: 'CustPass@2026', loginMode: 'CUSTOMER' },
      });
      simulateOtherSchemaError = false;
      assert.equal(resSchemaErr.status, 503);
      const schemaBody = await resSchemaErr.json();
      assert.equal(schemaBody.code, 'SERVICE_CONFIGURATION_ERROR');
      assert.doesNotMatch(JSON.stringify(schemaBody), /BusinessSettings\.non_existent/i);
    });
  } finally {
    process.env.JWT_SECRET = origJwtSecret;
    prisma.businessSettings.findFirst = origBusinessFindFirst;
    prisma.customer.findMany = origCustomerFindMany;
    prisma.customer.findFirst = origCustomerFindFirst;
    prisma.staff.findFirst = origStaffFindFirst;
    prisma.user.findUnique = origUserFindUnique;
    prisma.user.findMany = origUserFindMany;
    prisma.user.update = origUserUpdate;
    prisma.auditLog.create = origAuditCreate;
  }
});
