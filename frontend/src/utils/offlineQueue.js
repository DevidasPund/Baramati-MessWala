// Versioned IndexedDB Offline Attendance Queue with Safe Sync, Multi-Tab Locking & User Isolation

export const DB_NAME = 'messmate_offline_db';
export const DB_VERSION = 2;
export const STORE_NAME = 'attendance_queue';

export const MAX_SYNC_RETRIES = 5;
export const SYNC_BATCH_SIZE = 10;
export const BASE_RETRY_DELAY_MS = 2000;
export const MAX_RETRY_DELAY_MS = 60000;
export const LOCK_LEASE_MS = 30000;

const LOCK_STORAGE_KEY = 'messmate_offline_sync_lease_v2';
const BROADCAST_CHANNEL_NAME = 'messmate_offline_queue_channel';

const VALID_MEAL_TYPES = new Set(['BREAKFAST', 'LUNCH', 'DINNER']);
const SIGNED_QR_PREFIX = 'bmw_sqr_';
const STATIC_QR_TOKEN_RE = /^[A-Za-z0-9_.-]{10,256}$/;
const MESS_SESSION_TOKEN_RE = /^bmw_sess_[A-Za-z0-9_-]{12,256}$/;
const UUID_OR_ID_RE = /^[A-Za-z0-9_-]{6,128}$/;

export class OfflineStorageError extends Error {
  constructor(message, code = 'STORAGE_ERROR') {
    super(message);
    this.name = 'OfflineStorageError';
    this.code = code;
  }
}

export class OfflineScanValidationError extends Error {
  constructor(message, code = 'INVALID_SCAN') {
    super(message);
    this.name = 'OfflineScanValidationError';
    this.code = code;
  }
}

function getDefaultIndexedDb() {
  return typeof globalThis !== 'undefined' && globalThis.indexedDB ? globalThis.indexedDB : null;
}

function getDefaultStorage() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function generateIdempotencyKey() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return `att_off_${globalThis.crypto.randomUUID()}`;
  }
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 10);
  return `att_off_${Date.now()}_${randA}_${randB}`;
}

function toISTDateKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

// Pure-JS FIPS 180-4 SHA-256 fallback for environments where crypto.subtle is unavailable (e.g. non-HTTPS LAN dev)
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256FallbackHex(input) {
  const utf8 = unescape(encodeURIComponent(String(input)));
  const bytes = [];
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) {
    bytes.push((bitLen / Math.pow(2, i * 8)) & 0xff);
  }

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const w = new Array(64);
    for (let i = 0; i < 16; i++) {
      w[i] =
        (bytes[chunk + i * 4] << 24) |
        (bytes[chunk + i * 4 + 1] << 16) |
        (bytes[chunk + i * 4 + 2] << 8) |
        bytes[chunk + i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => (val >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256Hex(value) {
  const input = String(value);
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
      const encoded = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall through to pure JS SHA-256
  }
  return sha256FallbackHex(input);
}

function decodeBase64UrlJson(b64url) {
  const base64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  let jsonStr;
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    jsonStr = typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : binary;
  } else {
    jsonStr = Buffer.from(base64, 'base64').toString('utf8');
  }
  return JSON.parse(jsonStr);
}

export function calculateRetryDelayMs(retryCount) {
  const safeCount = Math.max(1, Number(retryCount) || 1);
  return Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * Math.pow(2, safeCount - 1));
}

export function isRetryableSyncError(err) {
  if (!err) return false;
  if (err.response?.status === 401 || err.status === 401) return false;
  if (err.response?.status === 403 || err.status === 403) return false;
  if (err.response?.status === 400 || err.status === 400) return false;
  const status = err.response?.status || err.status;
  if (!err.response && !status) return true; // Network outage / offline / aborted
  if (status === 429 || (status >= 500 && status <= 599)) return true;
  if (err.code === 'ECONNABORTED' || err.message?.includes('timeout') || err.message?.includes('Network Error')) {
    return true;
  }
  return false;
}

export function normalizeOfflineErrorCategory(err) {
  const status = err?.response?.status || err?.status;
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'SERVER_TEMPORARY';
  if (!err?.response) return 'NETWORK_ERROR';
  return 'SYNC_FAILED';
}

