/**
 * Builds a clean, non-identifying welcome toast message from the authenticated user profile.
 * Never exposes internal IDs (e.g., "Student 4718", "BMW-2026-001", UUIDs), phones, or emails.
 */

const TECHNICAL_ID_PATTERNS = [
  /@/,
  /^BMW-/i,
  /^(student|customer|user|staff|member)\s*[#-]?\d+$/i,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\+?\d[\d\s-]{5,}$/,
];

export const sanitizeDisplayName = (rawName) => {
  if (typeof rawName !== 'string') return '';
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  if (TECHNICAL_ID_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return '';
  }
  return trimmed;
};

export const buildWelcomeToastMessage = (user) => {
  const role = user?.role || 'CUSTOMER';
  const candidate =
    role === 'CUSTOMER'
      ? user?.customer?.name || user?.name
      : role === 'STAFF'
      ? user?.staff?.name || user?.name
      : user?.name || user?.staff?.name;

  const safeName = sanitizeDisplayName(candidate);
  if (safeName) {
    return `नमस्कार, ${safeName}! · Welcome`;
  }

  if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
    return 'नमस्कार, व्यवस्थापक! · Welcome';
  }
  if (role === 'STAFF') {
    return 'नमस्कार! · Welcome, Staff';
  }
  return 'नमस्कार! · Welcome, Student';
};
