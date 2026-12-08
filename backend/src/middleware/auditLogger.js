import prisma from '../config/db.js';

const SENSITIVE_SUBSTRINGS = ['password', 'token', 'secret', 'authorization', 'apikey', 'privatekey'];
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