function broadcastQueueUpdate(detail = {}) {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.BroadcastChannel === 'function') {
      const ch = new globalThis.BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage({ type: 'QUEUE_UPDATED', ...detail });
      ch.close();
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('messmate:offline-queue-updated', { detail }));
    }
  } catch {
    // Ignore broadcast failures
  }
}

export function openQueueDB(indexedDbApi = getDefaultIndexedDb()) {
  return new Promise((resolve, reject) => {
    if (!indexedDbApi || typeof indexedDbApi.open !== 'function') {
      reject(new OfflineStorageError('ऑफलाइन स्टोरेज उपलब्ध नाही. (IndexedDB unavailable.)', 'STORAGE_UNAVAILABLE'));
      return;
    }

    let request;
    try {
      request = indexedDbApi.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(
        new OfflineStorageError(
          err?.message || 'ऑफलाइन स्टोरेज उघडता आले नाही.',
          err?.name === 'QuotaExceededError' ? 'STORAGE_QUOTA_EXCEEDED' : 'STORAGE_UNAVAILABLE'
        )
      );
      return;
    }

    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      const oldVersion = e.oldVersion || 0;

      // Safely upgrade v1 (keyPath: offlineId storing raw tokens) to v2 (keyPath: idempotencyKey, zero secrets)
      if (oldVersion > 0 && oldVersion < 2 && db.objectStoreNames.contains(STORE_NAME)) {
        db.deleteObjectStore(STORE_NAME);
      }

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
        store.createIndex('by_actorUserId', 'actorUserId', { unique: false });
        store.createIndex('by_status', 'status', { unique: false });
        store.createIndex('by_dedupeKey', 'dedupeKey', { unique: false });
        store.createIndex('by_createdAt', 'createdAt', { unique: false });
      }
    };

    request.onblocked = () => {
      reject(new OfflineStorageError('Database upgrade blocked by another tab.', 'STORAGE_BLOCKED'));
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // Safe close on cross-tab version bump
        }
      };
      resolve(db);
    };

    request.onerror = () => {
      const err = request.error;
      const code =
        err?.name === 'QuotaExceededError'
          ? 'STORAGE_QUOTA_EXCEEDED'
          : 'STORAGE_UNAVAILABLE';
      reject(new OfflineStorageError(err?.message || 'IndexedDB open failed.', code));
    };
  });
}

function runIdbTransaction(db, mode, executor) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(STORE_NAME, mode);
    } catch (err) {
      reject(new OfflineStorageError(err?.message || 'Failed to create IndexedDB transaction.', 'STORAGE_UNAVAILABLE'));
      return;
    }

    const store = tx.objectStore(STORE_NAME);
    let opResult;

    tx.oncomplete = () => resolve(opResult);
    tx.onerror = () => {
      const err = tx.error;
      reject(
        new OfflineStorageError(
          err?.message || 'IndexedDB transaction error.',
          err?.name === 'QuotaExceededError' ? 'STORAGE_QUOTA_EXCEEDED' : 'STORAGE_ERROR'
        )
      );
    };
    tx.onabort = () => {
      const err = tx.error;
      reject(
        new OfflineStorageError(
          err?.message || 'IndexedDB transaction aborted.',
          err?.name === 'QuotaExceededError' ? 'STORAGE_QUOTA_EXCEEDED' : 'STORAGE_ERROR'
        )
      );
    };

    try {
      const maybeReq = executor(store, (val) => {
        opResult = val;
      });
      if (maybeReq && typeof maybeReq === 'object' && 'onsuccess' in maybeReq) {
        maybeReq.onsuccess = () => {
          opResult = maybeReq.result;
        };
      }
    } catch (err) {
      reject(
        new OfflineStorageError(
          err?.message || 'IndexedDB execution error.',
          err?.name === 'QuotaExceededError' ? 'STORAGE_QUOTA_EXCEEDED' : 'STORAGE_ERROR'
        )
      );
    }
  });
}

