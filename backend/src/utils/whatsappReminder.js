import { TIMEZONE_IST } from './timezone.js';

/**
 * Normalizes an Indian phone number for wa.me links strictly without inventing digits.
 * Returns a 12-digit E.164-sans-plus string (`91XXXXXXXXXX`) or null if invalid/missing.
 */
export function normalizeIndianWhatsAppNumber(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') return null;
  const digits = rawPhone.replace(/\D/g, '');
  let tenDigit = '';

  if (digits.length === 14 && digits.startsWith('0091')) {
    tenDigit = digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    tenDigit = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    tenDigit = digits.slice(1);
  } else if (digits.length === 10) {
    tenDigit = digits;
  } else {
    return null;
  }

  if (!/^[6-9]\d{9}$/.test(tenDigit)) {
    return null;
  }
  return `91${tenDigit}`;
}

/**
 * Safely encodes a prefilled WhatsApp URL or returns null when the mobile number is missing/invalid.
 */
export function buildWaMeUrl(rawPhone, messageText) {
  const waNumber = normalizeIndianWhatsAppNumber(rawPhone);
  if (!waNumber) {
    return { valid: false, waNumber: null, waUrl: null };
  }
  const encoded = encodeURIComponent(String(messageText || '').trim());
  return {
    valid: true,
    waNumber,
    waUrl: `https://wa.me/${waNumber}?text=${encoded}`,
  };
}

/**
 * Returns YYYY-MM-DD date string in Asia/Kolkata IST for any Date/ISO string.
 */
export function toISTDateKey(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * Adds N calendar days to a YYYY-MM-DD key safely without DST or UTC-shift drift.
 */
export function addDaysToISTKey(dateKey, days) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + Number(days || 0), 12, 0, 0));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats YYYY-MM-DD or Date into DD/MM/YYYY in Asia/Kolkata IST.
 */
export function formatDateDDMMYYYYIST(dateOrKey) {
  const key =
    typeof dateOrKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrKey)
      ? dateOrKey
      : toISTDateKey(dateOrKey);
  if (!key) return '';
  const [year, month, day] = key.split('-');
  return `${day}/${month}/${year}`;
}

export function formatINRDisplay(amount) {
  return Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
}

export function buildExpiryReminderMessage({ customerName, expiryDateDisplay }) {
  const safeName = String(customerName || 'ग्राहक').trim();
  return `नमस्कार ${safeName}, आपली मेस सदस्यता ${expiryDateDisplay} रोजी संपणार आहे. कृपया सदस्यता नूतनीकरणासाठी बारामती मेसवाल्याशी संपर्क साधावा. धन्यवाद!`;
}

export function buildPendingDueReminderMessage({ customerName, pendingAmount }) {
  const safeName = String(customerName || 'ग्राहक').trim();
  const amountText = formatINRDisplay(pendingAmount);
  return `नमस्कार ${safeName}, आपल्या मेस खात्यात ₹${amountText} इतकी बाकी रक्कम आहे. कृपया सोयीस्कर वेळी पेमेंट करावे. धन्यवाद!`;
}
