import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { firestoreDb as configuredFirestoreDb, isFirebaseInitialized } from './src/config/firebase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
const isDryRun = hasFlag('--dry-run') || (!isExecute && !isEmulator);
const targetProjectId = getArgValue('--project') || process.env.FIREBASE_PROJECT_ID || null;
const confirmProduction = getArgValue('--confirm-production') === 'true';
const backupPathArg = getArgValue('--backup');
const checkpointPathArg = getArgValue('--checkpoint') || path.resolve(__dirname, '../backups/.migration_supabase_checkpoint.json');
const exportPathArg = getArgValue('--export') || path.resolve(__dirname, '../backups/supabase_export_latest/messmate_complete_export.json');

function initEmulatorFirestore(projectId) {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  }
  const appName = 'supabase-migration-emulator';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp({ projectId: projectId || 'demo-messmate-local' }, appName);
  return getFirestore(app);
}

function loadCheckpoint(filePath) {
  if (!isResume || !fs.existsSync(filePath)) {
    return { completedCollections: {}, failedRecords: [] };
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveCheckpoint(filePath, checkpoint) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(checkpoint, null, 2), 'utf8');
}

function transformDocument(collectionName, doc) {
  const transformed = { ...doc };

  for (const [k, v] of Object.entries(transformed)) {
    if (v === undefined) transformed[k] = null;
  }

  if (collectionName === 'users') {
    // Never copy password hashes into ordinary Firestore user documents
    const hasHash = Boolean(transformed.passwordHash || transformed.password);
    delete transformed.password;
    delete transformed.passwordHash;
    transformed.hasPasswordHash = hasHash;
    transformed.authProvider = 'firebase_bcrypt_import';
  }

  if (collectionName === 'passwordResetTokens') {
    const hasTokenHash = Boolean(transformed.tokenHash);
    delete transformed.tokenHash;
    transformed.hasTokenHash = hasTokenHash;
  }

  return transformed;
}