export async function validateOfflineScanInput(scan, now = new Date()) {
  if (!scan || typeof scan !== 'object') {
    throw new OfflineScanValidationError('स्कॅन डेटा अवैध आहे.', 'INVALID_SCAN');
  }

  const actorUserId = typeof scan.actorUserId === 'string' ? scan.actorUserId.trim() : '';
  if (!actorUserId) {
    throw new OfflineScanValidationError('वापरकर्ता सत्र अवैध आहे. कृपया पुन्हा लॉगिन करा.', 'UNAUTHENTICATED');
  }

  const actorRole = typeof scan.actorRole === 'string' ? scan.actorRole.trim().toUpperCase() : 'STAFF';
  const scanMethod =
    scan.scanMethod === 'CUSTOMER_SCANS_MESS' || actorRole === 'CUSTOMER'
      ? 'CUSTOMER_SCANS_MESS'
      : 'STAFF_SCANS_CUSTOMER';

  const mealType = typeof scan.mealType === 'string' ? scan.mealType.trim().toUpperCase() : '';
  if (!VALID_MEAL_TYPES.has(mealType)) {
    throw new OfflineScanValidationError('जेवणाचा प्रकार (Breakfast/Lunch/Dinner) अवैध आहे.', 'INVALID_MEAL_TYPE');
  }

  const scannedAtDate = scan.scannedAt ? new Date(scan.scannedAt) : now;
  if (Number.isNaN(scannedAtDate.getTime())) {
    throw new OfflineScanValidationError('स्कॅन वेळ अवैध आहे.', 'INVALID_SCAN_TIME');
  }

  const scanDateIST = scan.date || toISTDateKey(scannedAtDate);
  const nowSec = Math.floor(scannedAtDate.getTime() / 1000);

  if (scanMethod === 'CUSTOMER_SCANS_MESS') {
    const rawSessionToken = typeof scan.sessionToken === 'string' ? scan.sessionToken.trim() : '';
    if (!rawSessionToken || !MESS_SESSION_TOKEN_RE.test(rawSessionToken)) {
      throw new OfflineScanValidationError(
        'अवैध मेस QR कोड. फक्त वैध MessMate काउंटर QR रांगेत सेव्ह केला जाऊ शकतो.',
        'INVALID_QR'
      );
    }
    const sessionHash = await sha256Hex(rawSessionToken);
    return {
      actorUserId,
      actorRole,
      scanMethod,
      subjectType: 'MESS_SESSION_HASH',
      customerId: null,
      customerCode: null,
      passPayload: null,
      passSig: null,
      scanReference: sessionHash,
      mealType,
      scanDateIST,
      scannedAt: scannedAtDate.toISOString(),
      dedupeKey: `${actorUserId}::CUSTOMER_SCANS_MESS::${sessionHash}::${mealType}::${scanDateIST}`,
    };
  }

  // STAFF_SCANS_CUSTOMER
  const explicitCustomerId = typeof scan.customerId === 'string' ? scan.customerId.trim() : '';
  if (explicitCustomerId) {
    if (!UUID_OR_ID_RE.test(explicitCustomerId)) {
      throw new OfflineScanValidationError('अवैध ग्राहक ओळखपत्र.', 'INVALID_CUSTOMER_ID');
    }
    return {
      actorUserId,
      actorRole,
      scanMethod,
      subjectType: 'CUSTOMER_ID',
      customerId: explicitCustomerId,
      customerCode: typeof scan.customerCode === 'string' ? scan.customerCode.trim().slice(0, 32) : null,
      passPayload: null,
      passSig: null,
      scanReference: `cid:${explicitCustomerId}`,
      mealType,
      scanDateIST,
      scannedAt: scannedAtDate.toISOString(),
      dedupeKey: `${actorUserId}::STAFF_SCANS_CUSTOMER::cid:${explicitCustomerId}::${mealType}::${scanDateIST}`,
    };
  }

  let candidate = typeof scan.qrToken === 'string' ? scan.qrToken.trim() : '';
  if (!candidate || candidate.length > 1024) {
    throw new OfflineScanValidationError('अवैध किंवा रिकामा QR कोड.', 'INVALID_QR');
  }

  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    try {
      const parsedJson = JSON.parse(candidate);
      const extracted = parsedJson?.qrToken || parsedJson?.token;
      if (typeof extracted === 'string' && extracted.trim()) {
        candidate = extracted.trim();
      } else {
        throw new OfflineScanValidationError('अवैध QR पेलोड.', 'INVALID_QR');
      }
    } catch (e) {
      if (e instanceof OfflineScanValidationError) throw e;
      throw new OfflineScanValidationError('अवैध QR JSON फॉरमॅट.', 'INVALID_QR');
    }
  }

  // Reject random non-MessMate QR codes (e.g. arbitrary URLs, UPI links, plain text)
  if (/^(https?:\/\/|upi:\/\/|mailto:|tel:|BEGIN:)/i.test(candidate)) {
    throw new OfflineScanValidationError('हा MessMate ग्राहक QR कोड नाही.', 'INVALID_QR');
  }

  if (candidate.startsWith(SIGNED_QR_PREFIX)) {
    const body = candidate.slice(SIGNED_QR_PREFIX.length);
    const parts = body.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new OfflineScanValidationError('अवैध किंवा अपूर्ण MessMate QR पास.', 'INVALID_QR');
    }

    let payload;
    try {
      payload = decodeBase64UrlJson(parts[0]);
    } catch {
      throw new OfflineScanValidationError('अवैध QR डेटा वाचता आला नाही.', 'INVALID_QR');
    }

    if (!payload?.cid || typeof payload.exp !== 'number' || typeof payload.iat !== 'number') {
      throw new OfflineScanValidationError('अवैध QR पास तपशील.', 'INVALID_QR');
    }

    if (nowSec > payload.exp) {
      throw new OfflineScanValidationError(
        'ग्राहकाचा QR पास आधीच कालबाह्य झाला आहे. कृपया पास रिफ्रेश करून पुन्हा स्कॅन करा.',
        'EXPIRED_QR'
      );
    }

    const digestRef = await sha256Hex(`${parts[0]}.${parts[1]}`);
    return {
      actorUserId,
      actorRole,
      scanMethod,
      subjectType: 'SIGNED_PASS',
      customerId: String(payload.cid),
      customerCode: null,
      passPayload: parts[0],
      passSig: parts[1],
      scanReference: `sqr:${digestRef.slice(0, 24)}`,
      mealType,
      scanDateIST,
      scannedAt: scannedAtDate.toISOString(),
      dedupeKey: `${actorUserId}::STAFF_SCANS_CUSTOMER::cid:${String(payload.cid)}::${mealType}::${scanDateIST}`,
    };
  }

  if (!STATIC_QR_TOKEN_RE.test(candidate)) {
    throw new OfflineScanValidationError('अवैध QR कोड फॉरमॅट.', 'INVALID_QR');
  }

  const tokenHash = await sha256Hex(candidate);
  return {
    actorUserId,
    actorRole,
    scanMethod,
    subjectType: 'STATIC_QR_HASH',
    customerId: null,
    customerCode: null,
    passPayload: null,
    passSig: null,
    scanReference: tokenHash,
    mealType,
    scanDateIST,
    scannedAt: scannedAtDate.toISOString(),
    dedupeKey: `${actorUserId}::STAFF_SCANS_CUSTOMER::hash:${tokenHash}::${mealType}::${scanDateIST}`,
  };
}

