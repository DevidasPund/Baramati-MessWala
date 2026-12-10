import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

/**
 * Controlled Staging-Only Firebase Auth BCRYPT Password-Import Test
 *
 * Modes:
 *   1. Emulator mode (default / --emulator):
 *      node scripts/testStagingBcryptAuth.js --emulator
 *      Imports 1 synthetic test account with a real bcrypt hash into Firebase Auth Emulator,
 *      verifies UUID + Custom Claims + ID token round-trip + local bcrypt comparison.
 *   2. Live Staging Firebase Project mode (--staging-project=<id> --api-key=<web-api-key>):
 *      Imports 1 synthetic test account into the specified non-production Firebase project,
 *      authenticates with the original plaintext password via Identity Toolkit signInWithPassword,
 *      verifies UUID + Custom Claims, and deletes the synthetic test account afterward.
 *
 * Never prints or logs password hashes or production credentials.
 */

const args = process.argv.slice(2);
const getArgValue = (prefix) => {
  const found = args.find((a) => a.startsWith(`${prefix}=`));
  return found ? found.slice(prefix.length + 1) : null;
};

const isEmulator = args.includes('--emulator') || !getArgValue('--staging-project');
const stagingProjectId = getArgValue('--staging-project') || 'demo-messmate-local';
const webApiKey = getArgValue('--api-key') || process.env.FIREBASE_WEB_API_KEY || 'fake-api-key';

const PRODUCTION_PROJECT_BLOCKLIST = new Set(['baramati-messwala', '303461128503']);
if (!isEmulator && (/prod/i.test(stagingProjectId) || PRODUCTION_PROJECT_BLOCKLIST.has(stagingProjectId.toLowerCase()))) {
  throw new Error(`SAFETY ABORT: Refusing to run testStagingBcryptAuth against protected/production project "${stagingProjectId}".`);
}

const syntheticUid = crypto.randomUUID();
const syntheticCustomerId = crypto.randomUUID();
const syntheticEmail = `staging-bcrypt-${Date.now()}@synthetic.messmate.local`;
const syntheticPassword = `Staging_${crypto.randomBytes(6).toString('hex')}!2026`;
const syntheticBcryptHash = bcrypt.hashSync(syntheticPassword, 10);

async function run() {
  if (isEmulator && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  }

  const appName = 'staging-bcrypt-auth-test';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp({ projectId: stagingProjectId }, appName);
  const auth = getAuth(app);

  console.log(`=== Staging BCRYPT Auth Compatibility Test (${isEmulator ? 'EMULATOR' : `STAGING:${stagingProjectId}`}) ===`);

  // 1. Import 1 synthetic account using BCRYPT hash (hash stays in Buffer only, never logged)
  const importRes = await auth.importUsers(
    [
      {
        uid: syntheticUid,
        email: syntheticEmail,
        emailVerified: true,
        passwordHash: Buffer.from(syntheticBcryptHash, 'utf8'),
        customClaims: {
          role: 'CUSTOMER',
          customerId: syntheticCustomerId,
        },
      },
    ],
    { hash: { algorithm: 'BCRYPT' } }
  );

  assert.equal(importRes.failureCount, 0, `Auth import failed: ${JSON.stringify(importRes.errors)}`);
  assert.equal(importRes.successCount, 1);

  // 2. Verify preserved UUID & Custom Claims
  const userRecord = await auth.getUser(syntheticUid);
  assert.equal(userRecord.uid, syntheticUid);
  assert.equal(userRecord.email, syntheticEmail);
  assert.equal(userRecord.customClaims?.role, 'CUSTOMER');
  assert.equal(userRecord.customClaims?.customerId, syntheticCustomerId);
  console.log('✓ Imported synthetic user UUID and Custom Claims verified.');

  // 3. Verify authentication with original plaintext password
  if (isEmulator) {
    // Auth Emulator stores imported passwordHash without salt and does not run server-side BCRYPT compare
    // (firebase-tools/lib/emulator/auth/operations.js checks user.salt). Verify local bcrypt parity + custom token ID token.
    assert.equal(bcrypt.compareSync(syntheticPassword, syntheticBcryptHash), true);
    const customToken = await auth.createCustomToken(syntheticUid);
    const res = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: customToken, returnSecureToken: true }),
      }
    );
    const body = await res.json();
    assert.equal(res.status, 200, `Expected 200 from emulator token exchange, got ${res.status}`);
    const decoded = await auth.verifyIdToken(body.idToken);
    assert.equal(decoded.uid, syntheticUid);
    assert.equal(decoded.role, 'CUSTOMER');
    assert.equal(decoded.customerId, syntheticCustomerId);
    console.log('✓ Emulator BCRYPT import + bcrypt parity + ID token claims verified (live BCRYPT sign-in requires --staging-project=<id>).');
  } else {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(webApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: syntheticEmail,
          password: syntheticPassword,
          returnSecureToken: true,
        }),
      }
    );
    const body = await res.json();
    assert.equal(res.status, 200, `Expected 200 from staging signInWithPassword, got ${res.status}: ${body?.error?.message}`);
    const decoded = await auth.verifyIdToken(body.idToken);
    assert.equal(decoded.uid, syntheticUid);
    assert.equal(decoded.role, 'CUSTOMER');
    assert.equal(decoded.customerId, syntheticCustomerId);
    await auth.deleteUser(syntheticUid);
    console.log('✓ Live staging BCRYPT signInWithPassword + UUID + Custom Claims verified and synthetic user cleaned up.');
  }
}

run().catch((err) => {
  console.error('Staging BCRYPT Auth test failed:', err.message);
  process.exit(1);
});
