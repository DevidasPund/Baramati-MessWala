import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DB_VERSION,
  STORE_NAME,
  MAX_SYNC_RETRIES,
  enqueueOfflineScan,
  getPendingOfflineScans,
  getOfflineQueueSnapshot,
  syncOfflineQueue,
  resetRetryableScans,
  clearOfflineQueueForUser,
  calculateRetryDelayMs,
  OfflineStorageError,
  OfflineScanValidationError,
} from '../src/utils/offlineQueue.js';
import { buildQueuedScanResult } from '../src/utils/scanFeedback.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

function createMockIndexedDbFactory({
  initialVersion = 0,
  initialStores = {},
  unavailable = false,
  quotaLimit = Infinity,
} = {}) {
  let version = initialVersion;
  const stores = new Map();
  for (const [name, config] of Object.entries(initialStores)) {
    stores.set(name, {
      keyPath: config.keyPath,
      indexes: new Set(config.indexes || []),
      records: new Map(Object.entries(config.records || {})),
    });
  }

  return {
    _inspectStore: (name) => stores.get(name),
    open(_dbName, requestedVersion) {
      if (unavailable) {
        const err = new Error('IndexedDB blocked in private mode');
        err.name = 'SecurityError';
        throw err;
      }

      const req = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        const oldVersion = version;
        const db = {
          get objectStoreNames() {
            return {
              contains: (name) => stores.has(name),
            };
          },
          createObjectStore(name, opts) {
            const storeMeta = {
              keyPath: opts?.keyPath || 'id',
              indexes: new Set(),
              records: new Map(),
            };
            stores.set(name, storeMeta);
            return {
              createIndex(indexName) {
                storeMeta.indexes.add(indexName);
              },
            };
          },
          deleteObjectStore(name) {
            stores.delete(name);
          },
          close() {},
          transaction(storeName) {
            const meta = stores.get(storeName);
            if (!meta) throw new Error(`Missing store ${storeName}`);
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              objectStore() {
                return {
                  getAll() {
                    const opReq = { result: null, onsuccess: null };
                    queueMicrotask(() => {
                      opReq.result = Array.from(meta.records.values()).map((r) => ({ ...r }));
                      opReq.onsuccess?.();
                      tx.oncomplete?.();
                    });
                    return opReq;
                  },
                  add(record) {
                    const opReq = { result: null, onsuccess: null };
                    queueMicrotask(() => {
                      if (meta.records.size >= quotaLimit) {
                        const qErr = new Error('Storage quota exceeded');
                        qErr.name = 'QuotaExceededError';
                        tx.error = qErr;
                        tx.onerror?.();
                        return;
                      }
                      const key = record[meta.keyPath];
                      if (meta.records.has(key)) {
                        const dupErr = new Error('ConstraintError');
                        dupErr.name = 'ConstraintError';
                        tx.error = dupErr;
                        tx.onerror?.();
                        return;
                      }
                      meta.records.set(key, { ...record });
                      opReq.result = key;
                      opReq.onsuccess?.();
                      tx.oncomplete?.();
                    });
                    return opReq;
                  },
                  put(record) {
                    const opReq = { result: null, onsuccess: null };
                    queueMicrotask(() => {
                      meta.records.set(record[meta.keyPath], { ...record });
                      opReq.result = record[meta.keyPath];
                      opReq.onsuccess?.();
                      tx.oncomplete?.();
                    });
                    return opReq;
                  },
                  delete(key) {
                    meta.records.delete(key);
                    queueMicrotask(() => tx.oncomplete?.());
                  },
                };
              },
            };
            return tx;
          },
        };

        req.result = db;
        if (oldVersion < requestedVersion) {
          version = requestedVersion;
          req.onupgradeneeded?.({
            oldVersion,
            newVersion: requestedVersion,
            target: { result: db },
          });
        }
        req.onsuccess?.();
      });

      return req;
    },
  };
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function createUnsignedFakeSignedPass({ cid = 'cust-1', expOffsetSec = 120 } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ cid, v: 'digest123', iat: nowSec, exp: nowSec + expOffsetSec, n: 'nonce1' })
  ).toString('base64url');
  return `bmw_sqr_${payload}.fakesig123`;
}