async function getAllItemsInternal(db) {
  return runIdbTransaction(db, 'readonly', (store) => store.getAll());
}

/**
 * Enqueue an attendance scan into IndexedDB when offline or on transient network failure.
 * Rejects invalid tokens, prevents duplicates, and avoids storing raw secrets or unnecessary PII.
 */
export async function enqueueOfflineScan(scan, options = {}) {
  const now = typeof options.nowFn === 'function' ? options.nowFn() : new Date();
  const validated = await validateOfflineScanInput(scan, now);
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const db = await openQueueDB(indexedDbApi);

  try {
    const existingAll = await getAllItemsInternal(db);
    const duplicate = existingAll.find(
      (item) =>
        item.dedupeKey === validated.dedupeKey &&
        ['PENDING', 'SYNCING', 'FAILED_RETRYABLE', 'AUTH_PAUSED', 'SYNCED', 'ALREADY_RECORDED'].includes(item.status)
    );

    if (duplicate) {
      return {
        queued: false,
        duplicateInQueue: true,
        record: duplicate,
        reason: 'हा स्कॅन आधीच ऑफलाइन रांगेत किंवा नोंदवलेला आहे.',
      };
    }

    const idempotencyKey = generateIdempotencyKey();
    const record = {
      idempotencyKey,
      offlineId: idempotencyKey,
      dedupeKey: validated.dedupeKey,
      actorUserId: validated.actorUserId,
      actorRole: validated.actorRole,
      scanMethod: validated.scanMethod,
      subjectType: validated.subjectType,
      customerId: validated.customerId,
      customerCode: validated.customerCode,
      passPayload: validated.passPayload,
      passSig: validated.passSig,
      scanReference: validated.scanReference,
      mealType: validated.mealType,
      scanDateIST: validated.scanDateIST,
      scannedAt: validated.scannedAt,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      status: 'PENDING',
      retryCount: 0,
      nextRetryAt: 0,
      lastErrorCategory: null,
      lastErrorMessage: null,
    };

    try {
      await runIdbTransaction(db, 'readwrite', (store) => store.add(record));
    } catch (writeErr) {
      if (writeErr?.code === 'STORAGE_QUOTA_EXCEEDED') {
        // Attempt safe cleanup of terminal confirmed items and retry once
        const terminalKeys = existingAll
          .filter((item) => item.status === 'SYNCED' || item.status === 'ALREADY_RECORDED')
          .map((item) => item.idempotencyKey);
        if (terminalKeys.length > 0) {
          await runIdbTransaction(db, 'readwrite', (store) => {
            terminalKeys.forEach((k) => store.delete(k));
          });
          await runIdbTransaction(db, 'readwrite', (store) => store.add(record));
        } else {
          throw writeErr;
        }
      } else {
        throw writeErr;
      }
    }

    broadcastQueueUpdate({ actorUserId: validated.actorUserId, action: 'ENQUEUED' });
    return {
      queued: true,
      duplicateInQueue: false,
      record,
    };
  } finally {
    try {
      db.close();
    } catch {
      // Safe close
    }
  }
}

