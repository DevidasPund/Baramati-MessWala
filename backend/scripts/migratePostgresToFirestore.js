import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { PrismaClient } from '@prisma/client';
import { firestoreDb as configuredFirestoreDb, isFirebaseInitialized } from '../src/config/firebase.js';
import { roundMoney, toDateYmdIST, attendanceDocId } from '../src/repositories/firestoreAdapter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Repeatable, Idempotent PostgreSQL -> Firestore Migration Tool
 * Usage:
 *   node scripts/migratePostgresToFirestore.js --dry-run
 *   node scripts/migratePostgresToFirestore.js --validate
 *   node scripts/migratePostgresToFirestore.js --emulator [--project=demo-messmate-local]
 *   node scripts/migratePostgresToFirestore.js --execute --project=<id> --confirm-production=true --backup=<path> [--resume]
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
const isDryRun = hasFlag('--dry-run') || (!isExecute && !isEmulator);
const targetCollection = getArgValue('--collection');
const targetProjectId = getArgValue('--project') || process.env.FIREBASE_PROJECT_ID || null;
const confirmProduction = getArgValue('--confirm-production') === 'true';
const backupPath = getArgValue('--backup');
const checkpointPath = getArgValue('--checkpoint') || path.resolve(__dirname, '../../backups/.migration_pg_checkpoint.json');

const prisma = new PrismaClient();
const BATCH_LIMIT = 450; // Safely below Firestore 500 writes/batch limit
const MAX_DOC_BYTES = 900 * 1024; // Safety margin under Firestore 1 MiB document limit
const MAX_BATCH_BYTES = 8 * 1024 * 1024; // Safety margin under Firestore 10 MiB batch payload limit

