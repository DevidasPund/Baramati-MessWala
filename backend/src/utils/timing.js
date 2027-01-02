import crypto from 'crypto';

const processBootEpochMs = Date.now();
const processBootHr = performance.now();

const state = {
  processBootIso: new Date(processBootEpochMs).toISOString(),
  serverListeningMs: null,
  serverListeningIso: null,
  firstHealthAtMs: null,
  firstPrismaConnectMs: null,
  firstDbQueryMs: null,
};

const shouldLog = () => process.env.NODE_ENV !== 'test';

export const getSinceBootMs = () => Math.round(performance.now() - processBootHr);

export const logTimingEvent = (event, fields = {}) => {
  if (!shouldLog()) return;
  const parts = [`[Timing] event=${event}`, `sinceBootMs=${getSinceBootMs()}`];
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) {
      parts.push(`${key}=${value}`);
    }
  }
  console.info(parts.join(' '));
};

export const markServerListening = () => {
  if (state.serverListeningMs !== null) return state.serverListeningMs;
  state.serverListeningMs = getSinceBootMs();
  state.serverListeningIso = new Date().toISOString();
  logTimingEvent('server_listening', {
    bootElapsedMs: state.serverListeningMs,
    at: state.serverListeningIso,
  });
  return state.serverListeningMs;
};

export const markFirstHealthRequest = (reqId, durationMs) => {
  if (state.firstHealthAtMs !== null) return;
  state.firstHealthAtMs = getSinceBootMs();
  logTimingEvent('first_health_complete', { reqId, durationMs });
};

export const recordFirstPrismaConnect = async (connectFn) => {
  if (state.firstPrismaConnectMs !== null) {
    return connectFn();
  }
  const startHr = performance.now();
  logTimingEvent('first_prisma_connect_start', { at: new Date().toISOString() });
  try {
    const result = await connectFn();
    const durationMs = Math.round(performance.now() - startHr);
    state.firstPrismaConnectMs = durationMs;
    logTimingEvent('first_prisma_connect_complete', { durationMs });
    return result;
  } catch (err) {
    const durationMs = Math.round(performance.now() - startHr);
    logTimingEvent('first_prisma_connect_error', {
      durationMs,
      code: err?.code || err?.name || 'CONNECT_ERROR',
    });
    throw err;
  }
};

export const trackFirstDbQuery = async (label, fn) => {
  if (state.firstDbQueryMs !== null) {
    return fn();
  }
  const startHr = performance.now();
  logTimingEvent('first_db_query_start', { label, at: new Date().toISOString() });
  try {
    const result = await fn();
    const durationMs = Math.round(performance.now() - startHr);
    state.firstDbQueryMs = durationMs;
    logTimingEvent('first_db_query_complete', { label, durationMs });
    return result;
  } catch (err) {
    const durationMs = Math.round(performance.now() - startHr);
    logTimingEvent('first_db_query_error', {
      label,
      durationMs,
      code: err?.code || err?.name || 'QUERY_ERROR',
    });
    throw err;
  }
};

export const requestTimingMiddleware = (req, res, next) => {
  const incomingId = typeof req.headers['x-request-id'] === 'string'
    ? req.headers['x-request-id'].trim().slice(0, 32)
    : '';
  const reqId = incomingId || crypto.randomUUID().slice(0, 8);
  req.requestId = reqId;
  req._timingStartHr = performance.now();
  res.setHeader('X-Request-Id', reqId);

  const trackedPaths = new Set([
    '/health',
    '/health/db',
    '/api/health',
    '/api/auth/login',
    '/api/admin/dashboard-stats',
    '/api/customer/dashboard',
    '/api/staff/dashboard',
  ]);

  if (trackedPaths.has(req.path)) {
    logTimingEvent('request_start', {
      reqId,
      method: req.method,
      path: req.path,
    });
    res.on('finish', () => {
      const durationMs = Math.round(performance.now() - req._timingStartHr);
      logTimingEvent('request_complete', {
        reqId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs,
      });
    });
  }

  return next();
};

export const getTimingSnapshot = () => ({ ...state });
