import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import admin from 'firebase-admin';
import bcrypt from 'bcryptjs';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { PrismaClient } from '@prisma/client';
import { isFirebaseInitialized } from '../src/config/firebase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Separate Firebase Auth BCRYPT User Import Script
 * Preserves PostgreSQL User.id UUID as Firebase Auth uid and attaches Custom Claims.
 * NEVER logs passwordHash or writes hashes to Firestore.
 *
 * Usage:
 *   node scripts/importUsersToFirebaseAuth.js --dry-run [--synthetic]
 *   node scripts/importUsersToFirebaseAuth.js --validate
 *   node scripts/importUsersToFirebaseAuth.js --emulator [--project=demo-messmate-local]
 *   node scripts/importUsersToFirebaseAuth.js --execute --project=<id> --confirm-production=true --backup=<path> [--resume]
 */

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const getArgValue = (prefix) => {
  const found = args.find((a) => a.startsWith(`${prefix}=`));
  return found ? found.slice(prefix.length + 1) : null;
};

const isExecute = hasFlag('--execute');
const isEmulator = hasFlag('--emulator');
const isValidate = hasFlag('--validate');
const isResume = hasFlag('--resume');
const isSynthetic = hasFlag('--synthetic');
const isDryRun = hasFlag('--dry-run') || (!isExecute && !isEmulator);
const targetProjectId = getArgValue('--project') || process.env.FIREBASE_PROJECT_ID || null;
const confirmProduction = getArgValue('--confirm-production') === 'true';
const backupPath = getArgValue('--backup');
const checkpointPath = getArgValue('--checkpoint') || path.resolve(__dirname, '../../backups/.auth_import_checkpoint.json');

const BATCH_LIMIT = 500; // Firebase Auth importUsers max is 1000
const prisma = new PrismaClient();

function buildSyntheticUsers() {
  const syntheticHash = bcrypt.hashSync('SyntheticTest@2026', 10);
  return [
    {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'synthetic.admin@messmate.local',
      phone: '9999900001',
      passwordHash: syntheticHash,
      role: 'ADMIN',
      isActive: true,
      customer: null,
      staff: { id: '22222222-2222-4222-8222-222222222222' },
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      email: 'synthetic.customer@messmate.local',
      phone: '9999900002',
      passwordHash: syntheticHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: { id: '44444444-4444-4444-8444-444444444444' },
      staff: null,
    },
  ];
}

function normalizeE164IndianPhone(phone) {
  if (!phone) return undefined;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return undefined;
}

function toAuthImportRecord(user) {
  if (!user.id || !user.passwordHash || !user.passwordHash.startsWith('$2')) {
    throw new Error(`Invalid or non-bcrypt user record for uid=${user.id || 'unknown'}`);
  }
  const phoneNumber = normalizeE164IndianPhone(user.phone);
  const email = user.email || (phoneNumber ? `${phoneNumber.replace('+', '')}@phone.messmate.local` : undefined);
  if (!email) {
    throw new Error(`User uid=${user.id} lacks both email and valid phone`);
  }

  return {
    uid: String(user.id),
    email,
    emailVerified: Boolean(user.email),
    ...(phoneNumber ? { phoneNumber } : {}),
    disabled: !user.isActive,
    passwordHash: Buffer.from(user.passwordHash, 'utf8'),
    customClaims: {
      role: user.role,
      customerId: user.customer?.id || null,
      staffId: user.staff?.id || null,
    },
  };
}

function initEmulatorAuth(projectId) {
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  }
  const appName = 'auth-import-emulator';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp({ projectId: projectId || 'demo-messmate-local' }, appName);
  return getAuth(app);
}

function loadCheckpoint() {
  if (!isResume || !fs.existsSync(checkpointPath)) {
    return { importedUids: [], failedRecords: [] };
  }
  return JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
}

function saveCheckpoint(checkpoint) {
  const dir = path.dirname(checkpointPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2), 'utf8');
}

async function run() {
  const modeLabel = isEmulator
    ? 'EMULATOR'
    : isExecute
      ? 'PRODUCTION_EXECUTE'
      : isValidate
        ? 'VALIDATE_ONLY'
        : 'DRY_RUN';

  console.log(`=== MessMate Firebase Auth BCRYPT Import (${modeLabel}${isSynthetic ? ' / SYNTHETIC' : ''}) ===`);

  let authClient = null;
  if (isEmulator) {
    authClient = initEmulatorAuth(targetProjectId || 'demo-messmate-local');
    console.log(`Connected to Auth Emulator at ${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
  } else if (isExecute) {
    if (!targetProjectId) {
      throw new Error('BLOCKER: Production --execute requires explicit --project=<FIREBASE_PROJECT_ID>.');
    }
    if (!confirmProduction) {
      throw new Error('BLOCKER: Production --execute requires --confirm-production=true.');
    }
    if (!backupPath || !fs.existsSync(backupPath) || fs.statSync(backupPath).size === 0) {
      throw new Error('BLOCKER: Production --execute requires a verified non-empty --backup=<path> file.');
    }
    if (!isFirebaseInitialized) {
      throw new Error('BLOCKER: Firebase Admin SDK is not initialized.');
    }
    authClient = admin.auth();
  }

  let users;
  if (isSynthetic) {
    users = buildSyntheticUsers();
  } else {
    const dbIdentity = await prisma.$queryRaw`SELECT current_database() AS db, inet_server_port()::int AS port`;
    console.log(`Verified PostgreSQL identity: db=${dbIdentity?.[0]?.db || 'unknown'}, port=${dbIdentity?.[0]?.port || 'unknown'}`);
    users = await prisma.user.findMany({
      include: {
        customer: { select: { id: true } },
        staff: { select: { id: true } },
      },
    });
  }

  const checkpoint = loadCheckpoint();
  const importedSet = new Set(checkpoint.importedUids || []);
  const failedRecords = [...(checkpoint.failedRecords || [])];
  const prepared = [];

  for (const user of users) {
    if (importedSet.has(String(user.id))) continue;
    try {
      prepared.push(toAuthImportRecord(user));
    } catch (err) {
      failedRecords.push({ uid: user?.id || 'unknown', error: err.message });
    }
  }

  let importedCount = importedSet.size;
  if (!isDryRun && !isValidate && authClient) {
    for (let i = 0; i < prepared.length; i += BATCH_LIMIT) {
      const chunk = prepared.slice(i, i + BATCH_LIMIT);
      const result = await authClient.importUsers(chunk, {
        hash: { algorithm: 'BCRYPT' },
      });

      const batchFailedIndices = new Set(result.errors.map((e) => e.index));
      chunk.forEach((rec, idx) => {
        if (!batchFailedIndices.has(idx)) {
          importedSet.add(rec.uid);
          importedCount++;
        }
      });

      for (const err of result.errors) {
        failedRecords.push({
          uid: chunk[err.index]?.uid || 'unknown',
          error: err.error?.message || 'importUsers error',
        });
      }

      checkpoint.importedUids = Array.from(importedSet);
      checkpoint.failedRecords = failedRecords;
      saveCheckpoint(checkpoint);
    }
  }

  console.table([
    {
      mode: modeLabel,
      sourceUsers: users.length,
      preparedCount: prepared.length,
      importedCount: isDryRun || isValidate ? prepared.length : importedCount,
      failedCount: failedRecords.length,
    },
  ]);

  if (failedRecords.length > 0) {
    console.error('Failed auth records:', failedRecords);
    process.exit(1);
  }
}

run()
  .catch((err) => {
    console.error('Auth import error:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