test('1. IndexedDB v1->v2 upgrade, persistence across reloads & zero secrets/PII stored', async () => {
  const indexedDbApi = createMockIndexedDbFactory({
    initialVersion: 1,
    initialStores: {
      [STORE_NAME]: {
        keyPath: 'offlineId',
        records: { legacy_1: { offlineId: 'legacy_1', qrToken: 'raw_secret' } },
      },
    },
  });

  const qrToken = 'bmw_qr_secret_static_token_abc123';
  const res = await enqueueOfflineScan(
    {
      actorUserId: 'staff-user-1',
      actorRole: 'STAFF',
      scanMethod: 'STAFF_SCANS_CUSTOMER',
      qrToken,
      customerName: 'Secret Name Should Not Persist',
      phone: '9876543210',
      mealType: 'LUNCH',
    },
    { indexedDbApi }
  );

  assert.equal(res.queued, true);
  assert.equal(res.duplicateInQueue, false);

  // Verify v2 upgrade dropped unsafe v1 store cleanly and stored zero secrets/PII
  const storeMeta = indexedDbApi._inspectStore(STORE_NAME);
  assert.equal(storeMeta.keyPath, 'idempotencyKey');
  assert.equal(storeMeta.records.has('legacy_1'), false);

  const pendingAfterRefresh = await getPendingOfflineScans('staff-user-1', { indexedDbApi });
  assert.equal(pendingAfterRefresh.length, 1);
  assert.equal(pendingAfterRefresh[0].idempotencyKey, res.record.idempotencyKey);
  assert.equal(pendingAfterRefresh[0].subjectType, 'STATIC_QR_HASH');
  assert.equal(pendingAfterRefresh[0].qrToken, undefined);
  assert.equal(pendingAfterRefresh[0].customerName, undefined);
  assert.equal(pendingAfterRefresh[0].phone, undefined);
  assert.doesNotMatch(pendingAfterRefresh[0].scanReference, /bmw_qr_secret_static_token/);
  assert.equal(DB_VERSION, 2);
});

test('2. Scan validation rejects invalid QR codes, URLs, expired signed passes & prevents duplicate queue insertion', async () => {
  const indexedDbApi = createMockIndexedDbFactory();

  await assert.rejects(
    () =>
      enqueueOfflineScan(
        { actorUserId: 'staff-1', qrToken: 'https://phishing.example.com/pay', mealType: 'LUNCH' },
        { indexedDbApi }
      ),
    OfflineScanValidationError
  );

  const expiredPass = createUnsignedFakeSignedPass({ cid: 'cust-1', expOffsetSec: -60 });
  await assert.rejects(
    () =>
      enqueueOfflineScan(
        { actorUserId: 'staff-1', qrToken: expiredPass, mealType: 'LUNCH' },
        { indexedDbApi }
      ),
    OfflineScanValidationError
  );

  const validPass = createUnsignedFakeSignedPass({ cid: 'cust-99', expOffsetSec: 120 });
  const first = await enqueueOfflineScan(
    { actorUserId: 'staff-1', qrToken: validPass, mealType: 'DINNER' },
    { indexedDbApi }
  );
  const second = await enqueueOfflineScan(
    { actorUserId: 'staff-1', qrToken: validPass, mealType: 'DINNER' },
    { indexedDbApi }
  );

  assert.equal(first.queued, true);
  assert.equal(second.queued, false);
  assert.equal(second.duplicateInQueue, true);
});

