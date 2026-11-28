import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import net from 'net';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';

/**
 * Standard Node.js IncomingMessage / ServerResponse in-memory HTTP dispatcher.
 * Full Express lifecycle: Helmet, CORS, body-parser, auth, and verifyCustomerOwnership.
 */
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

    if (payload) {
      req.push(Buffer.from(payload));
    }
    req.push(null);
  });
}

describe('Real HTTP Integration Isolation Tests: Customer A vs Customer B & Admin Access', () => {
  let originalFindUnique;
  let originalCustomerFindUnique;

  const customerA = {
    id: 'cust-uuid-aaaa-1111',
    userId: 'user-uuid-aaaa-1111',
    name: 'Customer A (Rahul Patil)',
    phone: '9822114455',
  };

  const customerB = {
    id: 'cust-uuid-bbbb-2222',
    userId: 'user-uuid-bbbb-2222',
    name: 'Customer B (Suresh Deshmukh)',
    phone: '9822998877',
  };

  const adminUser = {
    id: 'user-uuid-admin-9999',
    email: 'admin@baramatimesswala.com',
    role: 'ADMIN',
  };

  let tokenA;
  let tokenB;
  let tokenAdmin;

  before(() => {
    // 1. Generate real signed JWT tokens
    tokenA = generateToken({ userId: customerA.userId, email: 'customer.a@test.com', role: 'CUSTOMER' });
    tokenB = generateToken({ userId: customerB.userId, email: 'customer.b@test.com', role: 'CUSTOMER' });
    tokenAdmin = generateToken({ userId: adminUser.id, email: adminUser.email, role: 'ADMIN' });

    // 2. Safe local stubbing of Prisma queries to avoid external network/db calls
    originalFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async ({ where }) => {
      if (where.id === customerA.userId) {
        return {
          id: customerA.userId,
          email: 'customer.a@test.com',
          role: 'CUSTOMER',
          isActive: true,
          customer: customerA,
        };
      }
      if (where.id === customerB.userId) {
        return {
          id: customerB.userId,
          email: 'customer.b@test.com',
          role: 'CUSTOMER',
          isActive: true,
          customer: customerB,
        };
      }
      if (where.id === adminUser.id) {
        return {
          id: adminUser.id,
          email: adminUser.email,
          role: 'ADMIN',
          isActive: true,
          customer: null,
        };
      }
      return null;
    };

    originalCustomerFindUnique = prisma.customer.findUnique;
    prisma.customer.findUnique = async ({ where }) => {
      if (where.id === customerA.id) return { ...customerA, subscriptions: [], attendance: [], invoices: [], payments: [], extraMeals: [], complaints: [], feedback: [] };
      if (where.id === customerB.id) return { ...customerB, subscriptions: [], attendance: [], invoices: [], payments: [], extraMeals: [], complaints: [], feedback: [] };
      return null;
    };
  });

  after(() => {
    prisma.user.findUnique = originalFindUnique;
    prisma.customer.findUnique = originalCustomerFindUnique;
  });

  test('HTTP Isolation 1: Customer A gets 403 when trying to access Customer B profile (:id)', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/${customerB.id}`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 2: Customer A gets 403 when querying Customer B dashboard (?customerId=)', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/dashboard?customerId=${customerB.id}`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 3: Customer A gets 403 when querying Customer B day detail (?customerId=)', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/day/2026-11-25?customerId=${customerB.id}`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 4: Customer A gets 403 when attempting to skip meal for Customer B', async () => {
    const res = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/customer/skip`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: {
        customerId: customerB.id,
        mealType: 'DINNER',
        date: '2026-11-25',
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 5: Customer A gets 403 when attempting extra meal for Customer B', async () => {
    const res = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/customer/extra`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: {
        customerId: customerB.id,
        mealType: 'LUNCH',
        quantity: 2,
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 6: Customer A gets 403 when submitting feedback on behalf of Customer B', async () => {
    const res = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/customer/feedback`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: {
        customerId: customerB.id,
        rating: 5,
        comments: 'Tampered feedback',
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 7: Customer A gets 403 when requesting Customer B bills (:month?customerId=)', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/bills/11?customerId=${customerB.id}`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    const body = await res.json();
    assert.strictEqual(res.status, 403, 'Must return 403 Forbidden');
    assert.strictEqual(body.success, false);
    assert.match(body.message, /Access denied/i);
  });

  test('HTTP Isolation 8: Customer A CAN access their own profile successfully', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/${customerA.id}`,
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.strictEqual(res.status, 200, 'Must allow Customer A to access own profile');
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data?.customer?.id, customerA.id);
  });

  test('HTTP Isolation 9: Admin can access Customer B profile without 403', async () => {
    const res = await dispatchRequest(app, {
      method: 'GET',
      url: `/api/customer/${customerB.id}`,
      headers: {
        Authorization: `Bearer ${tokenAdmin}`,
      },
    });

    assert.strictEqual(res.status, 200, 'Admin must have access to customer record');
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data?.customer?.id, customerB.id);
  });
});
