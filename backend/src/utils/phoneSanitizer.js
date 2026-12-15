/**
 * Utility for sanitizing Indian phone numbers and generating WhatsApp links
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

/**
 * Strictly parses and validates a 10-digit Indian mobile number.
 * Accepts:
 * - 10 digits: 9822334455
 * - +91 / 91 prefix (12 digits): +91 98223-34455 -> 9822334455
 * - Leading 0 prefix (11 digits): 09822334455 -> 9822334455
 * - 0091 prefix (14 digits): 00919822334455 -> 9822334455
 * Rejects short numbers (<10), invalid extra digits, and numbers not starting with 6-9.
 * @param {string|number} rawPhone
 * @returns {{ valid: boolean, phone: string | null }}
 */
export const normalizeIndianMobileStrict = (rawPhone) => {
  if (rawPhone === undefined || rawPhone === null) {
    return { valid: false, phone: null };
  }

  let digits = String(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('0091') && digits.length === 14) {
    digits = digits.slice(4);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (/^[6-9]\d{9}$/.test(digits)) {
    return { valid: true, phone: digits };
  }

  return { valid: false, phone: null };
};

/**
 * Strips all non-digit characters and extracts standard 10-digit Indian mobile number
 * @param {string|number} rawPhone
 * @returns {string|null} 10-digit phone string or null if invalid
 */
export const sanitizeTenDigitPhone = (rawPhone) => {
  const strict = normalizeIndianMobileStrict(rawPhone);
  if (strict.valid) return strict.phone;

  if (!rawPhone) return null;
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length < 10) return null;
  const tenDigit = digits.slice(-10);
  if (/^[6-9]\d{9}$/.test(tenDigit)) {
    return tenDigit;
  }
  return tenDigit.length === 10 ? tenDigit : null;
};

export const buildPhoneLookupCandidates = (tenDigitPhone) => {
  const { valid, phone } = normalizeIndianMobileStrict(tenDigitPhone);
  const clean = valid ? phone : sanitizeTenDigitPhone(tenDigitPhone);
  if (!clean) return [];
  return Array.from(
    new Set([
      clean,
      `+91${clean}`,
      `+91 ${clean}`,
      `+91-${clean}`,
      `91${clean}`,
      `91 ${clean}`,
      `0${clean}`,
    ])
  );
};

/**
 * Builds international 91-prefixed number for wa.me
 * @param {string|number} rawPhone
 * @returns {string|null} E.g. '919209184035'
 */
export const toWhatsAppNumber = (rawPhone) => {
  const tenDigit = sanitizeTenDigitPhone(rawPhone);
  return tenDigit ? `91${tenDigit}` : null;
};

/**
 * Builds standard wa.me URL
 * @param {string|number} rawPhone
 * @param {string} text
 * @returns {string|null}
 */
export const buildWhatsAppUrl = (rawPhone, text = '') => {
  const waNumber = toWhatsAppNumber(rawPhone);
  if (!waNumber) return null;
  const encodedText = text ? encodeURIComponent(text) : '';
  return encodedText ? `https://wa.me/${waNumber}?text=${encodedText}` : `https://wa.me/${waNumber}`;
};
