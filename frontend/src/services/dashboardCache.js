/**
 * Role- and user-scoped stale-while-revalidate (SWR) cache for dashboards.
 * - Scopes entries strictly by (role, userId, active token fingerprint).
 * - Uses in-memory Map + sessionStorage (cleared on tab close, logout, account switch, and 401 expiry).
 * - Never stores passwords, tokens, or auth secrets.
 */

const CACHE_PREFIX = 'messmate_dash_v1:';
export const DASHBOARD_STALE_TIME_MS = 30_000;
export const DASHBOARD_MAX_AGE_MS = 10 * 60_000;

const memoryStore = new Map();

const getSafeSessionStorage = () => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

const getActiveTokenScope = (tokenOverride = null) => {
  if (typeof tokenOverride === 'string' && tokenOverride) {
    return tokenOverride.slice(-12);
  }
  try {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('messmate_token') : null;
    return token ? token.slice(-12) : 'anon';
  } catch {
    return 'anon';
  }
};

export const buildDashboardCacheKey = ({ user, key, token = null }) => {
  const role = user?.role || 'UNKNOWN';
  const userId = user?.id || user?.customer?.id || user?.staff?.id || 'anon';
  const scope = getActiveTokenScope(token);
  return `${CACHE_PREFIX}${role}:${userId}:${scope}:${key}`;
};

export const readDashboardCache = ({
  user,
  key,
  token = null,
  now = Date.now(),
  staleTimeMs = DASHBOARD_STALE_TIME_MS,
  maxAgeMs = DASHBOARD_MAX_AGE_MS,
} = {}) => {
  if (!user?.id || !user?.role || !key) return null;
  const fullKey = buildDashboardCacheKey({ user, key, token });

  let entry = memoryStore.get(fullKey) || null;
  if (!entry) {
    const storage = getSafeSessionStorage();
    if (storage) {
      try {
        const raw = storage.getItem(fullKey);
        if (raw) {
          entry = JSON.parse(raw);
          memoryStore.set(fullKey, entry);
        }
      } catch {
        entry = null;
      }
    }
  }

  if (!entry || typeof entry !== 'object' || !entry.savedAt || entry.data === undefined) {
    return null;
  }

  // Enforce strict user/role match
  if (entry.userId !== user.id || entry.role !== user.role) {
    return null;
  }

  const ageMs = now - entry.savedAt;
  if (ageMs < 0 || ageMs > maxAgeMs) {
    memoryStore.delete(fullKey);
    const storage = getSafeSessionStorage();
    try {
      storage?.removeItem(fullKey);
    } catch {
      // Ignore storage cleanup error
    }
    return null;
  }

  return {
    data: entry.data,
    savedAt: entry.savedAt,
    isStale: ageMs > staleTimeMs,
  };
};

export const writeDashboardCache = ({
  user,
  key,
  data,
  token = null,
  now = Date.now(),
} = {}) => {
  if (!user?.id || !user?.role || !key || data === undefined || data === null) {
    return false;
  }
  const fullKey = buildDashboardCacheKey({ user, key, token });
  const entry = {
    userId: user.id,
    role: user.role,
    savedAt: now,
    data,
  };
  memoryStore.set(fullKey, entry);

  const storage = getSafeSessionStorage();
  if (storage) {
    try {
      storage.setItem(fullKey, JSON.stringify(entry));
    } catch {
      // Ignore quota exceeded; in-memory cache still works
    }
  }
  return true;
};

export const clearDashboardCache = () => {
  memoryStore.clear();
  const storage = getSafeSessionStorage();
  if (storage) {
    try {
      const keysToDelete = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) {
          keysToDelete.push(k);
        }
      }
      keysToDelete.forEach((k) => storage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }
};
