export const ALLOWED_SCREENSHOT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_SCREENSHOT_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
export const MAX_SCREENSHOT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;

/**
 * Validates optional customer payment screenshot file size, MIME type, and extension.
 */
export function validateScreenshotFile(file) {
  if (!file) {
    return { valid: true };
  }

  const size = Number(file.size || 0);
  if (size <= 0) {
    return {
      valid: false,
      code: 'EMPTY_FILE',
      message: 'निवडलेली इमेज फाईल रिकामी आहे. (Selected image file is empty.)',
    };
  }

  if (size > MAX_SCREENSHOT_SIZE_BYTES) {
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      message: 'स्क्रीनशॉट ५ MB पेक्षा मोठा नसावा. (Payment screenshot must be 5 MB or smaller.)',
    };
  }

  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx) : '';

  const validMime = ALLOWED_SCREENSHOT_MIME_TYPES.has(mime);
  const validExt = !ext || ALLOWED_SCREENSHOT_EXTENSIONS.has(ext);

  if (!validMime || !validExt) {
    return {
      valid: false,
      code: 'INVALID_FILE_TYPE',
      message:
        'फक्त JPEG, PNG किंवा WebP इमेज स्क्रीनशॉट स्वीकारले जातात. (Only JPEG, PNG, and WebP images are allowed.)',
    };
  }

  return { valid: true };
}

/**
 * Validates UPI payment intent returned by backend before opening Pay Now / rendering QR.
 */
export function isValidUpiIntentPayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (typeof payload.upiUrl !== 'string' || !payload.upiUrl.startsWith('upi://pay?')) return false;
  if (!UPI_VPA_REGEX.test(String(payload.upiId || '').trim())) return false;
  if (String(payload.currency || '').toUpperCase() !== 'INR') return false;
  const numericAmount = Number(payload.amount);
  return Number.isFinite(numericAmount) && numericAmount > 0;
}

/**
 * Detects mobile devices where upi:// deep links launch installed UPI apps (PhonePe, GPay, BHIM, Paytm).
 */
export function isLikelyMobileUpiDevice(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
) {
  return /android|iphone|ipad|ipod/i.test(String(userAgent || ''));
}
