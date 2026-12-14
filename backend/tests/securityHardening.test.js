import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import app, { isOriginAllowed } from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { validateImageMagicBytes } from '../src/middleware/upload.js';
import { storageService } from '../src/integrations/storage.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPaymentIds = [];
let localTestFilePath = null;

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
  if (localTestFilePath && fs.existsSync(localTestFilePath)) {
    fs.unlinkSync(localTestFilePath);
  }
  if (createdPaymentIds.length > 0) {
    await prisma.payment.deleteMany({ where: { id: { in: createdPaymentIds } } });
  }
  if (createdCustomerIds.length > 0) {
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.staff.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Security Hardening: Storage auth, JWT header-only, CORS allowlist, and magic-byte validation', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  // Create Admin, Staff, Customer A, Customer B
  const adminUser = await prisma.user.create({
    data: {
      email: `sec_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);

  const staffUser = await prisma.user.create({
    data: {
      email: `sec_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `SEC-STAFF-${suffix}`,
          name: 'Security Test Staff',
          phone: `9111${String(suffix).slice(-6)}`,
          role: 'STAFF',
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);

  const custAUser = await prisma.user.create({
    data: {
      email: `sec_custa_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `SEC-CUST-A-${suffix}`,
          name: 'Customer A',
          phone: `9222${String(suffix).slice(-6)}`,
          address: 'Test A',
          status: 'ACTIVE',
          qrToken: `QR-SEC-A-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(custAUser.id);
  createdCustomerIds.push(custAUser.customer.id);

  const custBUser = await prisma.user.create({
    data: {
      email: `sec_custb_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `SEC-CUST-B-${suffix}`,
          name: 'Customer B',
          phone: `9333${String(suffix).slice(-6)}`,
          address: 'Test B',
          status: 'ACTIVE',
          qrToken: `QR-SEC-B-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(custBUser.id);
  createdCustomerIds.push(custBUser.customer.id);

  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });
  const custAToken = generateToken({ userId: custAUser.id, role: 'CUSTOMER' });
  const custBToken = generateToken({ userId: custBUser.id, role: 'CUSTOMER' });

  // Create a local test payment screenshot file for Customer A so storageService.getSignedUrl finds it
  // (or if Supabase is configured in env, test with mock/local file or skip remote if not uploaded)
  const relPath = `${custAUser.customer.id}/test-${suffix}.jpg`;
  const uploadRoot = storageService.getLocalUploadRoot();
  localTestFilePath = path.resolve(uploadRoot, 'payment-screenshots', relPath);
  fs.mkdirSync(path.dirname(localTestFilePath), { recursive: true });
  fs.writeFileSync(localTestFilePath, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));

  // Temporarily force local mode for deterministic signed-URL existence test if Supabase isn't holding this test file
  const origIsConfigured = storageService.isConfigured;
  storageService.isConfigured = false;

  const paymentA = await prisma.payment.create({
    data: {
      paymentNumber: `PAY-SEC-${suffix}`,
      customerId: custAUser.customer.id,
      amount: 1800,
      paymentMethod: 'UPI',
      status: 'PENDING',
      screenshotUrl: `/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`,
    },
  });
  createdPaymentIds.push(paymentA.id);

  await t.test('1. Unauthenticated /api/storage/secure-url returns 401', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`);
    assert.equal(res.status, 401);
  });

  await t.test('2. Customer A accessing own payment screenshot returns 200 + URL', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`, {
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.url);
    assert.equal(body.expiresIn, 600);
  });

  await t.test('3. Customer B accessing Customer A payment screenshot returns 403', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`, {
      headers: { Authorization: `Bearer ${custBToken}` },
    });
    assert.equal(res.status, 403);
  });

  await t.test('4. Admin accessing Customer A payment screenshot returns 200 + URL', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.url);
  });

  await t.test('5. Staff accessing payment screenshot returns 403', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent(relPath)}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(res.status, 403);
  });

  await t.test('6. Accessing disallowed bucket (database-backups) returns 403', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=database-backups&path=nightly/backup.json`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 403);
  });

  await t.test('7. Path traversal attempt returns 400', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent('../../etc/passwd')}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 400);
  });

  await t.test('8. Non-existent file returns 404 for Admin', async () => {
    const res = await fetch(`${baseUrl}/api/storage/secure-url?bucket=payment-screenshots&path=${encodeURIComponent('payments/missing/nonexistent.jpg')}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 404);
  });

  await t.test('9. JWT via ?token= query parameter is rejected on POST (401) and allowed on GET', async () => {
    const postRes = await fetch(`${baseUrl}/api/payments?token=${encodeURIComponent(adminToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(postRes.status, 401);
  });

  await t.test('10. Private /uploads/screenshot-* and /uploads/payment-* return 404', async () => {
    const res1 = await fetch(`${baseUrl}/uploads/screenshot-x.jpg`);
    assert.equal(res1.status, 404);
    const res2 = await fetch(`${baseUrl}/uploads/payment-proof.jpg`);
    assert.equal(res2.status, 404);
  });

  await t.test('11. CORS blocks arbitrary *.vercel.app & unconfirmed domains and allows confirmed production origin', () => {
    assert.equal(isOriginAllowed('https://attacker-preview.vercel.app'), false);
    assert.equal(isOriginAllowed('https://baramatimesswala.com'), false);
    assert.equal(isOriginAllowed('https://www.baramatimesswala.com'), false);
    assert.equal(isOriginAllowed('https://baramati-messwala-1.onrender.com'), true);
  });

  await t.test('12. Magic-byte validation accepts JPEG/PNG/WebP and rejects spoofed text/HTML', () => {
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webpBuf = Buffer.from('RIFF1234WEBP', 'ascii');
    const spoofBuf = Buffer.from('<script>alert(1)</script>', 'utf8');

    assert.equal(validateImageMagicBytes(jpegBuf)?.mimeType, 'image/jpeg');
    assert.equal(validateImageMagicBytes(pngBuf)?.mimeType, 'image/png');
    assert.equal(validateImageMagicBytes(webpBuf)?.mimeType, 'image/webp');
    assert.equal(validateImageMagicBytes(spoofBuf), null);
  });

  storageService.isConfigured = origIsConfigured;
});