export async function getOfflineQueueItems(actorUserId = null, options = {}) {
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const db = await openQueueDB(indexedDbApi);
  try {
    const all = await getAllItemsInternal(db);
    const scoped = actorUserId ? all.filter((item) => item.actorUserId === actorUserId) : all;
    return scoped.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  } finally {
    try {
      db.close();
    } catch {
      // Safe close
    }
  }
}

export async function getPendingOfflineScans(actorUserId = null, options = {}) {
  const items = await getOfflineQueueItems(actorUserId, options);
  return items.filter((item) =>
    ['PENDING', 'SYNCING', 'FAILED_RETRYABLE', 'AUTH_PAUSED'].includes(item.status)
  );
}

export async function getOfflineQueueSnapshot(actorUserId = null, options = {}) {
  const items = await getOfflineQueueItems(actorUserId, options);
  const pendingItems = items.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING');
  const retryableItems = items.filter((i) => i.status === 'FAILED_RETRYABLE' || i.status === 'AUTH_PAUSED');
  const failedPermanentItems = items.filter((i) => i.status === 'FAILED_PERMANENT');

  return {
    items,
    pendingCount: pendingItems.length + retryableItems.length,
    retryableCount: retryableItems.length,
    failedCount: retryableItems.length + failedPermanentItems.length,
    permanentFailedCount: failedPermanentItems.length,
    authPausedCount: items.filter((i) => i.status === 'AUTH_PAUSED').length,
  };
}

export async function removeOfflineScans(idempotencyKeys, options = {}) {
  if (!Array.isArray(idempotencyKeys) || idempotencyKeys.length === 0) return;
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const db = await openQueueDB(indexedDbApi);
  try {
    await runIdbTransaction(db, 'readwrite', (store) => {
      idempotencyKeys.forEach((key) => store.delete(key));
    });
    broadcastQueueUpdate({ action: 'REMOVED' });
  } finally {
    try {
      db.close();
    } catch {
      // Safe close
    }
  }
}

export async function clearOfflineQueueForUser(actorUserId, { onlyFailed = false } = {}, options = {}) {
  if (!actorUserId) return 0;
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const db = await openQueueDB(indexedDbApi);
  try {
    const all = await getAllItemsInternal(db);
    const toRemove = all.filter(
      (item) =>
        item.actorUserId === actorUserId &&
        (!onlyFailed || item.status === 'FAILED_PERMANENT' || item.status === 'FAILED_RETRYABLE')
    );
    if (toRemove.length > 0) {
      await runIdbTransaction(db, 'readwrite', (store) => {
        toRemove.forEach((item) => store.delete(item.idempotencyKey));
      });
      broadcastQueueUpdate({ actorUserId, action: 'CLEARED' });
    }
    return toRemove.length;
  } finally {
    try {
      db.close();
    } catch {
      // Safe close
    }
  }
}

