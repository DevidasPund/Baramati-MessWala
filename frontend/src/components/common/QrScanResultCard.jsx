import React from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Clock, Utensils, ShieldCheck, X, WifiOff } from 'lucide-react';

/**
 * High-contrast scan verification card shared by Admin and Staff QR scanners.
 * Renders distinct green confirmation cards vs red error/duplicate rejection cards.
 */
export const QrScanResultCard = ({ result, onDismiss }) => {
  if (!result) return null;

  if (result.status === 'queued' || result.queuedOffline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="relative p-5 rounded-2xl border-2 border-amber-400 bg-amber-50 text-amber-950 text-center space-y-3 shadow-sm animate-in fade-in duration-150"
      >
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="सूचना बंद करा"
            className="absolute top-3 right-3 p-1.5 rounded-lg text-amber-800 hover:bg-amber-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="w-12 h-12 rounded-2xl bg-amber-600 text-white flex items-center justify-center mx-auto shadow-md shadow-amber-600/20">
          <WifiOff className="w-6 h-6" />
        </div>

        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-black uppercase tracking-wider">
            ऑफलाइन रांगेत • सिंक बाकी (Queued Offline)
          </span>
          <h4 className="text-base font-black text-amber-950 mt-1">{result.customerName}</h4>
          {result.customerCode && (
            <p className="text-xs font-mono font-bold text-amber-900">{result.customerCode}</p>
          )}
        </div>

        <div className="p-3 bg-white/95 rounded-xl border border-amber-200 text-xs text-left space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <Utensils className="w-3.5 h-3.5 text-amber-700" />
              जेवण:
            </span>
            <strong className="text-slate-900">{result.mealLabel}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              स्कॅन वेळ:
            </span>
            <strong className="font-mono text-amber-950">{result.markedAt}</strong>
          </div>
        </div>

        <p className="text-xs font-bold text-amber-950">{result.message}</p>
      </div>
    );
  }

  if (result.status === 'success' || result.success) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="relative p-5 rounded-2xl border-2 border-emerald-400 bg-emerald-50 text-emerald-950 text-center space-y-3 shadow-sm animate-in fade-in duration-150"
      >
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="परिणाम बंद करा"
            className="absolute top-3 right-3 p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md shadow-emerald-600/20">
          <CheckCircle2 className="w-7 h-7" />
        </div>

        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-200/80 text-emerald-950 text-[10px] font-black uppercase tracking-wider">
            वैध • हजेरी नोंदवली (Success)
          </span>
          <h4 className="text-lg font-black text-emerald-950 mt-1">{result.customerName}</h4>
          {result.customerCode && (
            <p className="text-xs font-mono font-bold text-emerald-800">{result.customerCode}</p>
          )}
        </div>

        <div className="p-3 bg-white/95 rounded-xl border border-emerald-200 text-xs text-left space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              प्लॅन:
            </span>
            <strong className="text-slate-900 truncate">{result.planName}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
              <Utensils className="w-3.5 h-3.5 text-emerald-700" />
              जेवण:
            </span>
            <strong className="text-slate-900">{result.mealLabel}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              वेळ:
            </span>
            <strong className="font-mono text-emerald-900">{result.markedAt}</strong>
          </div>
        </div>

        <p className="text-xs font-extrabold text-emerald-900">{result.message}</p>
      </div>
    );
  }

  const isDuplicate = result.alreadyMarked || result.status === 'duplicate' || result.code === 'ALREADY_MARKED';

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="relative p-5 rounded-2xl border-2 border-rose-400 bg-rose-50 text-rose-950 text-center space-y-3 shadow-sm animate-in fade-in duration-150"
    >
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="सूचना बंद करा"
          className="absolute top-3 right-3 p-1.5 rounded-lg text-rose-700 hover:bg-rose-200/60 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center mx-auto shadow-md shadow-rose-600/20">
        {isDuplicate ? <AlertTriangle className="w-7 h-7" /> : <AlertCircle className="w-7 h-7" />}
      </div>

      <div className="space-y-1">
        <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-200/90 text-rose-950 text-[10px] font-black uppercase tracking-wider">
          {isDuplicate ? 'दुबार स्कॅन अवरोधित (Duplicate)' : 'हजेरी नाकारली (Rejected)'}
        </span>

        {result.duplicateBanner && (
          <div className="mt-1.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs sm:text-sm font-black tracking-wide inline-block shadow-2xs">
            {result.duplicateBanner}
          </div>
        )}

        {result.customerName && (
          <h4 className="text-base font-black text-rose-950 pt-1">
            {result.customerName}
            {result.customerCode ? (
              <span className="ml-1.5 text-xs font-mono font-bold text-rose-800">
                ({result.customerCode})
              </span>
            ) : null}
          </h4>
        )}
      </div>

      {(result.planName || result.mealLabel) && (result.customerName || isDuplicate) && (
        <div className="p-3 bg-white/95 rounded-xl border border-rose-200 text-xs text-left space-y-1">
          {result.planName && (
            <div className="flex items-center justify-between gap-2 text-slate-700">
              <span className="font-semibold text-slate-500">प्लॅन:</span>
              <strong className="text-slate-900 truncate">{result.planName}</strong>
            </div>
          )}
          {result.mealLabel && (
            <div className="flex items-center justify-between gap-2 text-slate-700">
              <span className="font-semibold text-slate-500">जेवण:</span>
              <strong className="text-slate-900">{result.mealLabel}</strong>
            </div>
          )}
          {result.markedAt && (
            <div className="flex items-center justify-between gap-2 text-rose-900">
              <span className="font-semibold text-rose-700">मूळ हजेरी वेळ:</span>
              <strong className="font-mono">{result.markedAt}</strong>
            </div>
          )}
        </div>
      )}

      <p className="text-xs sm:text-sm font-bold text-rose-900 leading-relaxed">{result.message}</p>
    </div>
  );
};
