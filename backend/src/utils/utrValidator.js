const FAKE_UTR_PATTERNS = [
  /^FAKE[_-]?UTR/i,
  /^(FAKE|DUMMY|SAMPLE|PLACEHOLDER|INVALID|TEST_?UTR|NOT_?APPLICABLE|UNKNOWN|NONE|NULL|TBD)([_-]?[A-Z0-9]*)?$/i,
];

const SEQUENTIAL_DIGITS = '01234567890123456789';
const REVERSE_SEQUENTIAL_DIGITS = '98765432109876543210';

/**
 * Validate UPI UTR / bank reference numbers and reject synthetic/fake placeholders.
 * Returns { valid: boolean, normalized: string | null, message?: string }.
 */
export const validateTransactionRef = (rawRef, { required = false } = {}) => {
  const cleaned = rawRef === undefined || rawRef === null ? '' : String(rawRef).trim();

  if (!cleaned) {
    if (required) {
      return {
        valid: false,
        normalized: null,
        message:
          'कृपया वैध १२-अंकी UPI UTR / व्यवहार क्रमांक प्रविष्ट करा. (Please enter a valid UPI UTR / transaction reference.)',
      };
    }
    return { valid: true, normalized: null };
  }

  if (cleaned.length < 6 || cleaned.length > 36) {
    return {
      valid: false,
      normalized: cleaned,
      message:
        'UTR / व्यवहार क्रमांक ६ ते ३६ अक्षरांचा (किंवा १२ अंकी UPI UTR) असावा. (Transaction reference / UTR must be 6 to 36 characters.)',
    };
  }

  if (!/^[A-Za-z0-9][A-Za-z0-9\-_]*[A-Za-z0-9]$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      message:
        'अवैध UTR स्वरूप: फक्त अक्षरे, अंक आणि "-" वापरा. (Invalid UTR format: use only letters, numbers, or hyphens.)',
    };
  }

  if (FAKE_UTR_PATTERNS.some((pattern) => pattern.test(cleaned))) {
    return {
      valid: false,
      normalized: cleaned,
      message:
        'बनावट किंवा चाचणी UTR क्रमांक स्वीकारला जात नाही. कृपया वास्तविक UPI UTR प्रविष्ट करा. (Fake or placeholder UTR references are not allowed.)',
    };
  }

  // Reject identical repeated characters like 999999999999 or 000000
  if (/^(.)\1+$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      message:
        'समान अंकांचा अवैध UTR क्रमांक स्वीकारला जात नाही. (Repeated-character UTR numbers are invalid.)',
    };
  }

  // Reject purely sequential digits >= 6 chars (e.g., 123456789012, 9876543210)
  if (
    /^\d{6,}$/.test(cleaned) &&
    (SEQUENTIAL_DIGITS.includes(cleaned) || REVERSE_SEQUENTIAL_DIGITS.includes(cleaned))
  ) {
    return {
      valid: false,
      normalized: cleaned,
      message:
        'क्रमवार अंकांचा अवैध UTR क्रमांक स्वीकारला जात नाही. (Sequential dummy UTR numbers are invalid.)',
    };
  }

  return { valid: true, normalized: cleaned };
};
