/**
 * Utility for sanitizing Indian phone numbers and generating WhatsApp links
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

/**
 * Strips all non-digit characters and extracts standard 10-digit Indian mobile number
 * @param {string|number} rawPhone
 * @returns {string|null} 10-digit phone string or null if invalid
 */
export const sanitizeTenDigitPhone = (rawPhone) => {
  if (!rawPhone) return null;
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length < 10) return null;
  const tenDigit = digits.slice(-10);
  // Valid Indian mobile numbers start with 6, 7, 8, or 9
  if (/^[6-9]\d{9}$/.test(tenDigit)) {
    return tenDigit;
  }
  // Fallback for 10 numeric digits if not standard prefix
  return tenDigit.length === 10 ? tenDigit : null;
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
