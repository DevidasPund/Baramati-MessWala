/**
 * Honest numeric formatting helpers for dashboard cards.
 * Never turns missing, null, or undefined API values into ₹0 or 100%.
 */

export const isFiniteNumber = (value) =>
  value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

export const formatCurrencyOrUnavailable = (value) => {
  if (!isFiniteNumber(value)) return '—';
  return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

export const formatCountOrUnavailable = (value) => {
  if (!isFiniteNumber(value)) return '—';
  return String(Number(value));
};

/**
 * Computes collection percentage from collected and pending amounts.
 * Returns null when either value is missing or denominator is zero (UI renders "—").
 */
export const computeCollectionRatePercent = (collected, pending) => {
  if (!isFiniteNumber(collected) || !isFiniteNumber(pending)) return null;
  const c = Math.max(0, Number(collected));
  const p = Math.max(0, Number(pending));
  const totalPool = c + p;
  if (totalPool <= 0) return null;
  return Math.min(100, Math.round((c / totalPool) * 100));
};