export async function resetRetryableScans(actorUserId, options = {}) {
  if (!actorUserId) return 0;
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const db = await openQueueDB(indexedDbApi);
  try {
    const all = await getAllItemsInternal(db);
    const targets = all.filter(
      (item) =>
        item.actorUserId === actorUserId &&
        (item.status === 'FAILED_RETRYABLE' || item.status === 'AUTH_PAUSED')
    );
    if (targets.length === 0) return 0;
    const nowIso = new Date().toISOString();
    await runIdbTransaction(db, 'readwrite', (store) => {
      targets.forEach((item) => {
        store.put({
          ...item,
          status: 'PENDING',
          nextRetryAt: 0,
          updatedAt: nowIso,
        });
      });
    });
    broadcastQueueUpdate({ actorUserId, action: 'RETRY_RESET' });
    return targets.length;
  } finally {
    try {
      db.close();
    } catch {
      // Safe close
    }
  }
}

async function acquireSyncLease(tabId, actorUserId, storageApi, nowMs) {
  if (!storageApi) return true;
  try {
    const raw = storageApi.getItem(LOCK_STORAGE_KEY);
    if (raw) {
      const existing = JSON.parse(raw);
      if (existing && existing.tabId !== tabId && Number(existing.expiresAt) > nowMs) {
        return false;
      }
    }
    const lease = {
      tabId,
      actorUserId,
      acquiredAt: nowMs,
      expiresAt: nowMs + LOCK_LEASE_MS,
    };
    storageApi.setItem(LOCK_STORAGE_KEY, JSON.stringify(lease));
    const verified = JSON.parse(storageApi.getItem(LOCK_STORAGE_KEY) || '{}');
    return verified.tabId === tabId;
  } catch {
    return true;
  }
}

export function releaseSyncLock(tabId, storageApi = getDefaultStorage()) {
  if (!storageApi) return;
  try {
    const raw = storageApi.getItem(LOCK_STORAGE_KEY);
    if (!raw) return;
    const existing = JSON.parse(raw);
    if (!tabId || existing?.tabId === tabId) {
      storageApi.removeItem(LOCK_STORAGE_KEY);
    }
  } catch {
    // Ignore storage cleanup failures
  }
}

async function withExclusiveSyncLock({ tabId, actorUserId, lockApi, storageApi, nowMs }, fn) {
  const executeWithStorageLease = async () => {
    const acquired = await acquireSyncLease(tabId, actorUserId, storageApi, nowMs);
    if (!acquired) {
      return { skippedLocked: true, syncedCount: 0, alreadyRecordedCount: 0, failedCount: 0, remaining: 0 };
    }
    try {
      return await fn();
    } finally {
      releaseSyncLock(tabId, storageApi);
    }
  };

  if (lockApi && typeof lockApi.request === 'function') {
    return lockApi.request(
      'messmate_offline_sync_lock',
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          return { skippedLocked: true, syncedCount: 0, alreadyRecordedCount: 0, failedCount: 0, remaining: 0 };
        }
        return executeWithStorageLease();
      }
    );
  }

  return executeWithStorageLease();
}

function toSyncPayloadItem(record) {
  return {
    idempotencyKey: record.idempotencyKey,
    offlineId: record.idempotencyKey,
    scanMethod: record.scanMethod,
    subjectType: record.subjectType,
    customerId: record.customerId,
    passPayload: record.passPayload,
    passSig: record.passSig,
    scanReference: record.scanReference,
    mealType: record.mealType,
    scannedAt: record.scannedAt,
  };
}

/**
 * Synchronize authenticated user's queued scans in controlled batches with multi-tab locking
 * and bounded exponential backoff. Never clears records unless server confirms a terminal result.
 */