async function runFirebaseMigration() {
  const modeLabel = isEmulator
    ? 'EMULATOR'
    : isExecute
      ? 'PRODUCTION_EXECUTE'
      : isValidate
        ? 'VALIDATE_ONLY'
        : 'DRY_RUN';

  console.log('========================================================================');
  console.log(`  MESSMATE: SUPABASE SNAPSHOT TO FIRESTORE MIGRATION (${modeLabel})`);
  console.log('========================================================================\n');

  if (!fs.existsSync(exportPathArg)) {
    throw new Error(`Export snapshot not found at ${exportPathArg}.`);
  }

  const snapshot = JSON.parse(fs.readFileSync(exportPathArg, 'utf8'));
  if (!snapshot?.data || !snapshot?.metadata?.exportedAt) {
    throw new Error('Invalid export snapshot: missing metadata.exportedAt or data.');
  }

  console.log(`Verified snapshot identity: exportedAt=${snapshot.metadata.exportedAt}, entities=${Object.keys(snapshot.data).length}`);

  let targetDb = null;
  if (isEmulator) {
    targetDb = initEmulatorFirestore(targetProjectId || 'demo-messmate-local');
    console.log(`Connected to Firestore Emulator at ${process.env.FIRESTORE_EMULATOR_HOST} (project=${targetProjectId || 'demo-messmate-local'})`);
  } else if (isExecute) {
    if (!targetProjectId) {
      throw new Error('Production --execute requires explicit --project=<FIREBASE_PROJECT_ID>.');
    }
    if (!confirmProduction) {
      throw new Error('Production --execute requires --confirm-production=true.');
    }
    if (!backupPathArg || !fs.existsSync(backupPathArg) || fs.statSync(backupPathArg).size === 0) {
      throw new Error('Production --execute requires a verified non-empty --backup=<path> file.');
    }
    if (!isFirebaseInitialized || !configuredFirestoreDb) {
      throw new Error('Firebase Admin SDK is not initialized for production execution.');
    }
    targetDb = configuredFirestoreDb;
  }

  const collectionMapping = {
    businessSettings: 'businessSettings',
    users: 'users',
    staff: 'staff',
    customers: 'customers',
    subscriptionPlans: 'subscriptionPlans',
    subscriptions: 'subscriptions',
    messQrSessions: 'messQrSessions',
    foodMenu: 'foodMenu',
    attendance: 'attendance',
    mealRequests: 'mealRequests',
    invoices: 'invoices',
    invoiceItems: 'invoiceItems',
    extraMeals: 'extraMeals',
    payments: 'payments',
    notifications: 'notifications',
    feedback: 'feedback',
    complaints: 'complaints',
    auditLogs: 'auditLogs',
    passwordResetTokens: 'passwordResetTokens',
  };

  const userMap = new Map((snapshot.data.users || []).map((u) => [u.id, u]));
  const customerMap = new Map((snapshot.data.customers || []).map((c) => [c.id, c]));
  const invoiceMap = new Map((snapshot.data.invoices || []).map((i) => [i.id, i]));

  const integrity = {
    userCustomerLinks: (snapshot.data.customers || []).filter((c) => userMap.has(c.userId)).length,
    customerSubscriptionLinks: (snapshot.data.subscriptions || []).filter((s) => customerMap.has(s.customerId)).length,
    attendanceCustomerLinks: (snapshot.data.attendance || []).filter((a) => customerMap.has(a.customerId)).length,
    invoiceCustomerLinks: (snapshot.data.invoices || []).filter((i) => customerMap.has(i.customerId)).length,
    paymentInvoiceLinks: (snapshot.data.payments || []).filter((p) => !p.invoiceId || invoiceMap.has(p.invoiceId)).length,
  };

  console.log('Referential Integrity Check:', integrity);

  const checkpoint = loadCheckpoint(checkpointPathArg);
  const destinationCounts = {};
  const failedRecords = [...(checkpoint.failedRecords || [])];

  for (const [entityKey, collectionName] of Object.entries(collectionMapping)) {
    const records = snapshot.data[entityKey] || [];
    const doneIds = new Set(checkpoint.completedCollections[collectionName] || []);
    let written = doneIds.size;

    if (!isDryRun && !isValidate && targetDb) {
      let batch = targetDb.batch();
      let opCount = 0;

      for (const record of records) {
        const docId = String(record.id || 'default');
        if (doneIds.has(docId)) continue;

        try {
          const transformed = transformDocument(collectionName, record);
          if ('passwordHash' in transformed || 'password' in transformed || 'tokenHash' in transformed) {
            throw new Error('Security violation: secret hash present in Firestore document payload');
          }
          batch.set(targetDb.collection(collectionName).doc(docId), transformed, { merge: true });
          opCount++;
          doneIds.add(docId);
          written++;

          if (opCount >= 400) {
            await batch.commit();
            checkpoint.completedCollections[collectionName] = Array.from(doneIds);
            saveCheckpoint(checkpointPathArg, checkpoint);
            batch = targetDb.batch();
            opCount = 0;
          }
        } catch (err) {
          failedRecords.push({ collection: collectionName, docId, error: err.message });
        }
      }

      if (opCount > 0) {
        await batch.commit();
        checkpoint.completedCollections[collectionName] = Array.from(doneIds);
        saveCheckpoint(checkpointPathArg, checkpoint);
      }
    } else {
      for (const record of records) {
        const docId = String(record.id || 'default');
        try {
          const transformed = transformDocument(collectionName, record);
          if ('passwordHash' in transformed || 'password' in transformed || 'tokenHash' in transformed) {
            throw new Error('Security violation: secret hash present in Firestore document payload');
          }
          written++;
        } catch (err) {
          failedRecords.push({ collection: collectionName, docId, error: err.message });
        }
      }
    }

    destinationCounts[collectionName] = written;
  }

  checkpoint.failedRecords = failedRecords;
  if (!isDryRun && !isValidate) {
    saveCheckpoint(checkpointPathArg, checkpoint);
  }

  console.table(
    Object.entries(collectionMapping).map(([k, c]) => ({
      collection: c,
      sourceCount: (snapshot.data[k] || []).length,
      processedCount: destinationCounts[c] || 0,
    }))
  );

  if (failedRecords.length > 0) {
    console.error(`Failed records: ${failedRecords.length}`, failedRecords);
    process.exit(1);
  }

  console.log(`Migration (${modeLabel}) completed cleanly without exposing password/token hashes.`);
}

runFirebaseMigration().catch((err) => {
  console.error('Fatal migration failure:', err.message);
  process.exit(1);
});
