/**
 * COMPREHENSIVE CUSTOMER REGISTRATION & AUTH QA TEST SUITE
 * Baramati Messwala (बारामतीचा डबेवाला)
 * 
 * Executes 18 end-to-end integration test scenarios against the isolated staging database:
 * 1. New customer registration.
 * 2. Valid mobile number.
 * 3. Invalid mobile number.
 * 4. Missing required name.
 * 5. Weak password rejection.
 * 6. Duplicate mobile number rejection.
 * 7. Duplicate email rejection.
 * 8. CustomerCode collision handling.
 * 9. Two simultaneous registrations (concurrency test).
 * 10. Password hash verification.
 * 11. CUSTOMER role verification.
 * 12. Account approval status verification.
 * 13. Login using registered mobile.
 * 14. Login using registered password.
 * 15. Customer dashboard access.
 * 16. Customer denied admin access.
 * 17. Registration with Marathi name.
 * 18. API error handling.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Explicitly load staging environment
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

// 2. Strict Database Safety Gate
const dbUrl = process.env.DATABASE_URL || '';
let dbHost = 'unknown';
try {
  const urlObj = new URL(dbUrl.replace(/^postgresql:\/\//, 'http://'));
  dbHost = urlObj.host;
} catch {
  dbHost = 'unparseable';
}

console.log('====================================================');
console.log(`[QA SUITE SAFETY GATE] Target DB Host: ${dbHost}`);
console.log('====================================================');

const PRODUCTION_HOST = 'kaiimhojwfgefbkiwzkm.supabase.co';
if (dbHost.includes(PRODUCTION_HOST) || dbUrl.includes(PRODUCTION_HOST)) {
  console.error('\n❌ FATAL SAFETY ABORT: Tests cannot run against production Supabase database.');
  process.exit(1);
}

// Dynamic imports after env has been loaded
const { default: app } = await import('../src/app.js');
const { default: prisma } = await import('../src/config/db.js');
const { parseMaxSequence } = await import('../src/utils/customerCodeGenerator.js');

describe('MessMate – Complete Customer Registration & QA Audit (Staging DB)', () => {
  let server = null;
  let baseUrl = '';

  // Track created test IDs for safe cleanup
  const createdUserIds = [];
  const createdCustomerIds = [];

  before(async () => {
    // Start HTTP server on dynamic ephemeral port
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        console.log(`🚀 QA Test Server running at: ${baseUrl}`);
        resolve();
      });
    });

    // Ensure sample plan exists for registration tests
    const existingPlan = await prisma.subscriptionPlan.findFirst({ where: { name: 'Monthly Veg Regular' } });
    if (!existingPlan) {
      await prisma.subscriptionPlan.create({
        data: {
          code: 'MVR-01',
          name: 'Monthly Veg Regular',
          description: 'Standard plan for QA tests',
          price: 2500.0,
          durationDays: 30,
          planType: 'MONTHLY',
          includedMeals: ['LUNCH', 'DINNER'],
          isActive: true,
        },
      });
    }

    // Ensure Business Settings exist for dashboard tests
    const existingSettings = await prisma.businessSettings.findFirst();
    if (!existingSettings) {
      await prisma.businessSettings.create({
        data: {
          businessName: 'बारामतीचा डबेवाला (Staging)',
          phone: '9209184035',
          email: 'staging@baramatimesswala.com',
          address: 'Baramati, Maharashtra',
        },
      });
    }
  });

  after(async () => {
    // Clean up created records in staging DB
    try {
      if (createdCustomerIds.length > 0) {
        await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
        await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch (e) {
      console.warn('Cleanup notice:', e.message);
    } finally {
      if (server) server.close();
      await prisma.$disconnect();
    }
  });

  // Helper fetch function
  const apiCall = async (endpoint, options = {}) => {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  };

  // --------------------------------------------------------------------------
  // TEST 1: New customer registration
  // --------------------------------------------------------------------------
  let primaryTestPhone = '9999910001';
  let primaryCustomerCode = '';
  let primaryCustomerId = '';
  let primaryUserId = '';

  test('Test 1: New customer registration (Standard flow)', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Sachin Ramesh Tendulkar',
        phone: primaryTestPhone,
        email: 'sachin.t@cricket.in',
        address: 'Bandra West, Mumbai / Baramati Campus',
      },
    });

    assert.strictEqual(res.status, 201, `Expected HTTP 201, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.status, 'PENDING_APPROVAL');
    assert.ok(res.data.customer, 'Response must contain customer object');
    assert.match(res.data.customer.customerCode, /^BMW-\d{4}-\d{3,}$/);

    primaryCustomerCode = res.data.customer.customerCode;
    primaryCustomerId = res.data.customer.id;
    primaryUserId = res.data.data?.user?.id;

    createdCustomerIds.push(primaryCustomerId);
    if (primaryUserId) createdUserIds.push(primaryUserId);
  });

  // --------------------------------------------------------------------------
  // TEST 2: Valid mobile number formatting (+91, hyphens, spaces)
  // --------------------------------------------------------------------------
  test('Test 2: Valid mobile number normalization (+91, spaces, hyphens)', async () => {
    const formattedPhone = '+91 99999-10002';
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Sunil Manohar Gavaskar',
        phone: formattedPhone,
        address: 'Baramati Hostels',
      },
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.customer.phone, '9999910002', 'Must normalize to clean 10 digits');
    createdCustomerIds.push(res.data.customer.id);
    if (res.data.data?.user?.id) createdUserIds.push(res.data.data.user.id);
  });

  // --------------------------------------------------------------------------
  // TEST 3: Invalid mobile number rejection
  // --------------------------------------------------------------------------
  test('Test 3: Invalid mobile number rejection (<10 digits, invalid prefix)', async () => {
    // 9 digits
    const res1 = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Invalid Phone User', phone: '982212345' },
    });
    assert.strictEqual(res1.status, 400);
    assert.strictEqual(res1.data.success, false);

    // Starts with 1 (not 6, 7, 8, or 9)
    const res2 = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Invalid Phone User 2', phone: '1234567890' },
    });
    assert.strictEqual(res2.status, 400);
    assert.strictEqual(res2.data.success, false);
  });

  // --------------------------------------------------------------------------
  // TEST 4: Missing required name
  // --------------------------------------------------------------------------
  test('Test 4: Missing required name rejection', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: '   ', phone: '9999910004' },
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.success, false);
    assert.match(res.data.message, /नाव/i);
  });

  // --------------------------------------------------------------------------
  // TEST 5: Weak password rejection
  // --------------------------------------------------------------------------
  test('Test 5: Weak password rejection (trivial sequence & phone matching)', async () => {
    const testPhone = '9999910005';

    // 1. Trivial sequence "123456"
    const res1 = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Weak Pass 1', phone: testPhone, password: '123456' },
    });
    assert.strictEqual(res1.status, 400);
    assert.match(res1.data.message, /सोपा पासवर्ड|simple sequence/i);

    // 2. Contains phone number
    const res2 = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Weak Pass 2', phone: testPhone, password: `Pass${testPhone}` },
    });
    assert.strictEqual(res2.status, 400);
    assert.match(res2.data.message, /मोबाईल नंबर|mobile number/i);

    // 3. Less than 6 characters
    const res3 = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Weak Pass 3', phone: testPhone, password: '12345' },
    });
    assert.strictEqual(res3.status, 400);
    assert.match(res3.data.message, /किमान ६|at least 6/i);
  });

  // --------------------------------------------------------------------------
  // TEST 6: Duplicate mobile number rejection (HTTP 409)
  // --------------------------------------------------------------------------
  test('Test 6: Duplicate mobile number rejection', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Duplicate Phone Attempt',
        phone: primaryTestPhone, // Already registered in Test 1
      },
    });

    assert.strictEqual(res.status, 409, `Expected 409, got ${res.status}`);
    assert.strictEqual(res.data.success, false);
    assert.match(res.data.message, /आधीच खाते अस्तित्वात आहे|already exists/i);
  });

  // --------------------------------------------------------------------------
  // TEST 7: Duplicate email rejection (HTTP 409)
  // --------------------------------------------------------------------------
  test('Test 7: Duplicate email rejection', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Duplicate Email Attempt',
        phone: '9999910007',
        email: 'sachin.t@cricket.in', // Already registered in Test 1
      },
    });

    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.data.success, false);
    assert.match(res.data.message, /ईमेल|email/i);
  });

  // --------------------------------------------------------------------------
  // TEST 8: CustomerCode sequence helper and parsing
  // --------------------------------------------------------------------------
  test('Test 8: CustomerCode sequence parsing handles gaps and non-numeric safely', () => {
    const currentYear = new Date().getFullYear();
    const prefix = `BMW-${currentYear}-`;
    const sampleCodes = [
      { customerCode: `${prefix}001` },
      { customerCode: `${prefix}002` },
      { customerCode: `${prefix}045` },
      { customerCode: `${prefix}010` },
      { customerCode: `BMW-2024-999` }, // older year should be ignored
      { customerCode: `${prefix}CUSTOM-CODE` }, // non-numeric suffix
    ];

    const maxSeq = parseMaxSequence(sampleCodes, prefix);
    assert.strictEqual(maxSeq, 45, 'Should correctly compute highest numeric sequence (45)');
  });

  // --------------------------------------------------------------------------
  // TEST 9: Two simultaneous registrations (Concurrency test)
  // --------------------------------------------------------------------------
  test('Test 9: Two simultaneous concurrent registrations generate distinct unique codes', async () => {
    const req1 = apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Concurrent User Alpha', phone: '9999910008' },
    });
    const req2 = apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Concurrent User Beta', phone: '9999910009' },
    });

    const [res1, res2] = await Promise.all([req1, req2]);

    assert.strictEqual(res1.status, 201, `User 1 failed: ${JSON.stringify(res1.data)}`);
    assert.strictEqual(res2.status, 201, `User 2 failed: ${JSON.stringify(res2.data)}`);

    const code1 = res1.data.customer.customerCode;
    const code2 = res2.data.customer.customerCode;

    assert.notStrictEqual(code1, code2, `Concurrent customer codes must be unique! Both got: ${code1}`);

    createdCustomerIds.push(res1.data.customer.id, res2.data.customer.id);
    if (res1.data.data?.user?.id) createdUserIds.push(res1.data.data.user.id);
    if (res2.data.data?.user?.id) createdUserIds.push(res2.data.data.user.id);
  });

  // --------------------------------------------------------------------------
  // TEST 10: Password hash verification in database
  // --------------------------------------------------------------------------
  test('Test 10: Password hash verification (Never stores plaintext)', async () => {
    const customPass = 'StrongPass@2026#';
    const testPhone = '9999910010';

    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Bcrypt Hash Test', phone: testPhone, password: customPass },
    });

    assert.strictEqual(res.status, 201);
    const userId = res.data.data.user.id;
    createdCustomerIds.push(res.data.customer.id);
    createdUserIds.push(userId);

    const userInDb = await prisma.user.findUnique({ where: { id: userId } });
    assert.ok(userInDb, 'User must exist in DB');
    assert.ok(userInDb.passwordHash.startsWith('$2'), 'Password must be hashed with bcrypt ($2a or $2b)');
    assert.notStrictEqual(userInDb.passwordHash, customPass, 'Plaintext password must NEVER be stored');

    const matches = await bcrypt.compare(customPass, userInDb.passwordHash);
    assert.strictEqual(matches, true, 'bcrypt.compare must validate custom password');
  });

  // --------------------------------------------------------------------------
  // TEST 11: CUSTOMER role verification
  // --------------------------------------------------------------------------
  test('Test 11: CUSTOMER role strictly assigned (Role injection ignored)', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Hacker Role Injector',
        phone: '9999910011',
        role: 'SUPER_ADMIN', // Malicious attempt to inject ADMIN role
      },
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.data.user.role, 'CUSTOMER', 'Role must remain CUSTOMER');

    const userInDb = await prisma.user.findUnique({ where: { id: res.data.data.user.id } });
    assert.strictEqual(userInDb.role, 'CUSTOMER');

    createdCustomerIds.push(res.data.customer.id);
    createdUserIds.push(res.data.data.user.id);
  });

  // --------------------------------------------------------------------------
  // TEST 12: Account approval status (PENDING_APPROVAL by default)
  // --------------------------------------------------------------------------
  test('Test 12: Account approval status is PENDING_APPROVAL on registration', async () => {
    const customerInDb = await prisma.customer.findUnique({ where: { id: primaryCustomerId } });
    assert.ok(customerInDb);
    assert.strictEqual(customerInDb.status, 'PENDING_APPROVAL');
  });

  // --------------------------------------------------------------------------
  // TEST 13 & 14: Customer login with mobile and password (after approval)
  // --------------------------------------------------------------------------
  let customerAuthToken = '';

  test('Test 13: Customer login rejected while in PENDING_APPROVAL', async () => {
    const res = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { phone: primaryTestPhone, password: primaryTestPhone },
    });

    assert.strictEqual(res.status, 403, 'Should be 403 while PENDING_APPROVAL');
    assert.strictEqual(res.data.code, 'PENDING_APPROVAL');
  });

  test('Test 14: Customer login succeeds after Admin approves account', async () => {
    // Simulate Admin approving the customer
    await prisma.customer.update({
      where: { id: primaryCustomerId },
      data: { status: 'ACTIVE' },
    });

    // Login with initial password (10-digit phone)
    const res = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { phone: primaryTestPhone, password: primaryTestPhone },
    });

    assert.strictEqual(res.status, 200, `Login should succeed with HTTP 200: ${JSON.stringify(res.data)}`);
    assert.strictEqual(res.data.success, true);
    assert.ok(res.data.data.token, 'Must return JWT auth token');
    assert.strictEqual(res.data.data.user.role, 'CUSTOMER');

    customerAuthToken = res.data.data.token;
  });

  // --------------------------------------------------------------------------
  // TEST 15: Customer dashboard access
  // --------------------------------------------------------------------------
  test('Test 15: Customer dashboard access with valid customer token', async () => {
    const res = await apiCall('/api/customer/dashboard', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${customerAuthToken}`,
      },
    });

    assert.strictEqual(res.status, 200, `Expected 200 OK: ${JSON.stringify(res.data)}`);
    assert.strictEqual(res.data.success, true);
  });

  // --------------------------------------------------------------------------
  // TEST 16: Customer denied admin access (RBAC guard)
  // --------------------------------------------------------------------------
  test('Test 16: Customer denied admin access (HTTP 403 Forbidden)', async () => {
    const res = await apiCall('/api/admin/dashboard-stats', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${customerAuthToken}`,
      },
    });

    assert.strictEqual(res.status, 403, 'Customer must be rejected from admin dashboard with HTTP 403');
    assert.strictEqual(res.data.success, false);
  });

  // --------------------------------------------------------------------------
  // TEST 17: Registration with Marathi name (Unicode support)
  // --------------------------------------------------------------------------
  test('Test 17: Registration with Marathi Unicode name', async () => {
    const marathiName = 'ज्ञानेश्वर विठ्ठल तुकाराम पाटील';
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: marathiName,
        phone: '9999910017',
        address: 'मु. पो. बारामती, जि. पुणे',
      },
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.customer.name, marathiName, 'Marathi name must be stored intact without corruption');

    createdCustomerIds.push(res.data.customer.id);
    if (res.data.data?.user?.id) createdUserIds.push(res.data.data.user.id);
  });

  // --------------------------------------------------------------------------
  // TEST 18: API error handling structure
  // --------------------------------------------------------------------------
  test('Test 18: API error handling returns consistent standard JSON', async () => {
    const res = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {},
    });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(typeof res.data, 'object');
    assert.strictEqual(res.data.success, false);
    assert.ok(res.data.message, 'Must return clear human-readable error message');
  });

  // --------------------------------------------------------------------------
  // TEST 19: Login mobile formatting normalization (+91, 0, 0091, spaces)
  // --------------------------------------------------------------------------
  test('Test 19: Login accepts formatted valid Indian mobile numbers (+91, leading 0, spaces)', async () => {
    const formats = [
      `+91 ${primaryTestPhone}`,
      `0${primaryTestPhone}`,
      `0091 ${primaryTestPhone.slice(0, 5)}-${primaryTestPhone.slice(5)}`,
    ];

    for (const phoneInput of formats) {
      const res = await apiCall('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: phoneInput, password: primaryTestPhone },
      });
      assert.strictEqual(res.status, 200, `Format "${phoneInput}" must log in: ${JSON.stringify(res.data)}`);
      assert.ok(res.data.data?.token);
    }
  });

  // --------------------------------------------------------------------------
  // TEST 20: Login rejects invalid mobile format with INVALID_MOBILE_FORMAT
  // --------------------------------------------------------------------------
  test('Test 20: Login rejects invalid mobile format with 400 INVALID_MOBILE_FORMAT', async () => {
    const invalids = ['9999', '1234567890', `${primaryTestPhone}999`];
    for (const badInput of invalids) {
      const res = await apiCall('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: badInput, password: 'SomePassword@123' },
      });
      assert.strictEqual(res.status, 400, `Input "${badInput}" expected 400, got ${res.status}`);
      assert.strictEqual(res.data.code, 'INVALID_MOBILE_FORMAT');
    }
  });

  // --------------------------------------------------------------------------
  // TEST 21: Granular distinction between ACCOUNT_NOT_FOUND & INVALID_PASSWORD
  // --------------------------------------------------------------------------
  test('Test 21: Login returns distinct ACCOUNT_NOT_FOUND vs INVALID_PASSWORD errors', async () => {
    const notFoundRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { emailOrPhone: '9999999999', password: 'SomePassword@123' },
    });
    assert.strictEqual(notFoundRes.status, 401);
    assert.strictEqual(notFoundRes.data.code, 'ACCOUNT_NOT_FOUND');

    const wrongPassRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { emailOrPhone: primaryTestPhone, password: 'WrongPassword@999' },
    });
    assert.strictEqual(wrongPassRes.status, 401);
    assert.strictEqual(wrongPassRes.data.code, 'INVALID_PASSWORD');
  });

  // --------------------------------------------------------------------------
  // TEST 22: Admin UI / API verification flow & Disabled account guard
  // --------------------------------------------------------------------------
  test('Test 22: Admin approves pending customer via verify-status API, then Suspended returns ACCOUNT_DISABLED', async () => {
    // 1. Register a fresh pending customer
    const flowPhone = '9999910022';
    const regRes = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: { name: 'Approval Flow User', phone: flowPhone },
    });
    assert.strictEqual(regRes.status, 201);
    const custId = regRes.data.customer.id;
    createdCustomerIds.push(custId);
    if (regRes.data.data?.user?.id) createdUserIds.push(regRes.data.data.user.id);

    // 2. Verify Admin Login
    const adminRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { emailOrPhone: 'admin@baramatimesswala.com', password: 'Admin@123' },
    });
    assert.strictEqual(adminRes.status, 200, 'Admin staging login must succeed');
    const adminToken = adminRes.data.data.token;

    // 3. Pending customer is visible in /api/customers?status=PENDING_APPROVAL
    const listRes = await apiCall('/api/customers?status=PENDING_APPROVAL&limit=100', {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(listRes.status, 200);
    assert.ok(listRes.data.data.customers.some((c) => c.id === custId), 'Pending customer must be listed');

    // 4. Record admin-verified registration payment, then approve via verify-status endpoint
    const payRes = await apiCall('/api/payments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { customerId: custId, amount: 3500, paymentMethod: 'UPI', transactionRef: `QA-REG-${Date.now()}` },
    });
    assert.strictEqual(payRes.status, 201);

    const approveRes = await apiCall(`/api/customers/${custId}/verify-status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'ACTIVE' },
    });
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.data.data.customer.status, 'ACTIVE');

    // 5. Customer can now log in
    const loginRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { emailOrPhone: flowPhone, password: flowPhone },
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginRes.data.data.token);

    // 6. Suspend customer -> Login returns 403 ACCOUNT_DISABLED
    const suspendRes = await apiCall(`/api/customers/${custId}/verify-status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'SUSPENDED', reason: 'QA test suspension' },
    });
    assert.strictEqual(suspendRes.status, 200);

    const disabledLoginRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { emailOrPhone: flowPhone, password: flowPhone },
    });
    assert.strictEqual(disabledLoginRes.status, 403);
    assert.strictEqual(disabledLoginRes.data.code, 'ACCOUNT_DISABLED');
  });
});
