import { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  enqueueOfflineScan,
  getOfflineQueueSnapshot,
  syncOfflineQueue,
  resetRetryableScans,
  clearOfflineQueueForUser,
  OfflineStorageError,
} from '../utils/offlineQueue';

const EMPTY_SNAPSHOT = {
  items: [],
  pendingCount: 0,
  retryableCount: 0,
  failedCount: 0,
  permanentFailedCount: 0,
  authPausedCount: 0,
};

export function shouldAttemptOfflineQueue(err, isOnline) {
  if (!isOnline) return true;
  if (!err?.response) {
    return (
      !navigator.onLine ||
      err?.code === 'ECONNABORTED' ||
      Boolean(err?.message?.includes('Network Error')) ||
      Boolean(err?.message?.includes('timeout'))
    );
  }
  const status = err.response.status;
  return status === 502 || status === 503 || status === 504;
}

export function useOfflineAttendanceQueue({ onSyncCompleted } = {}) {
  const { user, token } = useAuth();
  const actorUserId = user?.id || null;
  const actorRole = user?.role || null;
  const hasAuthToken = Boolean(token);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [syncing, setSyncing] = useState(false);
  const [storageError, setStorageError] = useState(null);
  const [syncStats, setSyncStats] = useState({
    syncedCount: 0,
    alreadyRecordedCount: 0,
    failedCount: 0,
    authExpired: false,
    lastSyncedAt: null,
  });

  const onSyncCompletedRef = useRef(onSyncCompleted);
  onSyncCompletedRef.current = onSyncCompleted;

  const refreshQueue = useCallback(async () => {
    if (!actorUserId) {
      setSnapshot(EMPTY_SNAPSHOT);
      return EMPTY_SNAPSHOT;
    }
    try {
      const next = await getOfflineQueueSnapshot(actorUserId);
      setSnapshot(next);
      setStorageError(null);
      return next;
    } catch (err) {
      if (err instanceof OfflineStorageError || err?.name === 'OfflineStorageError') {
        setStorageError(err.message);
      }
      setSnapshot(EMPTY_SNAPSHOT);
      return EMPTY_SNAPSHOT;
    }
  }, [actorUserId]);

  const runSync = useCallback(
    async ({ forceRetry = false, silent = false } = {}) => {
      if (!actorUserId || !hasAuthToken) {
        return { skippedAuth: true, syncedCount: 0, alreadyRecordedCount: 0, failedCount: 0 };
      }

      setSyncing(true);
      try {
        const res = await syncOfflineQueue(api, {
          actorUserId,
          hasAuthToken,
          forceRetry,
        });

        await refreshQueue();

        if (res?.skippedLocked || res?.skippedAuth) {
          return res;
        }

        setSyncStats((prev) => ({
          syncedCount: prev.syncedCount + (res.syncedCount || 0),
          alreadyRecordedCount: prev.alreadyRecordedCount + (res.alreadyRecordedCount || 0),
          failedCount: res.failedCount || 0,
          authExpired: Boolean(res.authExpired),
          lastSyncedAt: new Date().toISOString(),
        }));

        if (!silent) {
          if (res.authExpired) {
            toast.error('सत्र कालबाह्य झाले आहे. ऑफलाइन नोंदी सिंक करण्यासाठी पुन्हा लॉगिन करा.');
          } else if (res.syncedCount > 0 || res.alreadyRecordedCount > 0) {
            toast.success(
              `सिंक पूर्ण: ${res.syncedCount} नवीन नोंदवली` +
                (res.alreadyRecordedCount > 0 ? `, ${res.alreadyRecordedCount} आधीच नोंदवलेली` : '') +
                (res.failedCount > 0 ? `, ${res.failedCount} अयशस्वी` : '')
            );
          } else if (res.failedCount > 0) {
            toast.error(`${res.failedCount} ऑफलाइन नोंदी सिंक होऊ शकल्या नाहीत.`);
          }
        }

        if (typeof onSyncCompletedRef.current === 'function') {
          onSyncCompletedRef.current(res);
        }
        return res;
      } catch (err) {
        if (!silent) {
          toast.error('ऑफलाइन हजेरी सिंक करताना तांत्रिक अडचण आली.');
        }
        await refreshQueue();
        return { success: false, syncedCount: 0, alreadyRecordedCount: 0, failedCount: snapshot.failedCount };
      } finally {
        setSyncing(false);
      }
    },
    [actorUserId, hasAuthToken, refreshQueue, snapshot.failedCount]
  );

  // Reset per-session stats and load user-scoped queue on user login/logout/switch
  useEffect(() => {
    setSyncStats({
      syncedCount: 0,
      alreadyRecordedCount: 0,
      failedCount: 0,
      authExpired: false,
      lastSyncedAt: null,
    });
    setStorageError(null);
    refreshQueue().then((snap) => {
      if (actorUserId && hasAuthToken && isOnline && snap.pendingCount > 0) {
        runSync({ silent: true });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorUserId, hasAuthToken]);

  // Network online/offline listeners + BroadcastChannel cross-tab updates
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (actorUserId && hasAuthToken) {
        refreshQueue().then((snap) => {
          if (snap.pendingCount > 0) {
            toast('इंटरनेट पुन्हा सुरू झाले. ऑफलाइन रांग सिंक करत आहे...', { icon: '🔄' });
            runSync({ silent: false });
          }
        });
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast('इंटरनेट बंद आहे. पात्र QR स्कॅन ऑफलाइन रांगेत साठवले जातील.', { icon: '📴', id: 'messmate-offline-mode' });
    };

    const handleQueueEvent = () => {
      refreshQueue();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('messmate:offline-queue-updated', handleQueueEvent);

    let channel = null;
    if (typeof BroadcastChannel === 'function') {
      try {
        channel = new BroadcastChannel('messmate_offline_queue_channel');
        channel.onmessage = () => refreshQueue();
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('messmate:offline-queue-updated', handleQueueEvent);
      if (channel) {
        try {
          channel.close();
        } catch {
          // Safe close
        }
      }
    };
  }, [actorUserId, hasAuthToken, refreshQueue, runSync]);

  const queueScan = useCallback(
    async (scanPayload) => {
      try {
        const res = await enqueueOfflineScan({
          ...scanPayload,
          actorUserId,
          actorRole,
          scannedAt: scanPayload.scannedAt || new Date().toISOString(),
        });
        await refreshQueue();
        setStorageError(null);
        return res;
      } catch (err) {
        if (err instanceof OfflineStorageError || err?.name === 'OfflineStorageError') {
          setStorageError(err.message);
        }
        throw err;
      }
    },
    [actorUserId, actorRole, refreshQueue]
  );

  const retryFailed = useCallback(async () => {
    if (!actorUserId) return;
    await resetRetryableScans(actorUserId);
    return runSync({ forceRetry: true, silent: false });
  }, [actorUserId, runSync]);

  const dismissFailed = useCallback(async () => {
    if (!actorUserId) return;
    await clearOfflineQueueForUser(actorUserId, { onlyFailed: true });
    await refreshQueue();
    setSyncStats((prev) => ({ ...prev, failedCount: 0 }));
  }, [actorUserId, refreshQueue]);

  return {
    isOnline,
    syncing,
    snapshot,
    syncStats,
    storageError,
    queueScan,
    refreshQueue,
    syncNow: runSync,
    retryFailed,
    dismissFailed,
  };
}
