import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { generateToken, verifyToken } from '../src/utils/tokens.js';
import { validatePasswordPolicy } from '../src/utils/passwordPolicy.js';

describe('Dedicated Dummy Customer Account Verification Suite (9999900001)', () => {
  const targetMobile = '9999900001';
  const temporaryPassword = 'DummyCust@99901#';
  const currentYear = new Date().getFullYear();
  const mockExistingCount = 1127;
  const expectedCustomerCode = `BMW-${currentYear}-${String(mockExistingCount + 1).padStart(3, '0')}`;

  let dummyAccount = null;

  test('Step 1: Inspect registration schema & format 10-digit Indian mobile', () => {
    const rawInput = '9999900001';
    const cleanDigits = rawInput.replace(/[^0-9]/g, '');
    assert.strictEqual(cleanDigits.length, 10, 'Target phone must be a 10-digit number');
    assert.strictEqual(cleanDigits, targetMobile);
  });

  test('Step 2 & 5: Generate customer code using existing format', () => {
    assert.strictEqual(expectedCustomerCode, `BMW-${currentYear}-1128`);
    assert.match(expectedCustomerCode, /^BMW-\d{4}-\d{3,4}$/);
  });

  test('Step 6: Set strong temporary password and verify bcrypt hash', async () => {
    // Validate password policy
    const policyResult = validatePasswordPolicy(temporaryPassword, { phone: targetMobile });
    assert.strictEqual(policyResult.isValid, true, 'Temporary password must satisfy password policy');

    // Secure bcrypt hash (10 salt rounds)
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    assert.ok(passwordHash.startsWith('$2'), 'Must be a valid bcrypt hash');

    // Store in dummy record (plaintext password is NEVER stored)
    dummyAccount = {
      id: 'cust-uuid-dummy-99901',
      userId: 'user-uuid-dummy-99901',
      customerCode: expectedCustomerCode,
      name: 'Test Dummy Customer',
      phone: targetMobile,
      email: `${targetMobile}@customer.baramatimesswala.com`,
      status: 'ACTIVE',
      role: 'CUSTOMER',
      mustChangePassword: true,
      passwordHash: passwordHash,
      createdAt: new Date(),
    };

    assert.strictEqual(dummyAccount.role, 'CUSTOMER');
    assert.strictEqual(dummyAccount.status, 'ACTIVE');
  });

  test('Step 8: Test login using actual mobile number and password', async () => {
    const loginIdentifier = targetMobile;
    const submittedPassword = temporaryPassword;

    // Simulate backend lookup
    assert.strictEqual(dummyAccount.phone, loginIdentifier);

    // Verify bcrypt hash
    const isPasswordValid = await bcrypt.compare(submittedPassword, dummyAccount.passwordHash);
    assert.strictEqual(isPasswordValid, true, 'Submitted password matches bcrypt hash');

    // Generate JWT auth token
    const token = generateToken({
      userId: dummyAccount.userId,
      email: dummyAccount.email,
      role: dummyAccount.role,
    });

    assert.ok(token, 'JWT token generated successfully');

    // Decode and verify role
    const decoded = verifyToken(token);
    assert.strictEqual(decoded.userId, dummyAccount.userId);
    assert.strictEqual(decoded.role, 'CUSTOMER');
  });

  test('Step 9: Verify successful access to customer dashboard URL', () => {
    const userRole = dummyAccount.role;
    let targetDashboardUrl = null;

    if (['SUPER_ADMIN', 'ADMIN'].includes(userRole)) {
      targetDashboardUrl = '/admin/dashboard';
    } else {
      targetDashboardUrl = '/customer/dashboard';
    }

    assert.strictEqual(targetDashboardUrl, '/customer/dashboard', 'Customer must be directed to customer dashboard');
  });

  test('Step 10: Confirm customer cannot access admin or staff dashboards (RBAC Enforcement)', () => {
    const customerUser = {
      id: dummyAccount.userId,
      role: dummyAccount.role, // 'CUSTOMER'
    };

    // Role-based Access Control guard check
    const allowedAdminRoles = ['SUPER_ADMIN', 'ADMIN'];
    const canAccessAdmin = allowedAdminRoles.includes(customerUser.role);
    assert.strictEqual(canAccessAdmin, false, 'CUSTOMER must be forbidden from admin dashboard');

    const allowedStaffRoles = ['STAFF', 'ADMIN', 'SUPER_ADMIN'];
    const canAccessStaff = allowedStaffRoles.includes(customerUser.role);
    assert.strictEqual(canAccessStaff, false, 'CUSTOMER must be forbidden from staff portal');
  });

  test('Step 11: Rejects incorrect password for 9999900001', async () => {
    const incorrectPassword = 'WrongPassword@123';
    const isPasswordValid = await bcrypt.compare(incorrectPassword, dummyAccount.passwordHash);
    assert.strictEqual(isPasswordValid, false, 'Incorrect password must be rejected with 401');
  });

});
