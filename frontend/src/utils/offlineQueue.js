// IndexedDB-based Offline Attendance Queue for MessMate PWA

const DB_NAME = 'messmate_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'attendance_queue';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not supported on this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'offlineId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Enqueue an attendance scan in IndexedDB when device is offline
 */
export async function enqueueOfflineScan(scan) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const offlineId = `offline_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const record = {
      offlineId,
      qrToken: scan.qrToken,
      mealType: scan.mealType,
      date: scan.date,
      timestamp: Date.now(),
      displayTime: new Date().toLocaleTimeString('mr-IN'),
      customerName: scan.customerName || 'ऑफलाइन ग्राहक',
    };
    const req = store.add(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Retrieve all pending offline attendance records
 */
export async function getPendingOfflineScans() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Remove successfully synced records from IndexedDB
 */
export async function removeOfflineScans(offlineIds) {
  if (!Array.isArray(offlineIds) || offlineIds.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    offlineIds.forEach((id) => store.delete(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Synchronize all pending offline scans to backend /api/attendance/bulk-sync
 */
export async function syncOfflineQueue(apiClient) {
  const pending = await getPendingOfflineScans();
  if (pending.length === 0) return { synced: 0, pending: 0 };

  try {
    const res = await apiClient.post('/attendance/bulk-sync', {
      scans: pending.map((item) => ({
        offlineId: item.offlineId,
        qrToken: item.qrToken,
        mealType: item.mealType,
        date: item.date,
      })),
    });

    const syncedIds = pending.map((p) => p.offlineId);
    await removeOfflineScans(syncedIds);

    return {
      success: true,
      syncedCount: res.data?.syncedCount || pending.length,
      skippedCount: res.data?.skippedCount || 0,
      remaining: 0,
    };
  } catch (err) {
    console.error('Offline queue sync failed:', err);
    throw err;
  }
}
