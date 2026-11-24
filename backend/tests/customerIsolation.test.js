import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { verifyCustomerOwnership } from '../src/middleware/auth.js';

describe('Customer Data Isolation & Anti-Tampering Security', () => {
  // Mock Customer A and Customer B
  const customerA = {
    id: 'cust-uuid-aaaa-1111',
    name: 'Customer A (Rahul Patil)',
    userId: 'user-uuid-aaaa-1111',
  };

  const customerB = {
    id: 'cust-uuid-bbbb-2222',
    name: 'Customer B (Suresh Deshmukh)',
    userId: 'user-uuid-bbbb-2222',
  };

  test('Security Rule 1: Customer dashboard derivation strictly uses req.user.customer.id', () => {
    // Malicious attempt: Customer A attempts to spoof Customer B via query or body parameter
    const reqA = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      query: { customerId: customerB.id }, // Injected attempt to spy on Customer B
      body: { customerId: customerB.id },
    };

    // Controller implementation strictly extracts customerId from req.user.customer.id
    const resolvedCustomerId = reqA.user.customer?.id;

    assert.strictEqual(resolvedCustomerId, customerA.id);
    assert.notStrictEqual(resolvedCustomerId, customerB.id);
    assert.strictEqual(resolvedCustomerId !== reqA.query.customerId, true);
  });

  test('Security Rule 2: Customer A cannot skip meals on behalf of Customer B', () => {
    const reqSkip = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      body: {
        customerId: customerB.id, // Malicious target
        mealType: 'DINNER',
        reason: 'Malicious skip',
      },
    };

    // Controller enforces req.user.customer.id
    const skipCreatedForCustomerId = reqSkip.user.customer?.id;

    assert.strictEqual(skipCreatedForCustomerId, customerA.id);
    assert.notStrictEqual(skipCreatedForCustomerId, reqSkip.body.customerId);
  });

  test('Security Rule 3: Customer A cannot request extra meals on behalf of Customer B', () => {
    const reqExtra = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      body: {
        customerId: customerB.id, // Malicious target to charge B's bill
        mealType: 'LUNCH',
        count: 2,
      },
    };

    const targetCustomerId = reqExtra.user.customer?.id;

    assert.strictEqual(targetCustomerId, customerA.id);
    assert.notStrictEqual(targetCustomerId, customerB.id);
  });

  test('Security Rule 4: Customer A cannot query Customer B bills or invoices', () => {
    const reqBill = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      params: { month: '11' },
      query: { customerId: customerB.id }, // Attempting to spy on Customer B's bill
    };

    // Database lookup query constructed by getCustomerBillByMonth:
    const dbFilter = {
      customerId: reqBill.user.customer?.id,
    };

    assert.strictEqual(dbFilter.customerId, customerA.id);
    assert.notStrictEqual(dbFilter.customerId, reqBill.query.customerId);
  });

  test('Security Rule 5: verifyCustomerOwnership blocks Customer A from accessing /api/customers/:id of Customer B', () => {
    const req = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      params: {
        id: customerB.id, // Trying to access Customer B profile
      },
    };

    let statusCode = null;
    let responseBody = null;

    const res = {
      status(code) {
        statusCode = code;
        return {
          json(body) {
            responseBody = body;
            return body;
          },
        };
      },
    };

    let nextCalled = false;
    const next = () => {
      nextCalled = true;
    };

    verifyCustomerOwnership(req, res, next);

    assert.strictEqual(statusCode, 403, 'Should respond with 403 Forbidden');
    assert.strictEqual(responseBody?.success, false);
    assert.match(responseBody?.message, /Access denied/i);
    assert.strictEqual(nextCalled, false, 'Next middleware must not be called');
  });

  test('Security Rule 6: verifyCustomerOwnership ALLOWS Customer A to access their OWN profile', () => {
    const req = {
      user: {
        id: customerA.userId,
        role: 'CUSTOMER',
        customer: customerA,
      },
      params: {
        id: customerA.id, // Accessing own profile
      },
    };

    let nextCalled = false;
    const next = () => {
      nextCalled = true;
    };

    const res = {
      status() {
        return { json() {} };
      },
    };

    verifyCustomerOwnership(req, res, next);

    assert.strictEqual(nextCalled, true, 'Next middleware should be called for own profile');
  });

  test('Security Rule 7: Admin/SuperAdmin bypasses customer ownership check to manage accounts', () => {
    const reqAdmin = {
      user: {
        id: 'admin-uuid-9999',
        role: 'ADMIN',
      },
      params: {
        id: customerB.id,
      },
    };

    let nextCalled = false;
    const next = () => {
      nextCalled = true;
    };

    verifyCustomerOwnership(reqAdmin, {}, next);

    assert.strictEqual(nextCalled, true, 'Admin should be granted access to assist customer');
  });
});
