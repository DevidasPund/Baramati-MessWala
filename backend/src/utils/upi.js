import crypto from 'crypto';

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
export const MAX_UPI_AMOUNT = 500000;
export const DEFAULT_BUSINESS_UPI_ID = 'baramatimesswala@upi';
export const DEFAULT_BUSINESS_PAYEE_NAME = 'Baramati Messwala';

/**
 * Validates a UPI Virtual Payment Address (VPA) such as merchant@okaxis.
 */
export function isValidUpiId(upiId) {
  if (typeof upiId !== 'string') return false;
  const trimmed = upiId.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return UPI_ID_REGEX.test(trimmed);
}

/**
 * Generates a compact, NPCI-safe transaction reference string (max 35 chars, alphanumeric + dash).
 */
export function buildUpiTransactionRef(prefix = 'BMW') {
  const cleanPrefix = String(prefix || 'BMW')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 14) || 'BMW';
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${cleanPrefix}-${ts}-${rand}`.slice(0, 35);
}

/**
 * Builds an RFC-3986 encoded UPI deep link (`upi://pay?...`) using configured business
 * parameters and backend-verified amount. Uses %20 for spaces for wide UPI app compatibility.
 */
export function buildUpiPaymentUri({
  upiId,
  payeeName,
  amount,
  transactionRef,
  transactionNote,
} = {}) {
  const cleanUpiId = typeof upiId === 'string' ? upiId.trim() : '';
  if (!isValidUpiId(cleanUpiId)) {
    return {
      valid: false,
      code: 'UPI_NOT_CONFIGURED',
      reason: 'UPI ID is missing or invalid in business settings.',
    };
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > MAX_UPI_AMOUNT) {
    return {
      valid: false,
      code: 'INVALID_AMOUNT',
      reason: `Payment amount must be greater than 0 and at most ${MAX_UPI_AMOUNT}.`,
    };
  }

  const cleanPayee = String(payeeName || 'Baramati Messwala')
    .trim()
    .slice(0, 60) || 'Baramati Messwala';
  const cleanRef = String(transactionRef || buildUpiTransactionRef())
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 35);
  const cleanNote = String(transactionNote || 'MessMate Bill Payment')
    .trim()
    .slice(0, 60);
  const formattedAmount = numericAmount.toFixed(2);

  const search = new URLSearchParams({
    pa: cleanUpiId,
    pn: cleanPayee,
    am: formattedAmount,
    cu: 'INR',
  });
  if (cleanRef) {
    search.set('tr', cleanRef);
  }
  if (cleanNote) {
    search.set('tn', cleanNote);
  }

  // Prefer %20 instead of + so Android/iOS UPI intent handlers always display clean spaces
  const encodedQuery = search.toString().replace(/\+/g, '%20');

  return {
    valid: true,
    upiUrl: `upi://pay?${encodedQuery}`,
    params: {
      pa: cleanUpiId,
      pn: cleanPayee,
      am: formattedAmount,
      cu: 'INR',
      tr: cleanRef || null,
      tn: cleanNote || null,
    },
  };
}
