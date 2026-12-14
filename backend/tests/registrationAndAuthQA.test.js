
/**
 * COMPREHENSIVE CUSTOMER REGISTRATION & AUTH QA TEST SUITE
 * Baramati Messwala (बारामतीचा डबेवाला)
 *
 * Executes 22 end-to-end integration scenarios against the isolated staging DB.
 *
 * IMPORTANT:
 * - Loads .env.staging explicitly.
 * - Refuses to run against the production Supabase database.
 * - Creates a temporary staging ADMIN for Test 22.
 * - Cleans up test-created records.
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

// --------------------------------------------------------------------------
// 1. LOAD ISOLATED STAGING ENVIRONMENT
// --------------------------------------------------------------------------

dotenv.config({
  path: path.resolve(__dirname, '../.env.staging'),
  override: true,
});

process.env.QA_TEST_MODE = 'true';

// --------------------------------------------------------------------------
// 2. PRODUCTION DATABASE SAFETY GATE
// --------------------------------------------------------------------------

const dbUrl = process.env.DATABASE_URL || '';

let dbHost = 'unknown';

try {
  const urlObj = new URL(
    dbUrl.replace(/^postgresql:\/\//, 'http://')
  );

  dbHost = urlObj.host;
} catch {
  dbHost = 'unparseable';
}

console.log('====================================================');
console.log(`[QA SUITE SAFETY GATE] Target DB Host: ${dbHost}`);
console.log('====================================================');

const PRODUCTION_HOST = 'kaiimhojwfgefbkiwzkm.supabase.co';

if (
  dbHost.includes(PRODUCTION_HOST) ||
  dbUrl.includes(PRODUCTION_HOST)
) {
  console.error(
    '\nFATAL SAFETY ABORT: Tests cannot run against production Supabase.'
  );

  process.exit(1);
}

if (!dbUrl) {
  console.error('FATAL SAFETY ABORT: DATABASE_URL is missing in .env.staging.');
  process.exit(1);
}

// --------------------------------------------------------------------------
// 3. IMPORT APPLICATION AFTER LOADING ENVIRONMENT
// --------------------------------------------------------------------------

const { default: app } = await import('../src/app.js');
const { default: prisma } = await import('../src/config/db.js');

const { parseMaxSequence } = await import(
  '../src/utils/customerCodeGenerator.js'
);

// --------------------------------------------------------------------------
// 4. TEST SUITE
// --------------------------------------------------------------------------

describe(
  'MessMate – Complete Customer Registration & QA Audit (Staging DB)',
  () => {
    let server = null;
    let baseUrl = '';

    const createdUserIds = [];
    const createdCustomerIds = [];

    let qaAdminEmail = '';
    let qaAdminPassword = '';
    let qaAdminId = '';

    // ----------------------------------------------------------------------
    // BEFORE ALL TESTS
    // ----------------------------------------------------------------------

    before(async () => {
      // Start HTTP server on an available local port.
      await new Promise((resolve, reject) => {
        server = http.createServer(app);

        server.once('error', reject);

        server.listen(0, '127.0.0.1', () => {
          const port = server.address().port;

          baseUrl = `http://127.0.0.1:${port}`;

          console.log(`QA Test Server running at: ${baseUrl}`);

          resolve();
        });
      });

      // Ensure sample subscription plan exists.
      const existingPlan = await prisma.subscriptionPlan.findFirst({
        where: {
          name: 'Monthly Veg Regular',
        },
      });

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

      // Ensure business settings exist.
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

      // Create a temporary ADMIN account exclusively for staging QA.
      // Do not use or modify the real production administrator account.
      qaAdminEmail = `qa-admin-${Date.now()}@staging.local`;

      qaAdminPassword = `QA_Admin_${Date.now()}@Safe`;

      const passwordHash = await bcrypt.hash(qaAdminPassword, 12);

      const qaAdmin = await prisma.user.create({
        data: {
          email: qaAdminEmail,
          role: 'ADMIN',
          isActive: true,
          passwordHash,
        },
      });

      qaAdminId = qaAdmin.id;

      createdUserIds.push(qaAdminId);

      console.log('[QA SETUP] Temporary staging admin created.');
    });

    // ----------------------------------------------------------------------
    // AFTER ALL TESTS: CLEANUP
    // ----------------------------------------------------------------------

    after(async () => {
      try {
        // Delete records created by this QA suite only.
        if (createdCustomerIds.length > 0) {
          await prisma.subscription.deleteMany({
            where: {
              customerId: {
                in: createdCustomerIds,
              },
            },
          });

          await prisma.customer.deleteMany({
            where: {
              id: {
                in: createdCustomerIds,
              },
            },
          });
        }

        if (createdUserIds.length > 0) {
          await prisma.auditLog.deleteMany({
            where: {
              userId: {
                in: createdUserIds,
              },
            },
          });

          await prisma.user.deleteMany({
            where: {
              id: {
                in: createdUserIds,
              },
            },
          });
        }

        console.log('[QA CLEANUP] Test records cleanup completed.');
      } catch (error) {
        console.warn('[QA CLEANUP WARNING]:', error.message);
      } finally {
        if (server) {
          await new Promise((resolve) => {
            server.close(resolve);
          });
        }

        await prisma.$disconnect();
      }
    });

    // ----------------------------------------------------------------------
    // API HELPER
    // ----------------------------------------------------------------------

    const apiCall = async (endpoint, options = {}) => {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        ...options,

        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },

        body: options.body
          ? JSON.stringify(options.body)
          : undefined,
      });

      const data = await res.json().catch(() => ({}));

      return {
        status: res.status,
        ok: res.ok,
        data,
      };
    };

    // ----------------------------------------------------------------------
    // SHARED TEST DATA
    // ----------------------------------------------------------------------

    const primaryTestPhone = '9999910001';

    let primaryCustomerCode = '';
    let primaryCustomerId = '';
    let primaryUserId = '';

    let customerAuthToken = '';

    // ----------------------------------------------------------------------
    // TEST 1: NEW CUSTOMER REGISTRATION
    // ----------------------------------------------------------------------

    test(
      'Test 1: New customer registration (Standard flow)',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Sachin Ramesh Tendulkar',
            phone: primaryTestPhone,
            email: 'sachin.t@cricket.in',
            address: 'Bandra West, Mumbai / Baramati Campus',
          },
        });

        assert.strictEqual(
          res.status,
          201,
          `Expected HTTP 201: ${JSON.stringify(res.data)}`
        );

        assert.strictEqual(res.data.success, true);

        assert.strictEqual(
          res.data.status,
          'PENDING_APPROVAL'
        );

        assert.ok(res.data.customer);

        assert.match(
          res.data.customer.customerCode,
          /^BMW-\d{4}-\d{3,}$/
        );

        primaryCustomerCode = res.data.customer.customerCode;
        primaryCustomerId = res.data.customer.id;
        primaryUserId = res.data.data?.user?.id;

        createdCustomerIds.push(primaryCustomerId);

        if (primaryUserId) {
          createdUserIds.push(primaryUserId);
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 2: VALID MOBILE NUMBER NORMALIZATION
    // ----------------------------------------------------------------------

    test(
      'Test 2: Valid mobile number normalization',
      async () => {
        const formattedPhone = '+91 99999-10002';

        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Sunil Manohar Gavaskar',
            phone: formattedPhone,
            address: 'Baramati Hostels',
          },
        });

        assert.strictEqual(
          res.status,
          201,
          JSON.stringify(res.data)
        );

        assert.strictEqual(
          res.data.customer.phone,
          '9999910002'
        );

        createdCustomerIds.push(res.data.customer.id);

        if (res.data.data?.user?.id) {
          createdUserIds.push(res.data.data.user.id);
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 3: INVALID MOBILE NUMBER
    // ----------------------------------------------------------------------

    test(
      'Test 3: Invalid mobile number rejection',
      async () => {
        const res1 = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Invalid Phone User',
            phone: '982212345',
          },
        });

        assert.strictEqual(res1.status, 400);
        assert.strictEqual(res1.data.success, false);

        const res2 = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Invalid Phone User 2',
            phone: '1234567890',
          },
        });

        assert.strictEqual(res2.status, 400);
        assert.strictEqual(res2.data.success, false);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 4: MISSING NAME
    // ----------------------------------------------------------------------

    test(
      'Test 4: Missing required name rejection',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: '   ',
            phone: '9999910004',
          },
        });

        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.data.success, false);

        assert.match(res.data.message, /नाव/i);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 5: WEAK PASSWORD
    // ----------------------------------------------------------------------

    test(
      'Test 5: Weak password rejection',
      async () => {
        const testPhone = '9999910005';

        const res1 = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Weak Pass 1',
            phone: testPhone,
            password: '123456',
          },
        });

        assert.strictEqual(res1.status, 400);

        assert.match(
          res1.data.message,
          /सोपा पासवर्ड|simple sequence/i
        );

        const res2 = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Weak Pass 2',
            phone: testPhone,
            password: `Pass${testPhone}`,
          },
        });

        assert.strictEqual(res2.status, 400);

        assert.match(
          res2.data.message,
          /मोबाईल नंबर|mobile number/i
        );

        const res3 = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Weak Pass 3',
            phone: testPhone,
            password: '12345',
          },
        });

        assert.strictEqual(res3.status, 400);

        assert.match(
          res3.data.message,
          /किमान ६|at least 6/i
        );
      }
    );

    // ----------------------------------------------------------------------
    // TEST 6: DUPLICATE MOBILE
    // ----------------------------------------------------------------------

    test(
      'Test 6: Duplicate mobile number rejection',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Duplicate Phone Attempt',
            phone: primaryTestPhone,
          },
        });

        assert.strictEqual(
          res.status,
          409,
          JSON.stringify(res.data)
        );

        assert.strictEqual(res.data.success, false);

        assert.match(
          res.data.message,
          /आधीच खाते अस्तित्वात आहे|already exists/i
        );
      }
    );

    // ----------------------------------------------------------------------
    // TEST 7: DUPLICATE EMAIL
    // ----------------------------------------------------------------------

    test(
      'Test 7: Duplicate email rejection',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Duplicate Email Attempt',
            phone: '9999910007',
            email: 'sachin.t@cricket.in',
          },
        });

        assert.strictEqual(res.status, 409);
        assert.strictEqual(res.data.success, false);

        assert.match(res.data.message, /ईमेल|email/i);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 8: CUSTOMER CODE SEQUENCE PARSING
    // ----------------------------------------------------------------------

    test(
      'Test 8: CustomerCode sequence parsing',
      () => {
        const currentYear = new Date().getFullYear();

        const prefix = `BMW-${currentYear}-`;

        const sampleCodes = [
          { customerCode: `${prefix}001` },
          { customerCode: `${prefix}002` },
          { customerCode: `${prefix}045` },
          { customerCode: `${prefix}010` },
          { customerCode: 'BMW-2024-999' },
          { customerCode: `${prefix}CUSTOM-CODE` },
        ];

        const maxSeq = parseMaxSequence(
          sampleCodes,
          prefix
        );

        assert.strictEqual(maxSeq, 45);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 9: CONCURRENT REGISTRATIONS
    // ----------------------------------------------------------------------

    test(
      'Test 9: Concurrent registrations generate distinct customer codes',
      async () => {
        const req1 = apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Concurrent User Alpha',
            phone: '9999910008',
          },
        });

        const req2 = apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Concurrent User Beta',
            phone: '9999910009',
          },
        });

        const [res1, res2] = await Promise.all([
          req1,
          req2,
        ]);

        assert.strictEqual(
          res1.status,
          201,
          JSON.stringify(res1.data)
        );

        assert.strictEqual(
          res2.status,
          201,
          JSON.stringify(res2.data)
        );

        const code1 = res1.data.customer.customerCode;
        const code2 = res2.data.customer.customerCode;

        assert.notStrictEqual(
          code1,
          code2,
          'Concurrent customer codes must be unique'
        );

        createdCustomerIds.push(
          res1.data.customer.id,
          res2.data.customer.id
        );

        if (res1.data.data?.user?.id) {
          createdUserIds.push(res1.data.data.user.id);
        }

        if (res2.data.data?.user?.id) {
          createdUserIds.push(res2.data.data.user.id);
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 10: PASSWORD HASH VERIFICATION
    // ----------------------------------------------------------------------

    test(
      'Test 10: Password hash verification',
      async () => {
        const customPass = 'StrongPass@2026#';
        const testPhone = '9999910010';

        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Bcrypt Hash Test',
            phone: testPhone,
            password: customPass,
          },
        });

        assert.strictEqual(
          res.status,
          201,
          JSON.stringify(res.data)
        );

        const userId = res.data.data.user.id;

        createdCustomerIds.push(res.data.customer.id);
        createdUserIds.push(userId);

        const userInDb = await prisma.user.findUnique({
          where: {
            id: userId,
          },
        });

        assert.ok(userInDb);

        assert.ok(
          userInDb.passwordHash.startsWith('$2')
        );

        assert.notStrictEqual(
          userInDb.passwordHash,
          customPass
        );

        const matches = await bcrypt.compare(
          customPass,
          userInDb.passwordHash
        );

        assert.strictEqual(matches, true);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 11: CUSTOMER ROLE
    // ----------------------------------------------------------------------

    test(
      'Test 11: CUSTOMER role strictly assigned',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: 'Hacker Role Injector',
            phone: '9999910011',
            role: 'SUPER_ADMIN',
          },
        });

        assert.strictEqual(
          res.status,
          201,
          JSON.stringify(res.data)
        );

        assert.strictEqual(
          res.data.data.user.role,
          'CUSTOMER'
        );

        const userInDb = await prisma.user.findUnique({
          where: {
            id: res.data.data.user.id,
          },
        });

        assert.strictEqual(
          userInDb.role,
          'CUSTOMER'
        );

        createdCustomerIds.push(res.data.customer.id);
        createdUserIds.push(res.data.data.user.id);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 12: DEFAULT APPROVAL STATUS
    // ----------------------------------------------------------------------

    test(
      'Test 12: Account approval status is PENDING_APPROVAL',
      async () => {
        const customerInDb = await prisma.customer.findUnique({
          where: {
            id: primaryCustomerId,
          },
        });

        assert.ok(customerInDb);

        assert.strictEqual(
          customerInDb.status,
          'PENDING_APPROVAL'
        );
      }
    );

    // ----------------------------------------------------------------------
    // TEST 13: LOGIN REJECTED BEFORE APPROVAL
    // ----------------------------------------------------------------------

    test(
      'Test 13: Customer login rejected while pending approval',
      async () => {
        const res = await apiCall('/api/auth/login', {
          method: 'POST',

          body: {
            phone: primaryTestPhone,
            password: primaryTestPhone,
          },
        });

        assert.strictEqual(res.status, 403);

        assert.strictEqual(
          res.data.code,
          'PENDING_APPROVAL'
        );
      }
    );

    // ----------------------------------------------------------------------
    // TEST 14: LOGIN AFTER APPROVAL
    // ----------------------------------------------------------------------

    test(
      'Test 14: Customer login succeeds after approval',
      async () => {
        await prisma.customer.update({
          where: {
            id: primaryCustomerId,
          },

          data: {
            status: 'ACTIVE',
          },
        });

        const res = await apiCall('/api/auth/login', {
          method: 'POST',

          body: {
            phone: primaryTestPhone,
            password: primaryTestPhone,
          },
        });

        assert.strictEqual(
          res.status,
          200,
          JSON.stringify(res.data)
        );

        assert.strictEqual(res.data.success, true);

        assert.ok(res.data.data.token);

        assert.strictEqual(
          res.data.data.user.role,
          'CUSTOMER'
        );

        customerAuthToken = res.data.data.token;
      }
    );

    // ----------------------------------------------------------------------
    // TEST 15: CUSTOMER DASHBOARD ACCESS
    // ----------------------------------------------------------------------

    test(
      'Test 15: Customer dashboard blocks initial password bypass (403) and succeeds after password change (200)',
      async () => {
        const blockedRes = await apiCall('/api/customer/dashboard', {
          method: 'GET',

          headers: {
            Authorization: `Bearer ${customerAuthToken}`,
          },
        });

        assert.strictEqual(
          blockedRes.status,
          403,
          JSON.stringify(blockedRes.data)
        );
        assert.strictEqual(blockedRes.data.code, 'PASSWORD_CHANGE_REQUIRED');

        const changeRes = await apiCall('/api/auth/change-password', {
          method: 'POST',

          headers: {
            Authorization: `Bearer ${customerAuthToken}`,
          },

          body: {
            currentPassword: primaryTestPhone,
            newPassword: 'StrongQa@2026',
            confirmPassword: 'StrongQa@2026',
          },
        });

        assert.strictEqual(changeRes.status, 200, JSON.stringify(changeRes.data));
        customerAuthToken = changeRes.data.data.token;

        const res = await apiCall('/api/customer/dashboard', {
          method: 'GET',

          headers: {
            Authorization: `Bearer ${customerAuthToken}`,
          },
        });

        assert.strictEqual(
          res.status,
          200,
          JSON.stringify(res.data)
        );

        assert.strictEqual(res.data.success, true);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 16: CUSTOMER DENIED ADMIN ACCESS
    // ----------------------------------------------------------------------

    test(
      'Test 16: Customer denied admin access',
      async () => {
        const res = await apiCall('/api/admin/dashboard-stats', {
          method: 'GET',

          headers: {
            Authorization: `Bearer ${customerAuthToken}`,
          },
        });

        assert.strictEqual(res.status, 403);

        assert.strictEqual(res.data.success, false);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 17: MARATHI UNICODE NAME
    // ----------------------------------------------------------------------

    test(
      'Test 17: Registration with Marathi Unicode name',
      async () => {
        const marathiName = 'ज्ञानेश्वर विठ्ठल तुकाराम पाटील';

        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {
            name: marathiName,
            phone: '9999910017',
            address: 'मु. पो. बारामती, जि. पुणे',
          },
        });

        assert.strictEqual(
          res.status,
          201,
          JSON.stringify(res.data)
        );

        assert.strictEqual(
          res.data.customer.name,
          marathiName
        );

        createdCustomerIds.push(res.data.customer.id);

        if (res.data.data?.user?.id) {
          createdUserIds.push(res.data.data.user.id);
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 18: API ERROR HANDLING
    // ----------------------------------------------------------------------

    test(
      'Test 18: API error handling returns standard JSON',
      async () => {
        const res = await apiCall('/api/auth/register-customer', {
          method: 'POST',

          body: {},
        });

        assert.strictEqual(res.status, 400);

        assert.strictEqual(
          typeof res.data,
          'object'
        );

        assert.strictEqual(
          res.data.success,
          false
        );

        assert.ok(res.data.message);
      }
    );

    // ----------------------------------------------------------------------
    // TEST 19: LOGIN MOBILE FORMATTING
    // ----------------------------------------------------------------------

    test(
      'Test 19: Login accepts formatted Indian mobile numbers',
      async () => {
        const formats = [
          `+91 ${primaryTestPhone}`,
          `0${primaryTestPhone}`,
          `0091 ${primaryTestPhone.slice(0, 5)}-${primaryTestPhone.slice(5)}`,
        ];

        for (const phoneInput of formats) {
          const res = await apiCall('/api/auth/login', {
            method: 'POST',

            body: {
              emailOrPhone: phoneInput,
              password: 'StrongQa@2026',
            },
          });

          assert.strictEqual(
            res.status,
            200,
            `Format "${phoneInput}" failed: ${JSON.stringify(res.data)}`
          );

          assert.ok(res.data.data?.token);
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 20: INVALID LOGIN MOBILE FORMAT
    // ----------------------------------------------------------------------

    test(
      'Test 20: Invalid mobile format returns INVALID_MOBILE_FORMAT',
      async () => {
        const invalids = [
          '9999',
          '1234567890',
          `${primaryTestPhone}999`,
        ];

        for (const badInput of invalids) {
          const res = await apiCall('/api/auth/login', {
            method: 'POST',

            body: {
              emailOrPhone: badInput,
              password: 'SomePassword@123',
            },
          });

          assert.strictEqual(
            res.status,
            400,
            `Input "${badInput}" expected 400, got ${res.status}`
          );

          assert.strictEqual(
            res.data.code,
            'INVALID_MOBILE_FORMAT'
          );
        }
      }
    );

    // ----------------------------------------------------------------------
    // TEST 21: ACCOUNT NOT FOUND VS INVALID PASSWORD
    // ----------------------------------------------------------------------

    test(
      'Test 21: Distinguish ACCOUNT_NOT_FOUND and INVALID_PASSWORD',
      async () => {
        const notFoundRes = await apiCall('/api/auth/login', {
          method: 'POST',

          body: {
            emailOrPhone: '9999999999',
            password: 'SomePassword@123',
          },
        });

        assert.strictEqual(notFoundRes.status, 401);

        assert.strictEqual(
          notFoundRes.data.code,
          'ACCOUNT_NOT_FOUND'
        );

        const wrongPassRes = await apiCall('/api/auth/login', {
          method: 'POST',

          body: {
            emailOrPhone: primaryTestPhone,
            password: 'WrongPassword@999',
          },
        });

        assert.strictEqual(wrongPassRes.status, 401);

        assert.strictEqual(
          wrongPassRes.data.code,
          'INVALID_PASSWORD'
        );
      }
    );

   
test(
  'Test 22: Admin approves pending customer, then suspended account returns ACCOUNT_DISABLED',
  async () => {
    const flowPhone = '9999910022';

    // 1. Register a fresh pending customer.
    const regRes = await apiCall('/api/auth/register-customer', {
      method: 'POST',
      body: {
        name: 'Approval Flow User',
        phone: flowPhone,
      },
    });

    assert.strictEqual(
      regRes.status,
      201,
      `Registration failed: ${JSON.stringify(regRes.data)}`
    );

    const custId = regRes.data.customer.id;
    createdCustomerIds.push(custId);

    if (regRes.data.data?.user?.id) {
      createdUserIds.push(regRes.data.data.user.id);
    }

    // 2. Login with temporary staging ADMIN.
    const adminRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: {
        emailOrPhone: qaAdminEmail,
        password: qaAdminPassword,
      },
    });

    assert.strictEqual(
      adminRes.status,
      200,
      `Staging admin login failed: ${JSON.stringify(adminRes.data)}`
    );

    const adminToken = adminRes.data.data?.token;
    assert.ok(adminToken, 'Admin login must return a JWT token');

    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
    };

    // 3. Verify customer appears in pending approval list.
    const listRes = await apiCall(
      '/api/customers?status=PENDING_APPROVAL&limit=100',
      {
        method: 'GET',
        headers: adminHeaders,
      }
    );

    assert.strictEqual(
      listRes.status,
      200,
      `Customer list failed: ${JSON.stringify(listRes.data)}`
    );

    assert.ok(
      listRes.data.data.customers.some(
        (customer) => customer.id === custId
      ),
      'Pending customer must appear in the admin list'
    );

    // 4. Create a PENDING subscription fixture in staging.
    // Registration does not automatically create this subscription.
    const plan = await prisma.subscriptionPlan.findFirst({
      where: {
        name: 'Monthly Veg Regular',
        isActive: true,
      },
    });

    assert.ok(plan, 'QA subscription plan must exist');

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + plan.durationDays);

    const pendingSubscription = await prisma.subscription.create({
      data: {
        customerId: custId,
        planId: plan.id,
        startDate,
        endDate,
        amount: 3500,
        discount: 0,
        paidAmount: 0,
        status: 'PENDING',
      },
    });

    assert.strictEqual(
      pendingSubscription.status,
      'PENDING'
    );

    // 5. Record registration payment as ADMIN.
    // Admin-created payments are automatically VERIFIED
    // and receive verifiedById = req.user.id.
    const payRes = await apiCall('/api/payments', {
      method: 'POST',
      headers: adminHeaders,
      body: {
        customerId: custId,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: `QA-REG-${Date.now()}`,
      },
    });

    assert.strictEqual(
      payRes.status,
      201,
      `Payment creation failed: ${JSON.stringify(payRes.data)}`
    );

    assert.strictEqual(
      payRes.data.data.payment.status,
      'VERIFIED',
      'Admin-created payment must be VERIFIED'
    );

    // 6. Approve customer using the real admin API.
    const approveRes = await apiCall(
      `/api/customers/${custId}/verify-status`,
      {
        method: 'PUT',
        headers: adminHeaders,
        body: {
          status: 'ACTIVE',
        },
      }
    );

    assert.strictEqual(
      approveRes.status,
      200,
      `Approval failed: ${JSON.stringify(approveRes.data)}`
    );

    assert.strictEqual(
      approveRes.data.data.customer.status,
      'ACTIVE'
    );

    // 7. Customer login must succeed after approval.
    const loginRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: {
        emailOrPhone: flowPhone,
        password: flowPhone,
      },
    });

    assert.strictEqual(
      loginRes.status,
      200,
      `Approved customer login failed: ${JSON.stringify(loginRes.data)}`
    );

    assert.ok(
      loginRes.data.data?.token,
      'Approved customer must receive a JWT'
    );

    // 8. Suspend customer using the real admin API.
    const suspendRes = await apiCall(
      `/api/customers/${custId}/verify-status`,
      {
        method: 'PUT',
        headers: adminHeaders,
        body: {
          status: 'SUSPENDED',
          reason: 'QA test suspension',
        },
      }
    );

    assert.strictEqual(
      suspendRes.status,
      200,
      `Suspension failed: ${JSON.stringify(suspendRes.data)}`
    );

    // 9. Suspended customer login must be rejected.
    const disabledLoginRes = await apiCall('/api/auth/login', {
      method: 'POST',
      body: {
        emailOrPhone: flowPhone,
        password: flowPhone,
      },
    });

    assert.strictEqual(
      disabledLoginRes.status,
      403,
      `Suspended login should return 403: ${JSON.stringify(disabledLoginRes.data)}`
    );

       assert.strictEqual(
      disabledLoginRes.data.code,
      'ACCOUNT_DISABLED'
    );
  }
    );
  }
);