test('3. Sync handles SYNCED, ALREADY_RECORDED, permanent errors, auth expiry (401), exponential backoff & bounded retries', async () => {
  const indexedDbApi = createMockIndexedDbFactory();
  const storageApi = createMemoryStorage();
  let currentNowMs = 1_770_000_000_000;
  const nowFn = () => new Date(currentNowMs);

  const q1 = await enqueueOfflineScan(
    { actorUserId: 'staff-1', customerId: 'cust-101', mealType: 'LUNCH' },
    { indexedDbApi, nowFn }
  );
  const q2 = await enqueueOfflineScan(
    { actorUserId: 'staff-1', customerId: 'cust-102', mealType: 'LUNCH' },
    { indexedDbApi, nowFn }
  );
  const q3 = await enqueueOfflineScan(
    { actorUserId: 'staff-1', customerId: 'cust-103', mealType: 'LUNCH' },
    { indexedDbApi, nowFn }
  );
  const q4 = await enqueueOfflineScan(
    { actorUserId: 'staff-1', customerId: 'cust-104', mealType: 'DINNER' },
    { indexedDbApi, nowFn }
  );

  // Step A: Simulate 401 session expiry -> pauses queue cleanly without deleting or exhausting retries
  const mock401Api = {
    post: async () => {
      const err = new Error('Unauthorized');
      err.response = { status: 401, data: { message: 'Token expired' } };
      throw err;
    },
  };
  const authRes = await syncOfflineQueue(mock401Api, {
    actorUserId: 'staff-1',
    hasAuthToken: true,
    indexedDbApi,
    storageApi,
    lockApi: null,
    nowFn,
  });
  assert.equal(authRes.authExpired, true);
  const after401 = await getOfflineQueueSnapshot('staff-1', { indexedDbApi });
  assert.equal(after401.pendingCount, 4);
  assert.equal(after401.authPausedCount, 4);
  assert.equal(after401.items[0].retryCount, 0);

  // Step B: Mixed outcomes after re-authentication (q1 synced, q2 duplicate, q3 permanent ineligible, q4 temporary retryable)
  const mixedApi = {
    post: async () => ({
      data: {
        results: [
          { idempotencyKey: q1.record.idempotencyKey, outcome: 'SYNCED', attendanceId: 'att-1' },
          { idempotencyKey: q2.record.idempotencyKey, outcome: 'ALREADY_RECORDED', code: 'ALREADY_MARKED' },
          { idempotencyKey: q3.record.idempotencyKey, outcome: 'NOT_ELIGIBLE', code: 'CUSTOMER_SUSPENDED', reason: 'Suspended' },
          { idempotencyKey: q4.record.idempotencyKey, outcome: 'TEMPORARY_ERROR', code: 'SERVER_TEMPORARY', reason: 'Temp DB error', retryable: true },
        ],
      },
    }),
  };

  const syncRes = await syncOfflineQueue(mixedApi, {
    actorUserId: 'staff-1',
    hasAuthToken: true,
    indexedDbApi,
    storageApi,
    lockApi: null,
    nowFn,
  });

  assert.equal(syncRes.syncedCount, 1);
  assert.equal(syncRes.alreadyRecordedCount, 1);
  assert.equal(syncRes.failedCount, 2);

  // Terminal SYNCED & ALREADY_RECORDED cleaned up; q3 FAILED_PERMANENT, q4 FAILED_RETRYABLE (retry 1/5)
  const snapB = await getOfflineQueueSnapshot('staff-1', { indexedDbApi });
  assert.equal(snapB.items.length, 2);
  const item3 = snapB.items.find((i) => i.idempotencyKey === q3.record.idempotencyKey);
  const item4 = snapB.items.find((i) => i.idempotencyKey === q4.record.idempotencyKey);
  assert.equal(item3.status, 'FAILED_PERMANENT');
  assert.equal(item4.status, 'FAILED_RETRYABLE');
  assert.equal(item4.retryCount, 1);
  assert.equal(calculateRetryDelayMs(1), 2000);
  assert.equal(calculateRetryDelayMs(2), 4000);
  assert.equal(calculateRetryDelayMs(6), 60000);

  // Step C: Attempting immediate sync before nextRetryAt skips q4; advancing clock triggers remaining retries until MAX_SYNC_RETRIES
  let postCount = 0;
  const tempFailApi = {
    post: async () => {
      postCount++;
      const err = new Error('503 Service Unavailable');
      err.response = { status: 503 };
      throw err;
    },
  };

  await syncOfflineQueue(tempFailApi, {
    actorUserId: 'staff-1',
    hasAuthToken: true,
    indexedDbApi,
    storageApi,
    lockApi: null,
    nowFn,
  });
  assert.equal(postCount, 0, 'Must respect backoff window before nextRetryAt');

  for (let attempt = 2; attempt <= MAX_SYNC_RETRIES; attempt++) {
    currentNowMs += 70_000;
    await syncOfflineQueue(tempFailApi, {
      actorUserId: 'staff-1',
      hasAuthToken: true,
      indexedDbApi,
      storageApi,
      lockApi: null,
      nowFn,
    });
  }

  const snapExhausted = await getOfflineQueueSnapshot('staff-1', { indexedDbApi });
  const item4Final = snapExhausted.items.find((i) => i.idempotencyKey === q4.record.idempotencyKey);
  assert.equal(item4Final.retryCount, MAX_SYNC_RETRIES);
  assert.equal(item4Final.status, 'FAILED_PERMANENT');
  assert.equal(item4Final.lastErrorCategory, 'MAX_RETRIES_EXCEEDED');

  await resetRetryableScans('staff-1', { indexedDbApi });
  const clearedCount = await clearOfflineQueueForUser('staff-1', { onlyFailed: true }, { indexedDbApi });
  assert.equal(clearedCount, 2);
});

