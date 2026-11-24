/**
 * Frontend utility for sanitizing Indian phone numbers and generating WhatsApp links
 * Baramati Messwala (बारामतीचा डबेवाला)
 */

export const sanitizeTenDigitPhone = (rawPhone) => {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length < 10) return digits;
  return digits.slice(-10);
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