export async function syncOfflineQueue(apiClient, options = {}) {
  const actorUserId = options.actorUserId || '';
  const hasToken = options.hasAuthToken !== undefined ? Boolean(options.hasAuthToken) : Boolean(getDefaultStorage()?.getItem('messmate_token'));

  if (!actorUserId || !hasToken) {
    return {
      skippedAuth: true,
      syncedCount: 0,
      alreadyRecordedCount: 0,
      failedCount: 0,
      remaining: 0,
    };
  }

  const now = typeof options.nowFn === 'function' ? options.nowFn() : new Date();
  const nowMs = now.getTime();
  const indexedDbApi = options.indexedDbApi ?? getDefaultIndexedDb();
  const storageApi = options.storageApi ?? getDefaultStorage();
  const lockApi =
    options.lockApi !== undefined
      ? options.lockApi
      : typeof globalThis !== 'undefined' && globalThis.navigator?.locks
      ? globalThis.navigator.locks
      : null;
  const tabId = options.tabId || `tab_${Math.random().toString(36).slice(2, 10)}`;
  const forceRetry = Boolean(options.forceRetry);
  const batchSize = Math.min(25, Math.max(1, Number(options.batchSize) || SYNC_BATCH_SIZE));

  return withExclusiveSyncLock({ tabId, actorUserId, lockApi, storageApi, nowMs }, async () => {
    const db = await openQueueDB(indexedDbApi);
    let totalSynced = 0;
    let totalAlreadyRecorded = 0;
    let totalFailed = 0;
    let authExpired = false;
    const syncedDetails = [];
    const errorDetails = [];

    try {
      const allItems = await getAllItemsInternal(db);
      const userEligible = allItems.filter((item) => {
        if (item.actorUserId !== actorUserId) return false;
        if (!['PENDING', 'FAILED_RETRYABLE', 'AUTH_PAUSED'].includes(item.status)) return false;
        if (!forceRetry && item.status === 'FAILED_RETRYABLE' && Number(item.nextRetryAt) > nowMs) {
          return false;
        }
        return true;
      });

      if (userEligible.length === 0) {
        const snapshot = await getOfflineQueueSnapshot(actorUserId, { indexedDbApi });
        return {
          success: true,
          syncedCount: 0,
          alreadyRecordedCount: 0,
          skippedCount: 0,
          failedCount: snapshot.failedCount,
          remaining: snapshot.pendingCount,
          results: [],
        };
      }

      for (let i = 0; i < userEligible.length; i += batchSize) {
        const batch = userEligible.slice(i, i + batchSize);
        const batchKeys = new Set(batch.map((b) => b.idempotencyKey));

        // Transition batch items to SYNCING
        const syncingIso = new Date().toISOString();
        await runIdbTransaction(db, 'readwrite', (store) => {
          batch.forEach((item) => {
            store.put({ ...item, status: 'SYNCING', updatedAt: syncingIso });
          });
        });

        try {
          const res = await apiClient.post('/attendance/bulk-sync', {
            scans: batch.map(toSyncPayloadItem),
          });
          const serverResults = Array.isArray(res?.data?.results) ? res.data.results : [];
          const resultByKey = new Map(
            serverResults.map((r) => [r.idempotencyKey || r.offlineId, r])
          );

          const toDelete = [];
          const toUpdate = [];
          const updateIso = new Date().toISOString();

          for (const item of batch) {
            const outcomeItem = resultByKey.get(item.idempotencyKey);
            if (!outcomeItem) {
              // Unexpected omission by server -> treat as retryable without deleting
              const nextRetries = item.retryCount + 1;
              const exhausted = nextRetries >= MAX_SYNC_RETRIES;
              totalFailed++;
              toUpdate.push({
                ...item,
                status: exhausted ? 'FAILED_PERMANENT' : 'FAILED_RETRYABLE',
                retryCount: nextRetries,
                nextRetryAt: exhausted ? 0 : nowMs + calculateRetryDelayMs(nextRetries),
                lastErrorCategory: exhausted ? 'MAX_RETRIES_EXCEEDED' : 'SERVER_TEMPORARY',
                lastErrorMessage: 'Sync confirmation missing from server response.',
                updatedAt: updateIso,
              });
              continue;
            }

            if (outcomeItem.outcome === 'SYNCED' || outcomeItem.status === 'SYNCED') {
              totalSynced++;
              toDelete.push(item.idempotencyKey);
              syncedDetails.push(outcomeItem);
            } else if (
              outcomeItem.outcome === 'ALREADY_RECORDED' ||
              outcomeItem.status === 'ALREADY_RECORDED' ||
              outcomeItem.status === 'SKIPPED'
            ) {
              totalAlreadyRecorded++;
              toDelete.push(item.idempotencyKey);
            } else if (outcomeItem.outcome === 'TEMPORARY_ERROR' || outcomeItem.retryable) {
              const nextRetries = item.retryCount + 1;
              const exhausted = nextRetries >= MAX_SYNC_RETRIES;
              totalFailed++;
              toUpdate.push({
                ...item,
                status: exhausted ? 'FAILED_PERMANENT' : 'FAILED_RETRYABLE',
                retryCount: nextRetries,
                nextRetryAt: exhausted ? 0 : nowMs + calculateRetryDelayMs(nextRetries),
                lastErrorCategory: exhausted ? 'MAX_RETRIES_EXCEEDED' : outcomeItem.code || 'SERVER_TEMPORARY',
                lastErrorMessage: outcomeItem.reason || 'Temporary synchronization error.',
                updatedAt: updateIso,
              });
              errorDetails.push(outcomeItem);
            } else {
              // Permanent validation / eligibility / QR / permission failure — never retry endlessly, never drop silently
              totalFailed++;
              toUpdate.push({
                ...item,
                status: 'FAILED_PERMANENT',
                nextRetryAt: 0,
                lastErrorCategory: outcomeItem.code || outcomeItem.outcome || 'SYNC_REJECTED',
                lastErrorMessage: outcomeItem.reason || 'Server rejected attendance scan.',
                updatedAt: updateIso,
              });
              errorDetails.push(outcomeItem);
            }
          }

          await runIdbTransaction(db, 'readwrite', (store) => {
            toDelete.forEach((key) => store.delete(key));
            toUpdate.forEach((rec) => store.put(rec));
          });
        } catch (err) {
          const errStatus = err?.response?.status || err?.status;
          const errCategory = normalizeOfflineErrorCategory(err);
          const updateIso = new Date().toISOString();

          if (errStatus === 401) {
            authExpired = true;
            await runIdbTransaction(db, 'readwrite', (store) => {
              batch.forEach((item) => {
                if (batchKeys.has(item.idempotencyKey)) {
                  store.put({
                    ...item,
                    status: 'AUTH_PAUSED',
                    lastErrorCategory: 'UNAUTHORIZED',
                    lastErrorMessage: 'Session expired. Please sign in again to sync.',
                    updatedAt: updateIso,
                  });
                }
              });
            });
            break;
          }

          const retryable = isRetryableSyncError(err);
          totalFailed += batch.length;
          await runIdbTransaction(db, 'readwrite', (store) => {
            batch.forEach((item) => {
              const nextRetries = retryable ? item.retryCount + 1 : item.retryCount;
              const exhausted = retryable && nextRetries >= MAX_SYNC_RETRIES;
              store.put({
                ...item,
                status: !retryable || exhausted ? 'FAILED_PERMANENT' : 'FAILED_RETRYABLE',
                retryCount: nextRetries,
                nextRetryAt: !retryable || exhausted ? 0 : nowMs + calculateRetryDelayMs(nextRetries),
                lastErrorCategory: exhausted ? 'MAX_RETRIES_EXCEEDED' : errCategory,
                lastErrorMessage: err?.response?.data?.message || err?.message || 'Offline sync request failed.',
                updatedAt: updateIso,
              });
            });
          });

          if (!retryable) {
            break;
          }
        }
      }

      const finalSnapshot = await getOfflineQueueSnapshot(actorUserId, { indexedDbApi });
      broadcastQueueUpdate({ actorUserId, action: 'SYNC_COMPLETED' });

      return {
        success: !authExpired && totalFailed === 0,
        authExpired,
        syncedCount: totalSynced,
        alreadyRecordedCount: totalAlreadyRecorded,
        skippedCount: totalAlreadyRecorded,
        failedCount: finalSnapshot.failedCount,
        remaining: finalSnapshot.pendingCount,
        syncedDetails,
        errorDetails,
      };
    } finally {
      try {
        db.close();
      } catch {
        // Safe close
      }
    }
  });
}
