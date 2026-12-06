import { firestoreDb, isFirebaseInitialized } from '../config/firebase.js';

/**
 * Firestore Backend Data-Access Adapter (Phase 5)
 * Keeps Express business logic & API contracts intact while allowing
 * controlled DB_DRIVER=firestore cutover with DB_DRIVER=postgres rollback.
 */

export const roundMoney = (val) => Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

export const toDateYmdIST = (dateInput = new Date()) =>
  new Date(dateInput).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const attendanceDocId = (customerId, dateInput, mealType) =>
  `${customerId}_${toDateYmdIST(dateInput)}_${mealType}`;

const requireDb = () => {
  if (!isFirebaseInitialized || !firestoreDb) {
    throw new Error('Firebase Firestore is not initialized. Provide Firebase Admin credentials first.');
  }
  return firestoreDb;
};

export const assertParentExists = async (collectionName, docId, tx = null) => {
  const db = requireDb();
  const ref = db.collection(collectionName).doc(String(docId));
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) {
    throw new Error(`Foreign reference violation: ${collectionName}/${docId} does not exist.`);
  }
  return { id: snap.id, ...snap.data() };
};

/**
 * Paginated collection query helper.
 */
export const listCollection = async (collectionName, { filters = [], orderByField = 'createdAt', direction = 'desc', page = 1, limit = 20 } = {}) => {
  const db = requireDb();
  let query = db.collection(collectionName);
  for (const [field, op, value] of filters) {
    if (value !== undefined) {
      query = query.where(field, op, value);
    }
  }
  if (orderByField) {
    query = query.orderBy(orderByField, direction);
  }
  const offset = Math.max(0, (Number(page) - 1) * Number(limit));
  const snap = await query.offset(offset).limit(Number(limit)).get();
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return { items, page: Number(page), limit: Number(limit), count: items.length };
};

/**
 * Transactional QR / Manual Attendance with composite duplicate prevention.
 */
export const recordAttendanceAtomic = async ({ id, customerId, date, mealType, method, markedByUserId, notes }) => {
  const db = requireDb();
  const dateYmd = toDateYmdIST(date);
  const docId = attendanceDocId(customerId, dateYmd, mealType);
  const attRef = db.collection('attendance').doc(docId);

  return db.runTransaction(async (tx) => {
    await assertParentExists('customers', customerId, tx);
    const existing = await tx.get(attRef);
    if (existing.exists) {
      const err = new Error('DUPLICATE_ATTENDANCE');
      err.code = 'DUPLICATE_ATTENDANCE';
      err.existing = { id: existing.id, ...existing.data() };
      throw err;
    }

    const nowIso = new Date().toISOString();
    const record = {
      id: id || docId,
      customerId,
      date: dateYmd,
      mealType,
      method,
      markedByUserId: markedByUserId || null,
      notes: notes || null,
      scannedAt: nowIso,
      createdAt: nowIso,
    };
    tx.set(attRef, record);
    return record;
  });
};

/**
 * Idempotent Payment Verification + Atomic Invoice & Customer Advance Update.
 */
export const verifyPaymentAtomic = async ({ paymentId, targetStatus, verifiedByUserId, remarks }) => {
  const db = requireDb();
  const payRef = db.collection('payments').doc(String(paymentId));

  return db.runTransaction(async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) {
      throw new Error(`Payment ${paymentId} not found.`);
    }
    const payment = paySnap.data();
    if (payment.status !== 'PENDING') {
      return { alreadyProcessed: true, payment: { id: paySnap.id, ...payment } };
    }

    const custRef = db.collection('customers').doc(String(payment.customerId));
    const custSnap = await tx.get(custRef);
    if (!custSnap.exists) {
      throw new Error(`Customer ${payment.customerId} not found.`);
    }
    const customer = custSnap.data();

    let invSnap = null;
    let invRef = null;
    if (payment.invoiceId) {
      invRef = db.collection('invoices').doc(String(payment.invoiceId));
      invSnap = await tx.get(invRef);
    }

    const nowIso = new Date().toISOString();
    tx.update(payRef, {
      status: targetStatus,
      verifiedByUserId: verifiedByUserId || null,
      verifiedAt: nowIso,
      remarks: remarks || payment.remarks || null,
      updatedAt: nowIso,
    });

    if (targetStatus === 'VERIFIED') {
      const amt = roundMoney(payment.amount);
      if (invSnap && invSnap.exists) {
        const inv = invSnap.data();
        const newPaid = roundMoney(Number(inv.paidAmount || 0) + amt);
        const total = roundMoney(inv.totalAmount);
        const newBalance = roundMoney(Math.max(0, total - newPaid));
        const overpay = roundMoney(Math.max(0, newPaid - total));
        tx.update(invRef, {
          paidAmount: newPaid,
          balanceDue: newBalance,
          status: newBalance === 0 ? 'PAID' : 'PARTIALLY_PAID',
          updatedAt: nowIso,
        });
        if (overpay > 0) {
          tx.update(custRef, {
            advanceBalance: roundMoney(Number(customer.advanceBalance || 0) + overpay),
            updatedAt: nowIso,
          });
        }
      } else {
        tx.update(custRef, {
          advanceBalance: roundMoney(Number(customer.advanceBalance || 0) + amt),
          updatedAt: nowIso,
        });
      }
    }

    return {
      alreadyProcessed: false,
      payment: { id: paySnap.id, ...payment, status: targetStatus, verifiedAt: nowIso },
    };
  });
};

/**
 * Atomic Subscription Creation / Activation.
 */
export const activateSubscriptionAtomic = async ({ subscriptionId, customerId, planId, startDate, endDate, amount, discount = 0 }) => {
  const db = requireDb();
  const subRef = db.collection('subscriptions').doc(String(subscriptionId));

  return db.runTransaction(async (tx) => {
    await assertParentExists('customers', customerId, tx);
    await assertParentExists('subscriptionPlans', planId, tx);
    const nowIso = new Date().toISOString();
    const doc = {
      id: subscriptionId,
      customerId,
      planId,
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString(),
      amount: roundMoney(amount),
      discount: roundMoney(discount),
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    tx.set(subRef, doc, { merge: true });
    return doc;
  });
};

export const writeAuditLog = async ({ id, userId, action, entityType, entityId, details }) => {
  const db = requireDb();
  const ref = id ? db.collection('auditLogs').doc(String(id)) : db.collection('auditLogs').doc();
  const payload = {
    id: ref.id,
    userId: userId || null,
    action,
    entityType: entityType || null,
    entityId: entityId || null,
    details: details || null,
    createdAt: new Date().toISOString(),
  };
  await ref.set(payload, { merge: true });
  return payload;
};
