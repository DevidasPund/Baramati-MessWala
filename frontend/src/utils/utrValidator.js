const FAKE_UTR_PATTERNS = [
  /^FAKE[_-]?UTR/i,
  /^(FAKE|DUMMY|SAMPLE|PLACEHOLDER|INVALID|TEST_?UTR|NOT_?APPLICABLE|UNKNOWN|NONE|NULL|TBD)([_-]?[A-Z0-9]*)?$/i,
];

const SEQUENTIAL_DIGITS = '01234567890123456789';
const REVERSE_SEQUENTIAL_DIGITS = '98765432109876543210';

export const validateUtrFrontend = (rawRef, isMarathi = true, { required = false } = {}) => {
  const cleaned = rawRef === undefined || rawRef === null ? '' : String(rawRef).trim();

  if (!cleaned) {
    if (required) {
      return {
        valid: false,
        normalized: null,
        message: isMarathi
          ? 'कृपया वैध UPI UTR / व्यवहार क्रमांक प्रविष्ट करा.'
          : 'Please enter a valid UPI UTR / transaction reference.',
      };
    }
    return { valid: true, normalized: null };
  }

  if (cleaned.length < 6 || cleaned.length > 36 || !/^[A-Za-z0-9][A-Za-z0-9\-_]*[A-Za-z0-9]$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      message: isMarathi
        ? 'कृपया ६ ते ३६ अक्षरे/अंकांचा वैध UTR किंवा व्यवहार क्रमांक प्रविष्ट करा.'
        : 'Please enter a valid 6-36 character alphanumeric UTR / reference.',
    };
  }

  if (
    FAKE_UTR_PATTERNS.some((p) => p.test(cleaned)) ||
    /^(.)\1+$/.test(cleaned) ||
    (/^\d{6,}$/.test(cleaned) &&
      (SEQUENTIAL_DIGITS.includes(cleaned) || REVERSE_SEQUENTIAL_DIGITS.includes(cleaned)))
  ) {
    return {
      valid: false,
      normalized: cleaned,
      message: isMarathi
        ? 'बनावट किंवा चाचणी UTR क्रमांक स्वीकारला जात नाही. कृपया वास्तविक UPI UTR प्रविष्ट करा.'
        : 'Fake or placeholder UTR references are not allowed. Enter your real UPI UTR.',
    };
  }

  return { valid: true, normalized: cleaned };
};
