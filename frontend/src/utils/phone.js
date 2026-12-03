/**
 * Frontend utility for sanitizing Indian phone numbers and generating WhatsApp links
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

/**
 * Normalizes user mobile input while typing or pasting without shifting off the leading digit on accidental 11th keystrokes.
 * Supports:
 * - 10-digit numbers: 8087900505
 * - +91 / 91 prefix (12 digits): +91 8087900505 -> 8087900505
 * - Leading 0 prefix (11 digits): 08087900505 -> 8087900505
 * - 0091 prefix (14 digits): 00918087900505 -> 8087900505
 */
export const normalizeIndianMobileInput = (rawPhone) => {
  if (!rawPhone) return '';
  let digits = String(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('0091') && digits.length >= 14) {
    digits = digits.slice(4, 14);
  } else if (digits.startsWith('91') && digits.length >= 12) {
    digits = digits.slice(2, 12);
  } else if (digits.startsWith('0') && digits.length >= 11) {
    digits = digits.slice(1, 11);
  } else if (digits.length > 10) {
    digits = digits.slice(0, 10);
  }
  return digits;
};

export const isValidIndianMobile = (rawPhone) => {
  const normalized = normalizeIndianMobileInput(rawPhone);
  return /^[6-9]\d{9}$/.test(normalized);
};

export const sanitizeTenDigitPhone = (rawPhone) => {
  return normalizeIndianMobileInput(rawPhone);
};

export const toWhatsAppNumber = (rawPhone) => {
  const tenDigit = sanitizeTenDigitPhone(rawPhone);
  if (!tenDigit || tenDigit.length !== 10) return null;
  return `91${tenDigit}`;
};

export const buildWhatsAppUrl = (rawPhone, text = '') => {
  const waNumber = toWhatsAppNumber(rawPhone);
  if (!waNumber) return '#';
  return text
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${waNumber}`;
};
