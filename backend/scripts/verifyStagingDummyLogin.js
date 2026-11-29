/**
 * VERIFY STAGING DUMMY CUSTOMER LOGIN & PERMISSIONS
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import assert from 'node:assert/strict';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

const dbUrl = process.env.DATABASE_URL || '';
let dbHost = 'unknown';
try {
  const urlObj = new URL(dbUrl.replace(/^postgresql:\/\//, 'http://'));
  dbHost = urlObj.host;
} catch {
  dbHost = 'unparseable';
}

console.log('====================================================');
console.log(`[SAFETY CHECK] Target Database Hostname: ${dbHost}`);
console.log('====================================================');

const PRODUCTION_HOST = 'kaiimhojwfgefbkiwzkm.supabase.co';
if (dbHost.includes(PRODUCTION_HOST) || dbUrl.includes(PRODUCTION_HOST)) {
  console.error('\n❌ FATAL SAFETY ABORT: Refusing to run on production Supabase host.');
  process.exit(1);
}

const { default: app } = await import('../src/app.js');
const { default: prisma } = await import('../src/config/db.js');

async function run() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`🚀 Verification Server running on: ${baseUrl}\n`);

  try {
    const targetPhone = '9999900001';
    const correctPassword = 'DummyCust@99901#';
    const wrongPassword = 'WrongPassword@123';

    // 1. Direct DB persistence check
    console.log('Step 1: Checking customer account persistence in staging DB...');
    const customer = await prisma.customer.findFirst({
      where: { phone: targetPhone },
      include: { user: true, subscriptions: { include: { plan: true } } },
    });
    assert.ok(customer, 'Customer record must exist in staging DB');
    assert.strictEqual(customer.phone, targetPhone);
    assert.strictEqual(customer.status, 'ACTIVE');
    assert.strictEqual(customer.user.role, 'CUSTOMER');
    console.log(`✅ Customer found in staging: ${customer.customerCode} (${customer.name})`);
    console.log(`   Status: ${customer.status} | Role: ${customer.user.role}`);

    // 2. Customer login with mobile number and password
    console.log('\nStep 2: Testing login with mobile number & password...');
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: targetPhone, password: correctPassword }),
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200, `Login failed: ${JSON.stringify(loginData)}`);
    assert.strictEqual(loginData.success, true);
    assert.ok(loginData.data.token, 'Must return JWT token');
    console.log('✅ Login successful! HTTP 200 OK');
    console.log(`   Issued JWT Token: ${loginData.data.token.slice(0, 25)}...`);
    const token = loginData.data.token;

    // 3. Customer dashboard access
    console.log('\nStep 3: Testing customer dashboard access with Bearer token...');
    const dashRes = await fetch(`${baseUrl}/api/customer/dashboard`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const dashData = await dashRes.json();
    assert.strictEqual(dashRes.status, 200, `Dashboard failed: ${JSON.stringify(dashData)}`);
    assert.strictEqual(dashData.success, true);
    console.log('✅ Customer dashboard access granted! HTTP 200 OK');
    console.log(`   Dashboard Customer: ${dashData.data?.customer?.name || dashData.data?.name}`);

    // 4. Wrong password rejection
    console.log('\nStep 4: Testing wrong password rejection...');
    const wrongRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: targetPhone, password: wrongPassword }),
    });
    const wrongData = await wrongRes.json();
    assert.strictEqual(wrongRes.status, 401, 'Wrong password must return HTTP 401');
    assert.strictEqual(wrongData.success, false);
    console.log('✅ Wrong password properly rejected! HTTP 401 Unauthorized');
    console.log(`   Response Message: "${wrongData.message}"`);

    // 5. Admin access rejection (RBAC guard)
    console.log('\nStep 5: Testing admin dashboard access rejection for customer...');
    const adminRes = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const adminData = await adminRes.json();
    assert.strictEqual(adminRes.status, 403, 'Customer accessing admin route must return HTTP 403');
    assert.strictEqual(adminData.success, false);
    console.log('✅ Customer denied access to Admin Dashboard! HTTP 403 Forbidden');

    console.log('\n====================================================');
    console.log('🎉 ALL 5 VERIFICATION CHECKS PASSED ON STAGING DB!');
    console.log('====================================================');
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((e) => {
  console.error('❌ Verification failed:', e);
  process.exit(1);
});
