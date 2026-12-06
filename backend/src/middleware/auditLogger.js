import prisma from '../config/db.js';

const SENSITIVE_KEY = /(password|token|secret|authorization|apikey|privatekey|pin|otp)/i;
const redact = (value, depth = 0) => {
  if (depth >= 6 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    SENSITIVE_KEY.test(key) ? '[REDACTED]' : redact(item, depth + 1),
  ]));
};

export const logAudit = async (userId, action, entity, entityId, details = null, req = null) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId, action, entity,
        entityId: entityId ? String(entityId) : null,
        details: details ? redact(details) : undefined,
        ipAddress: req?.ip ? String(req.ip) : null,
      },
    });
  } catch (error) {
    console.error('Audit Log Error:', error);
  }
};