test('4. Multi-tab sync lock & logout/account-switch isolation prevent cross-user or concurrent sync', async () => {
  const indexedDbApi = createMockIndexedDbFactory();
  const storageApi = createMemoryStorage();

  await enqueueOfflineScan(
    { actorUserId: 'user-A', customerId: 'cust-a-1', mealType: 'LUNCH' },
    { indexedDbApi }
  );

  // Simulate another tab holding active lock lease
  storageApi.setItem(
    'messmate_offline_sync_lease_v2',
    JSON.stringify({ tabId: 'tab_other', actorUserId: 'user-A', expiresAt: Date.now() + 20000 })
  );

  let called = false;
  const apiClient = {
    post: async () => {
      called = true;
      return { data: { results: [] } };
    },
  };

  const lockedResult = await syncOfflineQueue(apiClient, {
    actorUserId: 'user-A',
    hasAuthToken: true,
    tabId: 'tab_current',
    indexedDbApi,
    storageApi,
    lockApi: null,
  });
  assert.equal(lockedResult.skippedLocked, true);
  assert.equal(called, false);

  // Release lock, then switch to user-B -> user-A's item must NOT be synchronized under user-B's session
  storageApi.removeItem('messmate_offline_sync_lease_v2');
  const userBResult = await syncOfflineQueue(apiClient, {
    actorUserId: 'user-B',
    hasAuthToken: true,
    indexedDbApi,
    storageApi,
    lockApi: null,
  });
  assert.equal(userBResult.syncedCount, 0);
  assert.equal(called, false);

  // Logged-out / missing token never syncs
  const loggedOutResult = await syncOfflineQueue(apiClient, {
    actorUserId: 'user-A',
    hasAuthToken: false,
    indexedDbApi,
    storageApi,
    lockApi: null,
  });
  assert.equal(loggedOutResult.skippedAuth, true);
  assert.equal(called, false);
});

test('5. Storage quota & unavailable IndexedDB fail gracefully without crashing callers', async () => {
  const unavailableIdb = createMockIndexedDbFactory({ unavailable: true });
  await assert.rejects(
    () =>
      enqueueOfflineScan(
        { actorUserId: 'staff-1', customerId: 'cust-1', mealType: 'LUNCH' },
        { indexedDbApi: unavailableIdb }
      ),
    (err) => err instanceof OfflineStorageError && err.code === 'STORAGE_UNAVAILABLE'
  );

  const fullIdb = createMockIndexedDbFactory({ quotaLimit: 0 });
  await assert.rejects(
    () =>
      enqueueOfflineScan(
        { actorUserId: 'staff-1', customerId: 'cust-1', mealType: 'LUNCH' },
        { indexedDbApi: fullIdb }
      ),
    (err) => err instanceof OfflineStorageError && err.code === 'STORAGE_QUOTA_EXCEEDED'
  );
});

test('6. UI integration: Admin, Staff & Customer scanners use OfflineQueueStatusBanner and distinct queued feedback', () => {
  const queuedCard = buildQueuedScanResult({ customerCode: 'BMW-2026-001', mealType: 'LUNCH' });
  assert.equal(queuedCard.status, 'queued');
  assert.equal(queuedCard.success, false);
  assert.equal(queuedCard.queuedOffline, true);

  const adminSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/admin/AdminQrScannerPage.jsx'), 'utf8');
  const staffSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/staff/StaffQrScannerPage.jsx'), 'utf8');
  const custSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/customer/CustomerScanMessQrPage.jsx'), 'utf8');
  const cardSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/common/QrScanResultCard.jsx'), 'utf8');
  const bannerSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/common/OfflineQueueStatusBanner.jsx'), 'utf8');

  for (const src of [adminSrc, staffSrc, custSrc]) {
    assert.match(src, /useOfflineAttendanceQueue/);
    assert.match(src, /OfflineQueueStatusBanner/);
    assert.match(src, /buildQueuedScanResult/);
  }
  assert.match(cardSrc, /Queued Offline/);
  assert.match(bannerSrc, /Sync Now/);
  assert.match(bannerSrc, /ऑफलाइन मोड सुरू/);
});
