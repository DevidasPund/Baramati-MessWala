import React from 'react';
import { Wifi, WifiOff, RefreshCw, CheckCircle2, AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

export const OfflineQueueStatusBanner = ({
  isOnline,
  syncing,
  snapshot,
  syncStats,
  storageError,
  onSyncNow,
  onRetryFailed,
  onDismissFailed,
  compact = false,
}) => {
  const pendingCount = snapshot?.pendingCount || 0;
  const retryableCount = snapshot?.retryableCount || 0;
  const permanentFailedCount = snapshot?.permanentFailedCount || 0;
  const failedItems = (snapshot?.items || []).filter(
    (item) =>
      item.status === 'FAILED_RETRYABLE' ||
      item.status === 'FAILED_PERMANENT' ||
      item.status === 'AUTH_PAUSED'
  );

  const hasSyncActivity =
    !isOnline ||
    syncing ||
    pendingCount > 0 ||
    failedItems.length > 0 ||
    Boolean(storageError) ||
    syncStats?.syncedCount > 0 ||
    syncStats?.alreadyRecordedCount > 0;

  if (!hasSyncActivity) {
    return (
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
        <span className="inline-flex items-center gap-1.5">
          <Wifi className="w-3.5 h-3.5 text-emerald-700" />
          <span>ऑनलाइन मोड (Online) • थेट सर्व्हर पडताळणी सुरू</span>
        </span>
        <span className="text-[11px] font-semibold text-emerald-800">रांग रिकामी (0 प्रलंबित)</span>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Offline attendance queue status"
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 text-xs ${
        !isOnline
          ? 'bg-amber-50 border-amber-300 text-amber-950'
          : failedItems.length > 0 || storageError
          ? 'bg-rose-50 border-rose-300 text-rose-950'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          {!isOnline ? (
            <WifiOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          ) : syncing ? (
            <RefreshCw className="w-5 h-5 text-[#205D48] animate-spin shrink-0 mt-0.5" />
          ) : (
            <Wifi className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          )}

          <div className="space-y-0.5">
            <div className="font-extrabold flex flex-wrap items-center gap-2">
              <span>
                {!isOnline
                  ? 'ऑफलाइन मोड सुरू (Offline Mode)'
                  : syncing
                  ? 'ऑफलाइन हजेरी सिंक होत आहे... (Syncing)'
                  : 'ऑफलाइन रांग स्थिती (Offline Queue)'}
              </span>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[11px] font-black">
                  {pendingCount} प्रलंबित (Pending)
                </span>
              )}
            </div>
            <p className="text-[11px] font-medium text-slate-700">
              {!isOnline
                ? 'वैध QR स्कॅन ब्राउझरमध्ये सुरक्षित साठवले जातील आणि इंटरनेट आल्यावर सिंक होतील.'
                : 'सिंक पूर्ण झाल्यानंतरच सर्व्हरवरून हजेरी निश्चित होते.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => onSyncNow?.({ forceRetry: false })}
              disabled={syncing || !isOnline}
              className="px-3.5 py-2 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-xl text-xs disabled:opacity-60 flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'सिंक होत आहे...' : 'आताच सिंक करा (Sync Now)'}</span>
            </button>
          )}

          {retryableCount > 0 && isOnline && !syncing && (
            <button
              type="button"
              onClick={onRetryFailed}
              className="px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>पुन्हा प्रयत्न करा ({retryableCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Sync Counters */}
      <div className={`grid ${compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'} gap-2 text-[11px]`}>
        <div className="px-2.5 py-1.5 rounded-xl bg-white/90 border border-slate-200 flex items-center justify-between">
          <span className="font-semibold text-slate-700">प्रलंबित:</span>
          <strong className="font-mono text-amber-900">{pendingCount}</strong>
        </div>
        <div className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
          <span className="font-semibold text-emerald-900 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> सिंक:
          </span>
          <strong className="font-mono text-emerald-950">{syncStats?.syncedCount || 0}</strong>
        </div>
        <div className="px-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between">
          <span className="font-semibold text-slate-800">आधीच नोंदवले:</span>
          <strong className="font-mono text-slate-950">{syncStats?.alreadyRecordedCount || 0}</strong>
        </div>
        <div className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
          <span className="font-semibold text-rose-900 inline-flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> अयशस्वी:
          </span>
          <strong className="font-mono text-rose-950">{failedItems.length}</strong>
        </div>
      </div>

      {storageError && (
        <div className="p-2.5 rounded-xl bg-rose-100 border border-rose-300 text-rose-950 text-[11px] font-bold">
          स्टोरेज चेतावणी: {storageError}
        </div>
      )}

      {syncStats?.authExpired && (
        <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
          आपले लॉगिन सत्र कालबाह्य झाले आहे. कृपया पुन्हा लॉगिन केल्यावर सिंक सुरू करा.
        </div>
      )}

      {failedItems.length > 0 && (
        <div className="p-2.5 rounded-xl bg-white border border-rose-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-rose-900">
              लक्ष देणे आवश्यक नोंदी ({failedItems.length})
            </span>
            {permanentFailedCount > 0 && onDismissFailed && (
              <button
                type="button"
                onClick={onDismissFailed}
                className="text-[11px] font-bold text-rose-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>अयशस्वी यादी साफ करा</span>
              </button>
            )}
          </div>
          <ul className="space-y-1 max-h-28 overflow-y-auto text-[11px] text-slate-800">
            {failedItems.slice(0, 5).map((item) => (
              <li key={item.idempotencyKey} className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1">
                <span className="truncate font-medium">
                  {item.mealType} • {item.customerCode || item.subjectType} — {item.lastErrorMessage || item.lastErrorCategory}
                </span>
                <span className="font-mono text-[10px] font-bold text-rose-800 shrink-0">
                  {item.status === 'FAILED_RETRYABLE' ? `Retry ${item.retryCount}/5` : item.lastErrorCategory}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
