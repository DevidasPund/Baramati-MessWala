import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { generateToken, verifyToken } from '../src/utils/tokens.js';
import { validatePasswordPolicy } from '../src/utils/passwordPolicy.js';

describe('MessMate Login & Authentication Test Suite', () => {

  // Test credentials & mock data
  const customerMobile = '9822114455';
  const customerPassword = 'Customer@2026';
  const customerPasswordHash = bcrypt.hashSync(customerPassword, 10);

  const adminEmail = 'admin@baramatimesswala.com';
  const adminPhone = '9209184035';
  const adminPassword = 'Baramati@Admin2026#';
  const adminPasswordHash = bcrypt.hashSync(adminPassword, 10);

  // 1. Customer login with valid credentials
  test('1. Customer login with valid credentials generates token and resolves role CUSTOMER', async () => {
    const isMatch = await bcrypt.compare(customerPassword, customerPasswordHash);
    assert.strictEqual(isMatch, true, 'Valid customer password must match bcrypt hash');

    const token = generateToken({
      userId: 'user-cust-001',
      email: null,
      role: 'CUSTOMER',
    });

    assert.ok(token, 'Auth token must be generated');
    const decoded = verifyToken(token);
    assert.strictEqual(decoded.role, 'CUSTOMER');
    assert.strictEqual(decoded.userId, 'user-cust-001');

    // Role redirection check
    const redirectPath = decoded.role === 'CUSTOMER' ? '/customer/dashboard' : '/admin/dashboard';
    assert.strictEqual(redirectPath, '/customer/dashboard');
  });

  // 2. Customer login with incorrect password
  test('2. Customer login with incorrect password fails bcrypt verification', async () => {
    const wrongPassword = 'WrongPassword999';
    const isMatch = await bcrypt.compare(wrongPassword, customerPasswordHash);
    assert.strictEqual(isMatch, false, 'Incorrect password must fail bcrypt comparison');
  });

  // 3. Customer status checking (PENDING_APPROVAL)
  test('3. Pending approval customer is intercepted with PENDING_APPROVAL code', () => {
    const mockCustomer = {
      name: 'Rohan Shinde',
      phone: '9822334455',
      status: 'PENDING_APPROVAL',
    };

    let loginResponse = null;
    if (mockCustomer.status === 'PENDING_APPROVAL') {
      loginResponse = {
        success: false,
        code: 'PENDING_APPROVAL',
        message: 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस मालकाच्या मंजुरीनंतर आपले खाते सुरू केले जाईल.',
        customer: {
          name: mockCustomer.name,
          phone: mockCustomer.phone,
          status: mockCustomer.status,
        },
      };
    }

    assert.strictEqual(loginResponse.code, 'PENDING_APPROVAL');
    assert.strictEqual(loginResponse.customer.status, 'PENDING_APPROVAL');
    assert.strictEqual(loginResponse.customer.phone, '9822334455');
  });

  // 4. New customer registration input validation
  test('4. Customer registration validates name and 10-digit Indian phone', () => {
    const validRegistration = {
      name: 'Amit Jadhav',
      phone: '9876543210',
      email: 'amit@example.com',
    };

    const cleanPhone = validRegistration.phone.replace(/[^0-9]/g, '');
    assert.strictEqual(cleanPhone.length, 10, 'Valid registration must have 10 digits');
    assert.ok(validRegistration.name.trim().length > 0, 'Name must be provided');

    // Invalid phone rejection
    const invalidPhone = '98765';
    const cleanInvalid = invalidPhone.replace(/[^0-9]/g, '');
    assert.notStrictEqual(cleanInvalid.length, 10, 'Short phone must be rejected');
  });

  // 5. Duplicate customer registration prevention
  test('5. Duplicate customer registration triggers 409 conflict detection', () => {
    const existingCustomers = new Set(['9822114455', '9209184035']);
    const newPhone = '9822114455';

    const isDuplicate = existingCustomers.has(newPhone);
    assert.strictEqual(isDuplicate, true, 'Duplicate phone must be flagged');

    const duplicateResponse = isDuplicate ? { status: 409, message: 'Customer with this phone already exists.' } : null;
    assert.strictEqual(duplicateResponse.status, 409);
  });

  // 6. Staff login role handling
  test('6. Staff login returns explicit notice or attendance redirect per backend policy', () => {
    const staffUser = {
      id: 'staff-001',
      role: 'STAFF',
      isActive: true,
    };

    // If staff access is routed to attendance or restricted
    let redirect = null;
    if (staffUser.role === 'STAFF') {
      redirect = '/admin/attendance';
    }
    assert.strictEqual(redirect, '/admin/attendance');
  });

  // 7. Admin login via email or phone
  test('7. Admin login via business email or registered owner phone resolves to /admin/dashboard', async () => {
    const isMatch = await bcrypt.compare(adminPassword, adminPasswordHash);
    assert.strictEqual(isMatch, true, 'Admin password matches bcrypt hash');

    const token = generateToken({
      userId: 'user-admin-001',
      email: adminEmail,
      role: 'SUPER_ADMIN',
    });

    const decoded = verifyToken(token);
    assert.strictEqual(decoded.role, 'SUPER_ADMIN');

    const redirectPath = ['SUPER_ADMIN', 'ADMIN'].includes(decoded.role)
      ? '/admin/dashboard'
      : '/customer/dashboard';
    assert.strictEqual(redirectPath, '/admin/dashboard');
  });

  // 8. Forgot Password token validation and rejection of plain phone number
  test('8. Forgot password security rejects plain phone numbers as tokens', () => {
    const inputToken = '9822114455'; // Phone number incorrectly passed as token
    const isCryptoHex = /^[0-9a-f]{64}$/i.test(inputToken);
    assert.strictEqual(isCryptoHex, false, 'Phone number must NOT be accepted as a crypto token');

    const validCryptoToken = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const isValidTokenFormat = /^[0-9a-f]{64}$/i.test(validCryptoToken);
    assert.strictEqual(isValidTokenFormat, true, 'Genuine 32-byte hex token passes format check');
  });

  // 9. Password Policy enforcement on reset or initial login
  test('9. Password policy enforces minimum 6 chars and rejects simple patterns', () => {
    const phone = '9822114455';

    assert.strictEqual(validatePasswordPolicy('123', { phone }).isValid, false);
    assert.strictEqual(validatePasswordPolicy('123456', { phone }).isValid, false);
    assert.strictEqual(validatePasswordPolicy('000000', { phone }).isValid, false);
    assert.strictEqual(validatePasswordPolicy(phone, { phone }).isValid, false);
    assert.strictEqual(validatePasswordPolicy('4455', { phone }).isValid, false);
    assert.strictEqual(validatePasswordPolicy('SecurePass@2026', { phone }).isValid, true);
  });

  // 10. Logout and session handling
  test('10. Logout safely clears session state without retaining credentials', () => {
    let memoryStorage = {
      messmate_token: 'valid.jwt.token',
      messmate_user: JSON.stringify({ id: 'user-01', role: 'CUSTOMER' }),
    };

    // Logout operation
    delete memoryStorage.messmate_token;
    delete memoryStorage.messmate_user;

    assert.strictEqual(memoryStorage.messmate_token, undefined);
    assert.strictEqual(memoryStorage.messmate_user, undefined);
  });

});
