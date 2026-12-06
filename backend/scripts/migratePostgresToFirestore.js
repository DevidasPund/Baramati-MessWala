import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { firestoreDb, isFirebaseInitialized } from '../src/config/firebase.js';
import { roundMoney, toDateYmdIST, attendanceDocId } from '../src/repositories/firestoreAdapter.js';

/**
 * Phase 6 — Repeatable, Idempotent PostgreSQL -> Firestore Migration Tool
 * Usage:
 *   node scripts/migratePostgresToFirestore.js --dry-run
 *   node scripts/migratePostgresToFirestore.js [--collection=customers]
 */

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const collectionArg = args.find((a) => a.startsWith('--collection='));
const targetCollection = collectionArg ? collectionArg.split('=')[1] : null;

const prisma = new PrismaClient();
const BATCH_LIMIT = 450;

const toIso = (d) => (d ? new Date(d).toISOString() : null);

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
        passwordHash: u.passwordHash, // Bcrypt hash only; never plaintext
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
        tokenHash: r.tokenHash,
        expiresAt: toIso(r.expiresAt),
        used: Boolean(r.used),
        createdAt: toIso(r.createdAt),
      },
    }),
  },
];

async function run() {
  console.log(`=== MessMate PostgreSQL -> Firestore Migration (${isDryRun ? 'DRY RUN' : 'LIVE'}) ===`);

  if (!isDryRun && (!isFirebaseInitialized || !firestoreDb)) {
    console.error('BLOCKER: Firebase Admin SDK is not initialized. Set Firebase credentials before live migration.');
    process.exit(1);
  }

  const pipelines = targetCollection
    ? COLLECTION_PIPELINES.filter((p) => p.name === targetCollection)
    : COLLECTION_PIPELINES;

  const summary = [];

  for (const pipeline of pipelines) {
    const rows = await pipeline.fetch();
    const seenIds = new Set();
    const transformed = [];
    let failedCount = 0;
    let duplicateCount = 0;

    for (const row of rows) {
      try {
        const doc = pipeline.transform(row);
        if (!doc.docId) throw new Error('Missing docId');
        if (seenIds.has(doc.docId)) {
          duplicateCount += 1;
          continue;
        }
        seenIds.add(doc.docId);
        transformed.push(doc);
      } catch (err) {
        failedCount += 1;
        console.error(`[${pipeline.name}] Transform failed for row ${row?.id}:`, err.message);
      }
    }

    let migratedCount = 0;
    if (isDryRun) {
      migratedCount = transformed.length;
    } else {
      for (let i = 0; i < transformed.length; i += BATCH_LIMIT) {
        const chunk = transformed.slice(i, i + BATCH_LIMIT);
        const batch = firestoreDb.batch();
        for (const item of chunk) {
          const ref = firestoreDb.collection(pipeline.name).doc(String(item.docId));
          batch.set(ref, item.data, { merge: true });
        }
        await batch.commit();
        migratedCount += chunk.length;
      }
    }

    const status = failedCount === 0 ? (isDryRun ? 'DRY_RUN_VALID' : 'MIGRATED') : 'PARTIAL_FAILURE';
    summary.push({
      collection: pipeline.name,
      sourceCount: rows.length,
      migratedCount,
      failedCount,
      duplicateCount,
      validationStatus: status,
    });
  }

  console.table(summary);
  const totalFailed = summary.reduce((s, r) => s + r.failedCount, 0);
  if (totalFailed > 0) process.exit(1);
}

run()
  .catch((err) => {
    console.error('Migration error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
