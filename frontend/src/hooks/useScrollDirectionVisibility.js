import { useEffect, useRef, useState } from 'react';
import { evaluateScrollVisibility, readScrollMetrics } from '../utils/scrollVisibility';

/**
 * Tracks scroll direction on window (or an optional scrollable container ref)
 * with requestAnimationFrame throttling and zero redundant React state updates.
 */
export function useScrollDirectionVisibility({
  containerRef = null,
  topOffset = 24,
  threshold = 12,
  disabled = false,
} = {}) {
  const [visible, setVisible] = useState(true);
  const visibleRef = useRef(true);
  const lastScrollYRef = useRef(0);
  const rafIdRef = useRef(null);

  useEffect(() => {
    if (disabled || typeof window === 'undefined') {
      visibleRef.current = true;
      setVisible(true);
      return undefined;
    }

    const scrollTarget = containerRef?.current || window;
    const initialMetrics = readScrollMetrics(scrollTarget);
    lastScrollYRef.current = initialMetrics.scrollY;
    const initialEval = evaluateScrollVisibility({
      currentScrollY: initialMetrics.scrollY,
      lastScrollY: initialMetrics.scrollY,
      currentVisible: true,
      topOffset,
      threshold,
      maxScrollY: initialMetrics.maxScrollY,
    });
    visibleRef.current = initialEval.visible;
    setVisible(initialEval.visible);

    const handleScroll = () => {
      if (rafIdRef.current !== null) return;

      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const { scrollY, maxScrollY } = readScrollMetrics(scrollTarget);
        const result = evaluateScrollVisibility({
          currentScrollY: scrollY,
          lastScrollY: lastScrollYRef.current,
          currentVisible: visibleRef.current,
          topOffset,
          threshold,
          maxScrollY,
        });

        lastScrollYRef.current = result.nextLastScrollY;
        if (result.visible !== visibleRef.current) {
          visibleRef.current = result.visible;
          setVisible(result.visible);
        }
      });
    };

    scrollTarget.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollTarget.removeEventListener('scroll', handleScroll);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [containerRef, topOffset, threshold, disabled]);

  return visible;
}
