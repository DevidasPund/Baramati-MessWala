import prisma from '../config/db.js';

const SENSITIVE_SUBSTRINGS = [
  'password',
  'token',
  'secret',
  'authorization',
  'apikey',
  'privatekey',
  'screenshot',
  'signature',
  'upiid',
  'servicerole',
  'credential',
];
const SENSITIVE_EXACT = new Set(['pin', 'otp']);
const MAX_REDACTION_DEPTH = 5;

export const redactSensitiveData = (value, depth = 0) => {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (depth >= MAX_REDACTION_DEPTH) {
    return '[MAX_DEPTH]';
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }

  const redacted = {};
  for (const [key, val] of Object.entries(value)) {
    const lowerKey = key.toLowerCase();
    const isSensitive =
      SENSITIVE_EXACT.has(lowerKey) ||
      SENSITIVE_SUBSTRINGS.some((sub) => lowerKey.includes(sub));

    redacted[key] = isSensitive ? '[REDACTED]' : redactSensitiveData(val, depth + 1);
  }
  return redacted;
};

/**
 * Builds a sanitized, allowlisted Payment audit payload without leaking sensitive PII,
 * credentials, tokens, UPI details, or screenshot URLs.
 */
export const buildPaymentAuditDetails = ({
  actorUserId,
  actorRole,
  actionType,
  payment,
  previousStatus = null,
  newStatus,
  reason = null,
  extra = {},
}) => {
  const cleanReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim().slice(0, 300)
      : null;

  return redactSensitiveData({
    actorUserId: actorUserId || null,
    actorRole: actorRole || null,
    actionType,
    paymentId: payment?.id || null,
    paymentNumber: payment?.paymentNumber || null,
    invoiceId: payment?.invoiceId || null,
    customerId: payment?.customerId || null,
    amount: payment?.amount !== undefined ? Number(payment.amount) : null,
    paymentMethod: payment?.paymentMethod || null,
    previousStatus,
    newStatus,
    reason: cleanReason,
    timestamp: new Date().toISOString(),
    ...extra,
  });
};

/**
 * Transactionally writes an AuditLog row inside an active Prisma transaction (`tx`).
 * Throws on failure so the enclosing payment status update / ledger mutation rolls back atomically.
 */
export const recordTransactionalAudit = async (
  tx,
  { userId, action, entity, entityId, details = null, req = null }
) => {
  if (!tx || !tx.auditLog || typeof tx.auditLog.create !== 'function') {
    throw new Error('Transactional audit client (tx.auditLog.create) is required.');
  }
  const ipAddress = req ? (req.ip || req.socket?.remoteAddress || null) : null;
  const sanitizedDetails = details ? redactSensitiveData(details, 0) : undefined;

  return tx.auditLog.create({
    data: {
      userId: userId || null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      details: sanitizedDetails,
      ipAddress: ipAddress ? String(ipAddress) : null,
    },
  });
};

export const logAudit = async (userId, action, entity, entityId, details = null, req = null) => {
  try {
    const ipAddress = req ? (req.ip || req.socket?.remoteAddress || null) : null;
    const sanitizedDetails = details ? redactSensitiveData(details, 0) : undefined;
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId: entityId ? String(entityId) : null,
        details: sanitizedDetails,
        ipAddress: ipAddress ? String(ipAddress) : null,
      },
    });
  } catch (error) {
    console.error('Audit Log Error:', error.message);
  }
};
