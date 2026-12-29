/**
 * Lightweight in-memory GET deduplication and TTL cache for safe, relatively static endpoints.
 * - Never caches POST, PUT, PATCH, or DELETE responses as GET data.
 * - Scopes keys by auth token fingerprint so user-specific data never leaks across accounts.
 * - Clears all entries on logout, login, or session expiration.
 */

const STATIC_TTL_RULES = [
  { prefix: '/subscriptions/plans', ttlMs: 60_000 },
  { prefix: '/menu', ttlMs: 60_000 },
  { prefix: '/settings/public', ttlMs: 60_000 },
  { prefix: '/customers/qr-pass', ttlMs: 25_000 },
  { prefix: '/admin/ration-planner', ttlMs: 20_000 },
  { prefix: '/admin/dashboard-stats', ttlMs: 15_000 },
  { prefix: '/customer/dashboard', ttlMs: 15_000 },
  { prefix: '/reports', ttlMs: 20_000 },
  { prefix: '/invoices', ttlMs: 15_000 },
  { prefix: '/payments', ttlMs: 10_000, exact: true },
  { prefix: '/subscriptions', ttlMs: 15_000 },
  { prefix: '/notifications', ttlMs: 15_000 },
  { prefix: '/customers', ttlMs: 15_000 },
];

const MUTATION_INVALIDATION_RULES = [
  { match: '/menu', prefixes: ['/menu', '/admin/ration-planner'] },
  { match: '/subscriptions/plans', prefixes: ['/subscriptions/plans'] },
  { match: '/settings', prefixes: ['/settings/public', '/settings'] },
  { match: '/payments', prefixes: ['/payments', '/invoices', '/admin/dashboard-stats', '/reports'] },
  { match: '/invoices', prefixes: ['/invoices', '/payments', '/admin/dashboard-stats', '/reports'] },
  { match: '/subscriptions', prefixes: ['/subscriptions', '/admin/dashboard-stats', '/customers', '/customers/qr-pass', '/admin/ration-planner'] },
  { match: '/customers', prefixes: ['/customers', '/admin/dashboard-stats', '/payments', '/customers/qr-pass', '/admin/ration-planner'] },
  { match: '/attendance', prefixes: ['/attendance', '/admin/dashboard-stats', '/reports', '/admin/ration-planner'] },
  { match: '/extra-meals', prefixes: ['/extra-meals', '/admin/dashboard-stats', '/reports', '/admin/ration-planner'] },
  { match: '/notifications', prefixes: ['/notifications'] },
];

const ttlCache = new Map();
const inFlightGets = new Map();

function stableSerializeParams(params) {
  if (!params || typeof params !== 'object') return '';
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([k, v]) => `${k}=${String(v)}`).join('&');
}

function getTokenScope(token) {
  if (!token || typeof token !== 'string') return 'anon';
  return token.slice(-12);
}

export function normalizeCacheUrl(url = '') {
  const clean = String(url || '').trim();
  if (!clean) return '/';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export function resolveStaticCacheTtl(url, config = {}) {
  if (config.cache === false || config.forceRefresh === true) return 0;
  if (typeof config.cacheTtlMs === 'number' && config.cacheTtlMs > 0) {
    return config.cacheTtlMs;
  }
  const normalized = normalizeCacheUrl(url);
  for (const rule of STATIC_TTL_RULES) {
    if (rule.exact) {
      if (normalized === rule.prefix || normalized.startsWith(`${rule.prefix}?`)) {
        return rule.ttlMs;
      }
      continue;
    }
    if (normalized === rule.prefix || normalized.startsWith(`${rule.prefix}/`) || normalized.startsWith(`${rule.prefix}?`)) {
      return rule.ttlMs;
    }
  }
  return 0;
}

export function buildGetCacheKey(url, params, token) {
  const normalized = normalizeCacheUrl(url);
  const query = stableSerializeParams(params);
  const scope = getTokenScope(token);
  return `${scope}::GET::${normalized}${query ? `?${query}` : ''}`;
}

export function clearApiCache() {
  ttlCache.clear();
  inFlightGets.clear();
}

export function invalidateCacheByPrefixes(prefixes = []) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) return;
  for (const key of Array.from(ttlCache.keys())) {
    const urlPart = key.split('::GET::')[1] || '';
    if (prefixes.some((p) => urlPart.startsWith(p))) {
      ttlCache.delete(key);
    }
  }
}

export function invalidateCacheForMutation(url = '') {
  const normalized = normalizeCacheUrl(url);
  const prefixesToClear = new Set();
  for (const rule of MUTATION_INVALIDATION_RULES) {
    if (normalized.startsWith(rule.match)) {
      rule.prefixes.forEach((p) => prefixesToClear.add(p));
    }
  }
  if (prefixesToClear.size > 0) {
    invalidateCacheByPrefixes(Array.from(prefixesToClear));
  }
}

export function executeDedupedGet({ url, config = {}, token, fetcher }) {
  const ttlMs = resolveStaticCacheTtl(url, config);
  const key = buildGetCacheKey(url, config.params, token);

  if (ttlMs > 0 && !config.forceRefresh) {
    const cached = ttlCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.value);
    }
    if (cached) {
      ttlCache.delete(key);
    }
  }

  if (!config.skipDedup && !config.signal && inFlightGets.has(key)) {
    return inFlightGets.get(key);
  }

  const promise = Promise.resolve()
    .then(() => fetcher())
    .then((result) => {
      if (ttlMs > 0) {
        ttlCache.set(key, { value: result, expiresAt: Date.now() + ttlMs });
      }
      return result;
    })
    .finally(() => {
      inFlightGets.delete(key);
    });

  if (!config.skipDedup && !config.signal) {
    inFlightGets.set(key, promise);
  }

  return promise;
}
