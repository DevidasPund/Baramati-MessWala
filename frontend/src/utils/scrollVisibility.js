/**
 * Pure scroll-direction visibility helper for floating action controls.
 * Avoids flicker on small scroll movements, stays visible near the top of the
 * page, retains state when scrolling stops, and guards bottom rubber-band bounce.
 */
export function evaluateScrollVisibility({
  currentScrollY = 0,
  lastScrollY = 0,
  currentVisible = true,
  topOffset = 24,
  threshold = 12,
  maxScrollY = null,
} = {}) {
  const safeCurrentY = Math.max(0, Number.isFinite(currentScrollY) ? currentScrollY : 0);
  const safeLastY = Math.max(0, Number.isFinite(lastScrollY) ? lastScrollY : 0);

  // Always show near the top of the viewport/container
  if (safeCurrentY <= topOffset) {
    return { visible: true, nextLastScrollY: safeCurrentY };
  }

  // Ignore mobile iOS/Android rubber-band bounce right at bottom edge when already hidden
  if (
    !currentVisible &&
    Number.isFinite(maxScrollY) &&
    maxScrollY > topOffset &&
    safeCurrentY >= maxScrollY - 4
  ) {
    return { visible: false, nextLastScrollY: safeCurrentY };
  }

  const delta = safeCurrentY - safeLastY;

  // Ignore tiny scroll jitter until cumulative movement passes threshold
  if (Math.abs(delta) < threshold) {
    return { visible: currentVisible, nextLastScrollY: safeLastY };
  }

  if (delta > 0) {
    // Scrolling down -> hide
    return { visible: false, nextLastScrollY: safeCurrentY };
  }

  // Scrolling up -> show again
  return { visible: true, nextLastScrollY: safeCurrentY };
}

/**
 * Reads current scrollTop & maxScrollY cleanly for either window or a DOM Element.
 */
export function readScrollMetrics(target, doc = typeof document !== 'undefined' ? document : null) {
  if (!target) {
    return { scrollY: 0, maxScrollY: null };
  }

  // DOM Element container
  if (typeof target.scrollTop === 'number' && typeof target.window === 'undefined') {
    const maxScrollY = Math.max(0, (target.scrollHeight || 0) - (target.clientHeight || 0));
    return { scrollY: target.scrollTop, maxScrollY };
  }

  // Window fallback
  const scrollingEl = doc?.scrollingElement || doc?.documentElement;
  const scrollY =
    typeof target.scrollY === 'number'
      ? target.scrollY
      : scrollingEl?.scrollTop || 0;
  const maxScrollY = scrollingEl
    ? Math.max(0, scrollingEl.scrollHeight - (target.innerHeight || scrollingEl.clientHeight || 0))
    : null;

  return { scrollY, maxScrollY };
}
