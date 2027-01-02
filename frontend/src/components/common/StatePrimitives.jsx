import React, { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, Inbox, ServerCrash, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { getWakeStatus } from '../../services/api';

/**
 * Content-resembling skeleton blocks — avoids plain grey boxes and avoids misleading 0s.
 */
export const DashboardSkeleton = ({ variant = 'admin' }) => {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading">
      {/* Hero / Header card skeleton */}
      <div className="rounded-2xl bg-[#205D48]/15 border border-[#205D48]/15 p-5 space-y-3">
        <div className="h-4 w-36 rounded-full bg-[#205D48]/20" />
        <div className="h-7 w-56 rounded-xl bg-[#205D48]/25" />
        <div className="flex gap-3 pt-1">
          <div className="h-10 w-32 rounded-xl bg-[#205D48]/20" />
          <div className="h-10 w-28 rounded-xl bg-[#205D48]/15" />
        </div>
      </div>

      {/* 3 or 4 KPI / Summary tiles */}
      <div
        className={`grid gap-3 ${
          variant === 'customer' ? 'grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {(variant === 'customer' ? [1, 2, 3] : [1, 2, 3, 4]).map((idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-2.5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-16 rounded-full bg-stone-200" />
              <div className="w-8 h-8 rounded-xl bg-[#FAF6ED]" />
            </div>
            <div className="h-6 w-20 rounded-lg bg-stone-200" />
          </div>
        ))}
      </div>

      {/* Two secondary content cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[1, 2].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white border border-stone-200/80 p-5 space-y-3 shadow-xs"
          >
            <div className="h-4 w-40 rounded-full bg-stone-200" />
            <div className="h-14 w-full rounded-xl bg-[#FAF6ED]" />
            <div className="h-14 w-full rounded-xl bg-[#FAF6ED]/70" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const ListSkeleton = ({ rows = 4 }) => (
  <div className="space-y-2.5 animate-pulse motion-reduce:animate-none" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="rounded-2xl bg-white border border-stone-200/80 p-4 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FAF6ED] shrink-0" />
          <div className="space-y-2 flex-1 min-w-0">
            <div className="h-4 w-40 max-w-full rounded-lg bg-stone-200" />
            <div className="h-3 w-24 rounded-lg bg-stone-100" />
          </div>
        </div>
        <div className="h-8 w-20 rounded-xl bg-stone-100 shrink-0" />
      </div>
    ))}
  </div>
);

export const MenuSkeleton = () => (
  <div className="space-y-4 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading menu">
    <div className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-2">
      <div className="h-6 w-48 rounded-lg bg-stone-200" />
      <div className="h-3.5 w-64 max-w-full rounded-lg bg-stone-100" />
    </div>
    <div className="flex gap-2">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-10 w-24 rounded-xl bg-[#FAF6ED] border border-stone-200/60" />
      ))}
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {[1, 2].map((i) => (
        <div key={i} className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-3">
          <div className="h-32 w-full rounded-xl bg-[#FAF6ED]" />
          <div className="h-5 w-40 rounded-lg bg-stone-200" />
          <div className="flex gap-2">
            <div className="h-6 w-20 rounded-lg bg-stone-100" />
            <div className="h-6 w-24 rounded-lg bg-stone-100" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const PaymentsSkeleton = () => (
  <div className="space-y-4 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading payments">
    <div className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-2">
      <div className="h-6 w-44 rounded-lg bg-stone-200" />
      <div className="h-3.5 w-60 max-w-full rounded-lg bg-stone-100" />
    </div>
    <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
      {[1, 2].map((i) => (
        <div key={i} className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-2">
          <div className="h-3 w-20 rounded-full bg-stone-200" />
          <div className="h-6 w-24 rounded-lg bg-[#FAF6ED]" />
        </div>
      ))}
    </div>
    <div className="flex gap-2 overflow-hidden">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-9 w-20 rounded-xl bg-stone-100 shrink-0" />
      ))}
    </div>
    <ListSkeleton rows={4} />
  </div>
);

export const AttendanceSkeleton = () => (
  <div className="space-y-4 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading attendance">
    <div className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-3">
      <div className="h-6 w-48 rounded-lg bg-stone-200" />
      <div className="h-10 w-44 rounded-xl bg-[#FAF6ED]" />
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {[1, 2, 3].map((i) => (
        <div key={i} className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-2">
          <div className="h-3 w-16 rounded-full bg-stone-200" />
          <div className="h-6 w-12 rounded-lg bg-[#FAF6ED]" />
        </div>
      ))}
    </div>
    <ListSkeleton rows={4} />
  </div>
);

export const CustomersSkeleton = () => (
  <div className="space-y-4 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading customers">
    <div className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-3">
      <div className="h-10 w-full rounded-xl bg-[#FAF6ED]" />
      <div className="flex gap-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-9 w-20 rounded-xl bg-stone-100" />
        ))}
      </div>
    </div>
    <div className="space-y-3">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-2xl bg-white border border-stone-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FAF6ED]" />
              <div className="space-y-1.5">
                <div className="h-4 w-36 rounded-lg bg-stone-200" />
                <div className="h-3 w-24 rounded-lg bg-stone-100" />
              </div>
            </div>
            <div className="h-6 w-16 rounded-full bg-stone-100" />
          </div>
          <div className="h-10 w-24 rounded-xl bg-[#205D48]/15" />
        </div>
      ))}
    </div>
  </div>
);

/**
 * Structured Empty State with clear icon, single sentence, and optional CTA.
 */
export const EmptyState = ({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) => {
  const { t } = useLanguage();
  return (
    <div
      className={`rounded-2xl bg-[#FAF6ED]/80 border border-stone-200/80 p-6 text-center flex flex-col items-center justify-center gap-2.5 ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-white border border-stone-200/80 text-[#205D48] flex items-center justify-center shadow-xs">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-sm">
        <p className="text-sm font-extrabold text-[#24352D]">{title || t('common.noData')}</p>
        {description && <p className="text-xs font-medium text-[#556159] leading-relaxed">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

/**
 * Friendly Error State with manual retry button.
 */
export const ErrorState = ({
  title,
  description,
  onRetry,
  retrying = false,
  className = '',
}) => {
  const { t } = useLanguage();
  return (
    <div
      role="alert"
      className={`rounded-2xl bg-white border border-[#C2352E]/25 p-5 sm:p-6 text-center flex flex-col items-center justify-center gap-3 shadow-xs ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-[#C2352E]/10 text-[#B8322C] flex items-center justify-center">
        <AlertCircle className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-extrabold text-[#24352D]">
          {title || t('common.errorTitle')}
        </h3>
        <p className="text-xs sm:text-sm font-medium text-[#556159]">
          {description || t('common.errorDesc')}
        </p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#205D48] hover:bg-[#123F30] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
          <span>{t('common.retry')}</span>
        </button>
      )}
    </div>
  );
};

/**
 * Render Cold-Start Banner — subscribes to `messmate:cold-start` events from api.js
 * and displays progress, Marathi/English message, and manual retry option.
 */
export const ColdStartBanner = ({ onManualRetry }) => {
  const { t, isMarathi } = useLanguage();
  const [coldStart, setColdStart] = useState(() => getWakeStatus());

  useEffect(() => {
    setColdStart(getWakeStatus());
    const handler = (e) => {
      setColdStart(
        e.detail || {
          active: false,
          attempt: 0,
          elapsedSeconds: 0,
          maxWaitSeconds: 90,
          progressPct: 0,
          status: 'idle',
        }
      );
    };
    window.addEventListener('messmate:cold-start', handler);
    return () => window.removeEventListener('messmate:cold-start', handler);
  }, []);

  if (!coldStart.active) return null;

  if (coldStart.status === 'ready') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-3 shadow-sm flex items-center gap-3"
      >
        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <p className="text-sm font-extrabold text-emerald-900">
          {isMarathi ? 'सर्व्हर तयार आहे!' : 'Server is ready!'}
        </p>
      </div>
    );
  }

  const pct =
    typeof coldStart.progressPct === 'number' && coldStart.progressPct > 0
      ? Math.min(95, coldStart.progressPct)
      : coldStart.attempt > 0
      ? Math.min(90, 20 + coldStart.attempt * 12)
      : 20;

  const elapsed = Number(coldStart.elapsedSeconds || 0);
  const maxWait = Number(coldStart.maxWaitSeconds || 90);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl bg-[#FAF6ED] border border-[#E8A33A]/50 p-4 shadow-sm space-y-2.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#E8A33A]/15 text-[#855206] flex items-center justify-center shrink-0">
            <ServerCrash className="w-5 h-5 animate-pulse" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[#24352D]">
              {isMarathi
                ? 'सर्व्हर सुरू होत आहे... कृपया थोडा वेळ थांबा.'
                : 'Starting server... Please wait.'}
            </p>
            <p className="text-xs font-medium text-[#556159] mt-0.5">
              {elapsed > 0
                ? isMarathi
                  ? `कृपया प्रतीक्षा करा… (${elapsed}s / ${maxWait}s)`
                  : `Please wait… (${elapsed}s / ${maxWait}s)`
                : t('common.coldStartDesc')}
            </p>
          </div>
        </div>
        {onManualRetry && (
          <button
            type="button"
            onClick={onManualRetry}
            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#205D48] text-white text-xs font-bold shrink-0 hover:bg-[#123F30] transition-colors cursor-pointer"
          >
            {t('common.retry')}
          </button>
        )}
      </div>
      <div className="w-full h-1.5 rounded-full bg-[#E8A33A]/20 overflow-hidden">
        <div
          className="h-full bg-[#205D48] rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

/**
 * Small inline stale-while-revalidate tag shown while cached dashboard data refreshes.
 */
export const DashboardUpdatingTag = ({ isUpdating = false }) => {
  if (!isUpdating) return null;
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="dashboard-updating-tag"
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
      <span>अपडेट होत आहे · Updating…</span>
    </span>
  );
};

/**
 * Non-blocking warning shown when background refresh fails while cached data is visible.
 */
export const CachedRefreshWarning = ({ message, onRetry, retrying = false, isMarathi = true }) => {
  if (!message) return null;
  return (
    <div
      role="alert"
      data-testid="cached-refresh-warning"
      className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900"
    >
      <span className="font-semibold">
        {isMarathi
          ? `ताजी माहिती मिळू शकली नाही (जतन केलेली माहिती दाखवत आहे): ${message}`
          : `Could not refresh live data (showing cached data): ${message}`}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px] disabled:opacity-60 cursor-pointer"
        >
          {isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}
        </button>
      )}
    </div>
  );
};