const toIso = (d) => {
  if (!d) return null;
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid timestamp value: ${String(d)}`);
  }
  return parsed.toISOString();
};

const requireNonEmptyString = (val, fieldName) => {
  if (val === undefined || val === null || String(val).trim() === '') {
    throw new Error(`Missing required field: ${fieldName}`);
  }
  return String(val);
};

const normalizeDateYmd = (val, fieldName = 'date') => {
  const s = requireNonEmptyString(val, fieldName);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (val instanceof Date || !Number.isNaN(new Date(val).getTime())) {
    return toDateYmdIST(val);
  }
  throw new Error(`Invalid ${fieldName} format (expected YYYY-MM-DD): ${s}`);
};

const normalizeJsonValue = (val, fieldName = 'items') => {
  if (val === undefined || val === null) {
    throw new Error(`Missing required JSON field: ${fieldName}`);
  }
  if (typeof val === 'string') {
    return JSON.parse(val);
  }
  if (typeof val === 'object') {
    return JSON.parse(JSON.stringify(val));
  }
  throw new Error(`Invalid JSON field ${fieldName}`);
};

function initEmulatorFirestore(projectId) {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  }
  const appName = 'pg-migration-emulator';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp({ projectId: projectId || 'demo-messmate-local' }, appName);
  return getFirestore(app);
}

function loadCheckpoint() {
  if (!isResume || !fs.existsSync(checkpointPath)) {
    return { completedCollections: {}, failedRecords: [] };
  }
  return JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
}

function saveCheckpoint(checkpoint) {
  const dir = path.dirname(checkpointPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2), 'utf8');
}

const COLLECTION_PIPELINES = [
  {
    name: 'users',
    fetch: () => prisma.user.findMany(),
    transform: (u) => ({
      docId: u.id,
      data: {
        id: u.id,
        email: u.email,
        phone: u.phone || null,
        hasPasswordHash: Boolean(u.passwordHash),
        authProvider: 'firebase_bcrypt_import',
        role: u.role,
        isActive: Boolean(u.isActive),
        createdAt: toIso(u.createdAt),
        updatedAt: toIso(u.updatedAt),
      },
    }),
  },
  {
    name: 'customers',
    fetch: () => prisma.customer.findMany(),
    transform: (c) => ({
      docId: c.id,
      data: {
        id: c.id,
        userId: c.userId,
        customerCode: c.customerCode,
        name: c.name,
        phone: c.phone,
        email: c.email || null,
        address: c.address || null,
        emergencyContact: c.emergencyContact || null,
        deliveryRoute: c.deliveryRoute || null,
        status: c.status,
        advanceBalance: roundMoney(c.advanceBalance),
        qrToken: c.qrToken,
        mustChangePassword: Boolean(c.mustChangePassword),
        createdAt: toIso(c.createdAt),
        updatedAt: toIso(c.updatedAt),
      },
    }),
  },
  {
    name: 'staff',
    fetch: () => prisma.staff.findMany(),
    transform: (s) => ({
      docId: s.id,
      data: {
        id: s.id,
        userId: s.userId,
        staffCode: s.staffCode,
        name: s.name,
        phone: s.phone,
        createdAt: toIso(s.createdAt),
        updatedAt: toIso(s.updatedAt),
      },
    }),
  },
  {
    name: 'subscriptionPlans',
    fetch: () => prisma.subscriptionPlan.findMany(),
    transform: (p) => ({
      docId: p.id,
      data: {
        id: p.id,
        name: p.name,
        code: p.code,
        planType: p.planType,
        durationDays: Number(p.durationDays),
        price: roundMoney(p.price),
        includedMeals: p.includedMeals || [],
        description: p.description || null,
        isActive: Boolean(p.isActive),
        createdAt: toIso(p.createdAt),
        updatedAt: toIso(p.updatedAt),
      },
    }),
  },
  {
    name: 'subscriptions',
    fetch: () => prisma.subscription.findMany(),
    transform: (s) => ({
      docId: s.id,
      data: {
        id: s.id,
        customerId: s.customerId,
        planId: s.planId,
        startDate: toIso(s.startDate),
        endDate: toIso(s.endDate),
        amount: roundMoney(s.amount),
        discount: roundMoney(s.discount),
        status: s.status,
        createdAt: toIso(s.createdAt),
        updatedAt: toIso(s.updatedAt),
      },
    }),
  },
  {
    name: 'attendance',
    fetch: () => prisma.attendance.findMany(),
    transform: (a) => {
      const dateYmd = toDateYmdIST(a.date);
      return {
        docId: attendanceDocId(a.customerId, dateYmd, a.mealType),
        data: {
          id: a.id,
          customerId: a.customerId,
          date: dateYmd,
          mealType: a.mealType,
          method: a.method,
          markedByUserId: a.markedByUserId || null,
          notes: a.notes || null,
          scannedAt: toIso(a.scanTime || a.createdAt),
          createdAt: toIso(a.createdAt),
        },
      };
    },
  },
  {
    name: 'mealBookings',
    fetch: async () => {
      const [extras, requests] = await Promise.all([
        prisma.extraMeal.findMany(),
        prisma.mealRequest.findMany(),
      ]);
      return [
        ...extras.map((e) => ({ ...e, __kind: 'EXTRA_MEAL' })),
        ...requests.map((r) => ({ ...r, __kind: 'MEAL_REQUEST' })),
      ];
    },
    transform: (b) => ({
      docId: b.id,
      data: {
        id: b.id,
        bookingType: b.__kind,
        customerId: b.customerId,
        date: toDateYmdIST(b.date || b.startDate || b.createdAt),
        mealType: b.mealType || null,
        requestType: b.requestType || b.category || b.__kind,
        count: Number(b.count || 1),
        amount: roundMoney(b.totalPrice || 0),
        status: b.status,
        reason: b.reason || b.notes || null,
        createdAt: toIso(b.createdAt),
        updatedAt: toIso(b.updatedAt),
      },
    }),
  },
  {
    name: 'invoices',
    fetch: () => prisma.invoice.findMany(),
    transform: (inv) => ({
      docId: inv.id,
      data: {
        id: inv.id,
        customerId: inv.customerId,
        invoiceNumber: inv.invoiceNumber,
        billingMonth: inv.billingMonth,
        totalAmount: roundMoney(inv.totalAmount),
        paidAmount: roundMoney(inv.paidAmount),
        balanceDue: roundMoney(inv.balanceDue),
        status: inv.status,
        dueDate: toIso(inv.dueDate),
        createdAt: toIso(inv.createdAt),
        updatedAt: toIso(inv.updatedAt),
      },
    }),
  },
  {
    name: 'invoiceItems',
    fetch: () => prisma.invoiceItem.findMany(),
    transform: (item) => ({
      docId: item.id,
      data: {
        id: item.id,
        invoiceId: item.invoiceId,
        itemType: item.itemType,
        description: item.description,
        quantity: Number(item.quantity || 1),
        unitPrice: roundMoney(item.unitPrice),
        amount: roundMoney(item.amount),
      },
    }),
  },
  {
    name: 'payments',
    fetch: () => prisma.payment.findMany(),
    transform: (p) => ({
      docId: p.id,
      data: {
        id: p.id,
        customerId: p.customerId,
        invoiceId: p.invoiceId || null,
        paymentNumber: p.paymentNumber,
        amount: roundMoney(p.amount),
        paymentMethod: p.paymentMethod,
        transactionRef: p.transactionRef || null,
        screenshotUrl: p.screenshotUrl || null,
        status: p.status,
        verifiedByUserId: p.verifiedByUserId || null,
        verifiedAt: toIso(p.verifiedAt),
        createdAt: toIso(p.createdAt),
        updatedAt: toIso(p.updatedAt),
      },
    }),
  },
  {
    name: 'notifications',
    fetch: () => prisma.notification.findMany(),
    transform: (n) => ({
      docId: n.id,
      data: {
        id: n.id,
        userId: n.userId,
        title: n.title,
        message: n.message,
        type: n.type || 'INFO',
        isRead: Boolean(n.isRead),
        createdAt: toIso(n.createdAt),
      },
    }),
  },
  {
    name: 'feedback',
    fetch: () => prisma.feedback.findMany(),
    transform: (f) => ({
      docId: f.id,
      data: {
        id: f.id,
        customerId: f.customerId,
        rating: Number(f.rating),
        comments: f.comments || null,
        mealType: f.mealType || null,
        createdAt: toIso(f.createdAt),
      },
    }),
  },
  {
    name: 'complaints',
    fetch: () => prisma.complaint.findMany(),
    transform: (c) => ({
      docId: c.id,
      data: {
        id: c.id,
        customerId: c.customerId,
        subject: c.subject,
        description: c.description,
        status: c.status,
        adminResponse: c.adminResponse || null,
        createdAt: toIso(c.createdAt),
        updatedAt: toIso(c.updatedAt),
      },
    }),
  },
  {
    name: 'businessSettings',
    fetch: () => prisma.businessSettings.findMany(),
    transform: (s) => ({
      docId: s.id,
      data: {
        id: s.id,
        businessName: s.businessName,
        tagline: s.tagline || null,
        phone: s.phone,
        email: s.email || null,
        address: s.address || null,
        upiId: s.upiId || null,
        upiPayeeName: s.upiPayeeName || null,
        extraBreakfastPrice: roundMoney(s.extraBreakfastPrice),
        extraLunchPrice: roundMoney(s.extraLunchPrice),
        extraDinnerPrice: roundMoney(s.extraDinnerPrice),
        guestMealPrice: roundMoney(s.guestMealPrice),
        updatedAt: toIso(s.updatedAt),
      },
    }),
  },
  {
    name: 'auditLogs',
    fetch: () => prisma.auditLog.findMany(),
    transform: (a) => ({
      docId: a.id,
      data: {
        id: a.id,
        userId: a.userId || null,
        action: a.action,
        entityType: a.entityType || null,
        entityId: a.entityId || null,
        createdAt: toIso(a.createdAt),
      },
    }),
  },
  {
    name: 'passwordResets',
    fetch: () => prisma.passwordResetToken.findMany(),
    transform: (r) => ({
      docId: r.id,
      data: {
        id: r.id,
        userId: r.userId,
        hasTokenHash: Boolean(r.tokenHash),
        expiresAt: toIso(r.expiresAt),
        used: Boolean(r.used),
        createdAt: toIso(r.createdAt),
      },
    }),
  },
  {
    name: 'foodMenu',
    fetch: () => prisma.foodMenu.findMany(),
    transform: (m) => {
      const id = requireNonEmptyString(m?.id, 'id');
      const date = normalizeDateYmd(m?.date, 'date');
      const mealType = requireNonEmptyString(m?.mealType, 'mealType');
      const title = requireNonEmptyString(m?.title, 'title');
      const items = normalizeJsonValue(m?.items, 'items');
      return {
        docId: id,
        uniqueKey: `${date}_${mealType}`,
        data: {
          id,
          date,
          mealType,
          title,
          items,
          description: m.description ?? null,
          imageUrl: m.imageUrl ?? null,
          isSpecial: Boolean(m.isSpecial),
          specialNote: m.specialNote ?? null,
          isPublished: m.isPublished !== undefined && m.isPublished !== null ? Boolean(m.isPublished) : true,
          createdAt: toIso(m.createdAt),
          updatedAt: toIso(m.updatedAt),
        },
      };
    },
  },
  {
    name: 'dailyDabbas',
    fetch: () => prisma.dailyDabba.findMany(),
    transform: (d) => {
      const id = requireNonEmptyString(d?.id, 'id');
      const customerId = requireNonEmptyString(d?.customerId, 'customerId');
      const date = normalizeDateYmd(d?.date, 'date');
      const mealType = requireNonEmptyString(d?.mealType, 'mealType');
      const status = requireNonEmptyString(d?.status, 'status');
      return {
        docId: id,
        uniqueKey: `${customerId}_${mealType}_${date}`,
        data: {
          id,
          customerId,
          date,
          mealType,
          status,
          givenAt: toIso(d.givenAt),
          returnedAt: toIso(d.returnedAt),
          recordedById: d.recordedById ?? null,
          remarks: d.remarks ?? null,
          correctionReason: d.correctionReason ?? null,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        },
      };
    },
  },
  {
    name: 'messQrSessions',
    fetch: () => prisma.messQrSession.findMany(),
    transform: (s) => {
      const id = requireNonEmptyString(s?.id, 'id');
      const token = requireNonEmptyString(s?.token, 'token');
      const mealType = requireNonEmptyString(s?.mealType, 'mealType');
      const date = normalizeDateYmd(s?.date, 'date');
      if (!s?.expiresAt) {
        throw new Error('Missing required field: expiresAt');
      }
      return {
        docId: id,
        uniqueKey: token,
        data: {
          id,
          token,
          mealType,
          date,
          expiresAt: toIso(s.expiresAt),
          createdAt: toIso(s.createdAt),
        },
      };
    },
  },
];

export function validateReferentialIntegrityData({
  users = [],
  customers = [],
  plans = [],
  subscriptions = [],
  attendance = [],
  invoices = [],
  invoiceItems = [],
  payments = [],
  dailyDabbas = [],
}) {
  const userIds = new Set(users.map((u) => u.id));
  const customerIds = new Set(customers.map((c) => c.id));
  const planIds = new Set(plans.map((p) => p.id));
  const invoiceIds = new Set(invoices.map((i) => i.id));

  return {
    customersMissingUser: customers.filter((c) => !userIds.has(c.userId)).length,
    subscriptionsMissingCustomer: subscriptions.filter((s) => !customerIds.has(s.customerId)).length,
    subscriptionsMissingPlan: subscriptions.filter((s) => !planIds.has(s.planId)).length,
    attendanceMissingCustomer: attendance.filter((a) => !customerIds.has(a.customerId)).length,
    invoicesMissingCustomer: invoices.filter((i) => !customerIds.has(i.customerId)).length,
    invoiceItemsMissingInvoice: invoiceItems.filter((ii) => !invoiceIds.has(ii.invoiceId)).length,
    paymentsMissingCustomer: payments.filter((p) => !customerIds.has(p.customerId)).length,
    paymentsMissingInvoice: payments.filter((p) => p.invoiceId && !invoiceIds.has(p.invoiceId)).length,
    dailyDabbasMissingCustomer: dailyDabbas.filter((d) => !customerIds.has(d.customerId)).length,
  };
}

async function verifyDatabaseIdentity() {
  const rows = await prisma.$queryRaw`SELECT current_database() AS db, inet_server_addr()::text AS host, inet_server_port()::int AS port`;
  const identity = rows?.[0] || {};
  console.log(`Verified PostgreSQL identity: db=${identity.db || 'unknown'}, host=${identity.host || 'local'}, port=${identity.port || 'unknown'}`);
  return identity;
}

async function runReferentialIntegrityValidation() {
  const [users, customers, plans, subscriptions, attendance, invoices, invoiceItems, payments, dailyDabbas] =
    await Promise.all([
      prisma.user.findMany({ select: { id: true } }),
      prisma.customer.findMany({ select: { id: true, userId: true } }),
      prisma.subscriptionPlan.findMany({ select: { id: true } }),
      prisma.subscription.findMany({ select: { id: true, customerId: true, planId: true } }),
      prisma.attendance.findMany({ select: { id: true, customerId: true } }),
      prisma.invoice.findMany({ select: { id: true, customerId: true } }),
      prisma.invoiceItem.findMany({ select: { id: true, invoiceId: true } }),
      prisma.payment.findMany({ select: { id: true, customerId: true, invoiceId: true } }),
      prisma.dailyDabba.findMany({ select: { id: true, customerId: true } }),
    ]);

  const orphans = validateReferentialIntegrityData({
    users,
    customers,
    plans,
    subscriptions,
    attendance,
    invoices,
    invoiceItems,
    payments,
    dailyDabbas,
  });

  console.log('Referential Integrity Summary:', orphans);
  const totalOrphans = Object.values(orphans).reduce((a, b) => a + b, 0);
  if (totalOrphans > 0) {
    throw new Error(`Referential integrity validation failed with ${totalOrphans} orphaned link(s).`);
  }
  return orphans;
}

export function processPipelineRows(pipeline, rows) {
  const seenIds = new Set();
  const seenUniqueKeys = new Set();
  const transformed = [];
  const failedRecords = [];
  let duplicateCount = 0;

  for (const row of rows) {
    try {
      const doc = pipeline.transform(row);
      if (!doc.docId) throw new Error('Missing docId');
      if ('passwordHash' in doc.data || 'password' in doc.data || 'tokenHash' in doc.data) {
        throw new Error('Security violation: secret hash present in Firestore document payload');
      }
      const byteSize = Buffer.byteLength(JSON.stringify(doc.data), 'utf8');
      if (byteSize > MAX_DOC_BYTES) {
        throw new Error(`Document exceeds safe Firestore size budget (${byteSize} bytes > ${MAX_DOC_BYTES})`);
      }
      if (seenIds.has(doc.docId) || (doc.uniqueKey && seenUniqueKeys.has(doc.uniqueKey))) {
        duplicateCount += 1;
        continue;
      }
      seenIds.add(doc.docId);
      if (doc.uniqueKey) seenUniqueKeys.add(doc.uniqueKey);
      transformed.push({ ...doc, byteSize });
    } catch (err) {
      failedRecords.push({ collection: pipeline.name, rowId: row?.id || 'unknown', error: err.message });
      console.error(`[${pipeline.name}] Transform failed for row ${row?.id}:`, err.message);
    }
  }

  return { transformed, failedRecords, duplicateCount };
}

export async function migrateCollectionPipelines({
  pipelines = COLLECTION_PIPELINES,
  targetDb = null,
  readOnly = true,
  modeLabel = 'VALIDATE_ONLY',
  checkpoint = { completedCollections: {}, failedRecords: [] },
  persistCheckpoint = null,
} = {}) {
  const summary = [];
  const failedRecords = [];

  for (const pipeline of pipelines) {
    const rows = await pipeline.fetch();
    const {
      transformed,
      failedRecords: rowFailures,
      duplicateCount,
    } = processPipelineRows(pipeline, rows);
    failedRecords.push(...rowFailures);
    const failedCount = rowFailures.length;

    const doneIds = new Set(checkpoint.completedCollections[pipeline.name] || []);
    let migratedCount = 0;

    if (readOnly || !targetDb) {
      migratedCount = transformed.length;
    } else {
      const pending = transformed.filter((item) => !doneIds.has(String(item.docId)));
      migratedCount = doneIds.size;

      let idx = 0;
      while (idx < pending.length) {
        const batch = targetDb.batch();
        const chunk = [];
        let batchBytes = 0;
        while (idx < pending.length && chunk.length < BATCH_LIMIT) {
          const item = pending[idx];
          const itemBytes = item.byteSize || Buffer.byteLength(JSON.stringify(item.data), 'utf8');
          if (chunk.length > 0 && batchBytes + itemBytes > MAX_BATCH_BYTES) break;
          const ref = targetDb.collection(pipeline.name).doc(String(item.docId));
          batch.set(ref, item.data, { merge: true });
          chunk.push(item);
          batchBytes += itemBytes;
          idx += 1;
        }
        await batch.commit();
        for (const item of chunk) doneIds.add(String(item.docId));
        migratedCount += chunk.length;
        checkpoint.completedCollections[pipeline.name] = Array.from(doneIds);
        if (persistCheckpoint) persistCheckpoint(checkpoint);
      }
    }

    const status = failedCount === 0 ? (readOnly ? `${modeLabel}_VALID` : 'MIGRATED') : 'PARTIAL_FAILURE';
    summary.push({
      collection: pipeline.name,
      sourceCount: rows.length,
      migratedCount,
      failedCount,
      duplicateCount,
      validationStatus: status,
    });
  }

  return { summary, failedRecords, checkpoint };
}

export { COLLECTION_PIPELINES };

async function run() {
  const modeLabel = isEmulator
    ? 'EMULATOR'
    : isExecute
      ? 'PRODUCTION_EXECUTE'
      : isValidate
        ? 'VALIDATE_ONLY'
        : 'DRY_RUN';

  console.log(`=== MessMate PostgreSQL -> Firestore Migration (${modeLabel}) ===`);

  await verifyDatabaseIdentity();

  let targetDb = null;
  if (isEmulator) {
    targetDb = initEmulatorFirestore(targetProjectId || 'demo-messmate-local');
    console.log(`Connected to Firestore Emulator at ${process.env.FIRESTORE_EMULATOR_HOST} (project=${targetProjectId || 'demo-messmate-local'})`);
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
    if (!isFirebaseInitialized || !configuredFirestoreDb) {
      throw new Error('BLOCKER: Firebase Admin SDK is not initialized. Set Firebase credentials before live migration.');
    }
    const adminApp = getApps()[0];
    const resolvedProjectId =
      adminApp?.options?.projectId ||
      adminApp?.options?.credential?.projectId ||
      configuredFirestoreDb?.projectId ||
      null;
    if (resolvedProjectId && resolvedProjectId !== targetProjectId) {
      throw new Error(
        `SAFETY ABORT: Initialized Firebase Admin project "${resolvedProjectId}" does not match --project="${targetProjectId}".`
      );
    }
    targetDb = configuredFirestoreDb;
  }

  if (isValidate || isExecute || isEmulator) {
    await runReferentialIntegrityValidation();
  }

  const pipelines = targetCollection
    ? COLLECTION_PIPELINES.filter((p) => p.name === targetCollection)
    : COLLECTION_PIPELINES;

  const checkpoint = loadCheckpoint();
  const readOnly = isDryRun || isValidate || !targetDb;
  const { summary, failedRecords } = await migrateCollectionPipelines({
    pipelines,
    targetDb,
    readOnly,
    modeLabel,
    checkpoint,
    persistCheckpoint: saveCheckpoint,
  });

  checkpoint.failedRecords = failedRecords;
  if (!isDryRun && !isValidate) {
    saveCheckpoint(checkpoint);
  }

  console.table(summary);
  if (failedRecords.length > 0) {
    console.error('Failed records:', failedRecords);
    process.exit(1);
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  run()
    .catch((err) => {
      console.error('Migration error:', err.message);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
