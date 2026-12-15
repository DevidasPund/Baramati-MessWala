import crypto from 'crypto';

const SIGNED_QR_PREFIX = 'bmw_sqr_';
const DEFAULT_QR_TTL_SECONDS = 120; // 2 minutes short-lived dynamic pass

const getSigningSecret = () => {
  const secret = process.env.QR_SIGNING_SECRET || process.env.JWT_SECRET;
  if (!secret || !String(secret).trim()) {
    throw new Error('FATAL SECURITY ERROR: JWT_SECRET / QR_SIGNING_SECRET environment variable is missing.');
  }
  return `messmate-qr::${String(secret).trim()}`;
};

export const getQrTokenDigest = (qrToken) => {
  if (!qrToken || typeof qrToken !== 'string') return '';
  return crypto.createHash('sha256').update(qrToken).digest('base64url').slice(0, 12);
};

/**
 * Issue a signed, short-lived, PII-free QR pass token for a customer.
 * Binds to customer.id + digest of customer.qrToken so admin QR regeneration immediately revokes older passes.
 */
export const issueSignedCustomerQrToken = (customer, ttlSeconds = DEFAULT_QR_TTL_SECONDS, options = {}) => {
  if (!customer?.id) {
    throw new Error('Customer id is required to issue signed QR token');
  }
  const safeTtl = Math.min(600, Math.max(15, Number(ttlSeconds) || DEFAULT_QR_TTL_SECONDS));
  const nowSec = typeof options.nowSec === 'number' ? Math.floor(options.nowSec) : Math.floor(Date.now() / 1000);
  const expSec = typeof options.expSec === 'number' ? Math.floor(options.expSec) : nowSec + safeTtl;

  const payload = {
    cid: customer.id,
    v: getQrTokenDigest(customer.qrToken || customer.id),
    iat: nowSec,
    exp: expSec,
    n: crypto.randomBytes(6).toString('hex'),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  return {
    token: `${SIGNED_QR_PREFIX}${encodedPayload}.${signature}`,
    issuedAt: new Date(nowSec * 1000).toISOString(),
    expiresAt: new Date(expSec * 1000).toISOString(),
    ttlSeconds: safeTtl,
  };
};

/**
 * Parse and cryptographically verify incoming QR token string.
 * Supports:
 * 1) Short-lived signed tokens (bmw_sqr_<payload>.<sig>) -> validates HMAC & expiry
 * 2) Customer static pass token (Customer.qrToken, e.g. bmw_qr_...) -> resolved via DB lookup
 */
export const verifyCustomerQrInput = (rawInput, options = {}) => {
  if (typeof rawInput !== 'string') {
    return {
      valid: false,
      code: 'INVALID_QR',
      reason: 'अवैध QR कोड फॉरमॅट. (Invalid QR code format.)',
    };
  }

  let candidate = rawInput.trim();
  if (!candidate || candidate.length > 1024) {
    return {
      valid: false,
      code: 'INVALID_QR',
      reason: 'अवैध किंवा रिकामा QR कोड. (Invalid or empty QR code.)',
    };
  }

  // Handle scanners that pass JSON envelope {"qrToken": "..."} or {"token": "..."}
  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    try {
      const parsedJson = JSON.parse(candidate);
      const extracted = parsedJson?.qrToken || parsedJson?.token;
      if (typeof extracted === 'string' && extracted.trim()) {
        candidate = extracted.trim();
      }
    } catch {
      return {
        valid: false,
        code: 'INVALID_QR',
        reason: 'अवैध QR डेटा फॉरमॅट. (Malformed QR payload.)',
      };
    }
  }

  if (candidate.startsWith(SIGNED_QR_PREFIX)) {
    const body = candidate.slice(SIGNED_QR_PREFIX.length);
    const parts = body.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return {
        valid: false,
        code: 'TAMPERED_QR',
        reason: 'अवैध किंवा छेडछाड केलेला QR कोड! (Invalid or tampered QR token.)',
      };
    }

    const [encodedPayload, receivedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encodedPayload)
      .digest('base64url');

    const receivedBuf = Buffer.from(receivedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (receivedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(receivedBuf, expectedBuf)) {
      return {
        valid: false,
        code: 'TAMPERED_QR',
        reason: 'अवैध किंवा छेडछाड केलेला QR कोड! (QR signature verification failed.)',
      };
    }

    let payload;
    try {
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      return {
        valid: false,
        code: 'TAMPERED_QR',
        reason: 'अवैध QR पेलोड! (Invalid QR token payload.)',
      };
    }

    if (!payload?.cid || typeof payload.exp !== 'number' || typeof payload.iat !== 'number') {
      return {
        valid: false,
        code: 'TAMPERED_QR',
        reason: 'अवैध QR तपशील! (Malformed QR token claims.)',
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const scannedAtSec =
      typeof options.scannedAtSec === 'number' && Number.isFinite(options.scannedAtSec)
        ? Math.floor(options.scannedAtSec)
        : null;

    if (scannedAtSec !== null) {
      // Offline sync validation: token must not have already expired before the offline scan,
      // and the offline scan timestamp cannot claim a time before the token was issued (with small skew allowance).
      if (scannedAtSec > payload.exp + 5) {
        return {
          valid: false,
          code: 'EXPIRED_QR',
          reason: 'QR पासची मुदत ऑफलाइन स्कॅनपूर्वीच संपली होती. (QR pass was already expired at scan time.)',
        };
      }
      if (scannedAtSec < payload.iat - 120) {
        return {
          valid: false,
          code: 'INVALID_QR',
          reason: 'अवैध ऑफलाइन स्कॅन वेळ. (Offline scan timestamp precedes QR issuance.)',
        };
      }
    } else if (nowSec > payload.exp) {
      return {
        valid: false,
        code: 'EXPIRED_QR',
        reason: 'QR पासची मुदत संपली आहे. कृपया ग्राहकाच्या मोबाईलवर नवीन QR पास रिफ्रेश करा. (QR pass expired. Please refresh and scan again.)',
      };
    }

    return {
      valid: true,
      mode: 'signed',
      customerId: String(payload.cid),
      tokenDigest: String(payload.v || ''),
      issuedAt: payload.iat,
      expiresAt: payload.exp,
    };
  }

  return {
    valid: true,
    mode: 'static',
    qrToken: candidate,
  };
};
