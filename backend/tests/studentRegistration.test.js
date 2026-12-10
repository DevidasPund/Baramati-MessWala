import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { ensureCanonicalTwoPlans } from '../src/controllers/subscription.controller.js';

describe('Mandatory Student Registration & Mobile Login', () => {
  const testPhone = `98${Math.floor(10000000 + Math.random() * 89999999)}`;
  const testPassword = `Stu_${Date.now()}@Pass`;
  const createdUserIds = [];
  let server;
  let baseUrl;

  const postJson = async (urlPath, payload) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    return { status: res.status, body };
  };

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const userId of createdUserIds) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
  });

  test('1. Rejects student registration when age, gender, mealType, or password is missing', async () => {
    const res = await postJson('/api/auth/register-customer', {
      registrationMode: 'STUDENT',
      phone: testPhone,
      password: testPassword,
      gender: 'MALE',
      mealType: 'ONE_TIME',
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
  });

  test('2. Rejects invalid gender and invalid mealType (only Male/Female & One Time/Two Times allowed)', async () => {
    const badGender = await postJson('/api/auth/register-customer', {
      registrationMode: 'STUDENT',
      phone: testPhone,
      password: testPassword,
      age: 20,
      gender: 'OTHER',
      mealType: 'ONE_TIME',
    });
    assert.equal(badGender.status, 400);

    const badMeal = await postJson('/api/auth/register-customer', {
      registrationMode: 'STUDENT',
      phone: testPhone,
      password: testPassword,
      age: 20,
      gender: 'FEMALE',
      mealType: 'THREE_TIMES',
    });
    assert.equal(badMeal.status, 400);
  });

  test('3. Registers student with 5 mandatory fields, blocks duplicate mobile, and allows mobile+password login', async () => {
    await ensureCanonicalTwoPlans();

    const regRes = await postJson('/api/auth/register-customer', {
      registrationMode: 'STUDENT',
      phone: testPhone,
      password: testPassword,
      age: 21,
      gender: 'MALE',
      mealType: 'ONE_TIME',
    });
    assert.equal(regRes.status, 201, `Expected 201, got ${regRes.status}: ${JSON.stringify(regRes.body)}`);
    assert.equal(regRes.body.success, true);

    const userId = regRes.body.data?.user?.id;
    const customerId = regRes.body.customer?.id;
    assert.ok(userId && customerId);
    createdUserIds.push(userId);

    const dbCust = await prisma.customer.findUnique({
      where: { id: customerId },
      include: { subscriptions: { include: { plan: true } }, user: true },
    });
    assert.ok(dbCust.notes.includes('Age: 21'));
    assert.ok(dbCust.notes.includes('Gender: Male'));
    assert.ok(dbCust.notes.includes('Meal Type: One Time'));
    assert.ok(dbCust.user.passwordHash.startsWith('$2'));
    assert.equal(dbCust.subscriptions[0]?.plan?.code, 'M-LUNCH-ONLY');

    // Duplicate mobile registration must be rejected (409)
    const dupRes = await postJson('/api/auth/register-customer', {
      registrationMode: 'STUDENT',
      phone: testPhone,
      password: testPassword,
      age: 21,
      gender: 'MALE',
      mealType: 'TWO_TIMES',
    });
    assert.equal(dupRes.status, 409);

    // Invalid password login returns 401
    await prisma.customer.update({ where: { id: customerId }, data: { status: 'APPROVED' } });
    const badLogin = await postJson('/api/auth/login', {
      emailOrPhone: testPhone,
      password: 'WrongPassword99',
    });
    assert.equal(badLogin.status, 401);

    // Valid mobile + password login returns 200 + JWT token
    const okLogin = await postJson('/api/auth/login', {
      emailOrPhone: testPhone,
      password: testPassword,
    });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.body.data?.token);
    assert.equal(okLogin.body.data?.user?.role, 'CUSTOMER');
  });
});
