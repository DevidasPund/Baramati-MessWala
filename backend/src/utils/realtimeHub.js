import crypto from 'crypto';

// Single shared in-memory SSE hub for committed attendance updates
// Broadcasts strictly AFTER PostgreSQL writes succeed.
const clients = new Map();
let sequenceCounter = 0;

const STAFF_AND_ADMIN_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'STAFF']);

const writeSseEvent = (res, eventName, data, id = null) => {
  try {
    if (id !== null && id !== undefined) {
      res.write(`id: ${id}\n`);
    }
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    if (typeof res.flush === 'function') {
      res.flush();
    }
  } catch {
    // Ignore broken pipe; close listener cleans up client
  }
};

export const subscribeAttendanceStream = (req, res) => {
  const clientId = crypto.randomUUID();
  const role = req.user?.role || 'CUSTOMER';
  const customerId = req.user?.customer?.id || null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client = {
    id: clientId,
    res,
    userId: req.user?.id,
    role,
    customerId,
  };
  clients.set(clientId, client);

  writeSseEvent(res, 'connected', {
    ok: true,
    seq: sequenceCounter,
    role,
    serverTime: new Date().toISOString(),
  });

  const keepAliveInterval = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}\n\n`);
      if (typeof res.flush === 'function') {
        res.flush();
      }
    } catch {
      cleanup();
    }
  }, 25000);

  const cleanup = () => {
    clearInterval(keepAliveInterval);
    clients.delete(clientId);
  };

  req.on('close', cleanup);
  req.on('end', cleanup);
};

/**
 * Broadcast an attendance or payment state change ONLY after PostgreSQL commit succeeds.
 * Customer clients only receive events belonging to their own customerId.
 */
export const publishRealtimeEvent = (eventType, payload = {}) => {
  sequenceCounter += 1;
  const envelope = {
    seq: sequenceCounter,
    event: eventType,
    emittedAt: new Date().toISOString(),
    ...payload,
  };

  for (const client of clients.values()) {
    if (STAFF_AND_ADMIN_ROLES.has(client.role)) {
      writeSseEvent(client.res, eventType, envelope, sequenceCounter);
      continue;
    }

    if (client.role === 'CUSTOMER' && client.customerId && payload.customerId === client.customerId) {
      writeSseEvent(client.res, eventType, envelope, sequenceCounter);
    }
  }

  return envelope;
};

export const publishAttendanceEvent = (eventType, payload = {}) =>
  publishRealtimeEvent(eventType, payload);

export const publishPaymentEvent = (eventType = 'PAYMENT_RECORDED', payload = {}) =>
  publishRealtimeEvent(eventType, payload);

export const getAttendanceStreamStats = () => ({
  connectedClients: clients.size,
  lastSeq: sequenceCounter,
});
