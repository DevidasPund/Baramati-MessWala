import React, { useRef, useState } from 'react';
import { RefreshCw, Clock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Formats a Date as HH:MM in Asia/Kolkata (IST) for Last-Updated indicators.
 */
export const formatLastUpdatedIST = (date, lang = 'mr') => {
  if (!date) return '--:--';
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString(lang === 'mr' ? 'mr-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const LastUpdatedBar = ({ lastUpdated, onRefresh, refreshing = false, className = '' }) => {
  const { lang, t } = useLanguage();
  return (
    <div className={`flex items-center justify-between gap-2 text-xs text-[#758179] ${className}`}>
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Clock className="w-3.5 h-3.5 text-[#205D48]" />
        <span>
          {t('common.lastUpdated', { time: formatLastUpdatedIST(lastUpdated, lang) })}
        </span>
      </span>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white border border-stone-200 hover:border-[#205D48]/40 text-[#205D48] font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? t('common.refreshing') : t('common.refresh')}</span>
        </button>
      )}
    </div>
  );
};

/**
 * Lightweight Touch Pull-To-Refresh wrapper that avoids duplicate requests.
 */
export const PullToRefresh = ({ onRefresh, refreshing = false, children }) => {
  const { t } = useLanguage();
  const startYRef = useRef(null);
  const [pullDistance, setPullDistance] = useState(0);
  const THRESHOLD = 64;

  const handleTouchStart = (e) => {
    if (refreshing || window.scrollY > 4) {
      startYRef.current = null;
      return;
    }
    startYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e) => {
    if (startYRef.current === null || refreshing) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0 && window.scrollY <= 4) {
      setPullDistance(Math.min(88, Math.round(delta * 0.45)));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= THRESHOLD && !refreshing && typeof onRefresh === 'function') {
      onRefresh();
    }
    startYRef.current = null;
    setPullDistance(0);
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative"
    >
      {(pullDistance > 14 || refreshing) && (
        <div
          className="flex items-center justify-center gap-2 py-2 text-xs font-bold text-[#205D48] transition-all"
          style={{ height: refreshing ? 36 : Math.max(24, pullDistance * 0.5) }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>
            {refreshing
              ? t('common.refreshing')
              : pullDistance >= THRESHOLD
              ? t('common.releaseToRefresh')
              : t('common.pullToRefresh')}
          </span>
        </div>
      )}
      {children}
    </div>
  );
};
