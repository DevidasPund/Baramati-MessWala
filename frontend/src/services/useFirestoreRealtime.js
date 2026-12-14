import { useState, useEffect, useRef } from 'react';
import {
  db,
  isFirebaseClientConfigured,
  onSnapshot,
  doc,
  collection,
  query,
  limit,
} from '../config/firebase';

export const DEFAULT_REALTIME_LIMIT = 50;
export const MAX_REALTIME_LIMIT = 100;

const buildSafeConstraintKey = (constraints) => {
  if (!Array.isArray(constraints) || constraints.length === 0) return 'none';
  return constraints
    .map((c, idx) => {
      if (!c || typeof c !== 'object') return String(c);
      try {
        return `${c.type || 'c'}:${JSON.stringify(c._queryConstraints || c._limit || c._field || idx)}`;
      } catch {
        return `${c.type || 'c'}:${idx}`;
      }
    })
    .join('|');
};

/**
 * Custom hook to safely attach a bounded real-time Firestore collection listener
 * with automatic unmount cleanup, safe dependency tracking, and REST fallback.
 *
 * Always enforces a `limit(...)` cap so unbounded collection reads never occur.
 *
 * @param {string} collectionName - Firestore collection to observe
 * @param {Array} queryConstraints - Firestore QueryConstraint array (e.g. [where(...), limit(25)])
 * @param {any} initialData - Fallback data when Firestore is not configured
 * @param {Object} options - Optional { enabled = true, key, limitCount = DEFAULT_REALTIME_LIMIT }
 */
export const useFirestoreRealtime = (
  collectionName,
  queryConstraints = [],
  initialData = null,
  options = {}
) => {
  const { enabled = true, key = null, limitCount = DEFAULT_REALTIME_LIMIT } = options;
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(isFirebaseClientConfigured && enabled));
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const unsubscribeRef = useRef(null);
  const constraintsRef = useRef(queryConstraints);
  constraintsRef.current = queryConstraints;

  const constraintKey = key !== null ? String(key) : buildSafeConstraintKey(queryConstraints);

  useEffect(() => {
    let active = true;

    if (!enabled || !isFirebaseClientConfigured || !db || !collectionName) {
      setLoading(false);
      return undefined;
    }

    try {
      setLoading(true);
      const colRef = collection(db, collectionName);
      const currentConstraints = Array.isArray(constraintsRef.current)
        ? [...constraintsRef.current]
        : [];
      const hasLimit = currentConstraints.some((c) => c && c.type === 'limit');
      if (!hasLimit) {
        const cappedLimit = Math.min(Math.max(Number(limitCount) || DEFAULT_REALTIME_LIMIT, 1), MAX_REALTIME_LIMIT);
        currentConstraints.push(limit(cappedLimit));
      }

      const q = query(colRef, ...currentConstraints);

      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          if (!active) return;
          const documents = snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          }));
          setData(documents);
          setLoading(false);
          setError(null);
          setLastSyncedAt(Date.now());
        },
        (err) => {
          if (!active) return;
          console.warn(`[Firestore Realtime] Listener error on ${collectionName}:`, err.message);
          setError(err);
          setLoading(false);
        }
      );

      unsubscribeRef.current = unsubscribe;
    } catch (err) {
      if (active) {
        console.warn(`[Firestore Realtime] Setup error on ${collectionName}:`, err.message);
        setError(err);
        setLoading(false);
      }
    }

    return () => {
      active = false;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, [collectionName, enabled, constraintKey, limitCount]);

  return {
    data,
    loading,
    error,
    lastSyncedAt,
    isRealtime: Boolean(isFirebaseClientConfigured && enabled),
  };
};

/**
 * O(1) single-document real-time listener (e.g. `dashboardSummaries/admin` or
 * `dashboardSummaries/customer_{id}`) to keep dashboard reads minimal.
 */
export const useFirestoreDocument = (collectionName, docId, options = {}) => {
  const { enabled = true, initialData = null } = options;
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(isFirebaseClientConfigured && enabled && docId));
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  useEffect(() => {
    let active = true;

    if (!enabled || !isFirebaseClientConfigured || !db || !collectionName || !docId) {
      setLoading(false);
      return undefined;
    }

    let unsubscribe = null;
    try {
      setLoading(true);
      const docRef = doc(db, collectionName, String(docId));
      unsubscribe = onSnapshot(
        docRef,
        (snapshot) => {
          if (!active) return;
          setData(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null);
          setLoading(false);
          setError(null);
          setLastSyncedAt(Date.now());
        },
        (err) => {
          if (!active) return;
          console.warn(`[Firestore Realtime] Document error on ${collectionName}/${docId}:`, err.message);
          setError(err);
          setLoading(false);
        }
      );
    } catch (err) {
      if (active) {
        setError(err);
        setLoading(false);
      }
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [collectionName, docId, enabled]);

  return {
    data,
    loading,
    error,
    lastSyncedAt,
    isRealtime: Boolean(isFirebaseClientConfigured && enabled && docId),
  };
};

export default useFirestoreRealtime;
