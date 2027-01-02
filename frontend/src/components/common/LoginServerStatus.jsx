import React, { useEffect, useState } from 'react';
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  MessageCircle,
  Wifi,
} from 'lucide-react';
import { getWakeStatus } from '../../services/api';

/**
 * Single inline server-status component inside the login form.
 * Renders at most one mutually exclusive state:
 * - 'connecting': Initial connection attempt
 * - 'starting': Server is waking up (single 1s elapsed timer + subtle progress bar)
 * - 'connected': Server connected, submitting login
 * - 'timeout': 90s timeout / unreachable with Retry + optional WhatsApp help link
 */
export const LoginServerStatus = ({
  phase = 'idle', // 'idle' | 'connecting' | 'starting' | 'connected' | 'timeout'
  isMarathi = true,
  onRetry,
  retrying = false,
  whatsappHelpUrl = '',
}) => {
  const [wakeDetail, setWakeDetail] = useState(() => getWakeStatus());
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const handleWakeEvent = (e) => {
      if (e?.detail) {
        setWakeDetail(e.detail);
        if (typeof e.detail.elapsedSeconds === 'number') {
          setElapsedSec((prev) => Math.max(prev, e.detail.elapsedSeconds));
        }
      }
    };
    window.addEventListener('messmate:cold-start', handleWakeEvent);
    return () => window.removeEventListener('messmate:cold-start', handleWakeEvent);
  }, []);

  // Single 1-second timer only while connecting or starting
  useEffect(() => {
    if (phase !== 'connecting' && phase !== 'starting') {
      if (phase === 'idle') setElapsedSec(0);
      return undefined;
    }

    const startedAt = Date.now() - elapsedSec * 1000;
    const timerId = window.setInterval(() => {
      const next = Math.min(90, Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      setElapsedSec(next);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [phase]);

  if (phase === 'idle') return null;

  const effectivePhase =
    phase === 'connecting' && (wakeDetail.attempt >= 1 || elapsedSec >= 2)
      ? 'starting'
      : phase;

  const maxWait = Number(wakeDetail.maxWaitSeconds || 90);
  const progressPct =
    effectivePhase === 'connected'
      ? 100
      : effectivePhase === 'connecting'
      ? 15
      : Math.min(95, Math.max(20, Math.round((elapsedSec / maxWait) * 100)));

  if (effectivePhase === 'connected') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="login-server-status"
        data-status-phase="connected"
        className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-3 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200 font-bold"
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="min-w-0 break-words">
          {isMarathi
            ? 'सर्व्हर जोडला गेला. लॉगिन करत आहे...'
            : 'Server connected. Logging in...'}
        </span>
      </div>
    );
  }

  if (effectivePhase === 'timeout') {
    return (
      <div
        role="alert"
        aria-live="assertive"
        data-testid="login-server-status"
        data-status-phase="timeout"
        className="mb-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 p-3.5 space-y-2.5 text-xs text-red-800 dark:text-red-200"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <p className="font-bold leading-snug min-w-0 break-words">
            {isMarathi
              ? 'सर्व्हर सुरू होण्यासाठी जास्त वेळ लागत आहे.'
              : 'The server is taking longer than expected.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-1 disabled:opacity-60 cursor-pointer transition-colors"
            >
              {retrying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          )}

          {whatsappHelpUrl && (
            <a
              href={whatsappHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#281309] border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 hover:bg-red-100/60 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-1 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{isMarathi ? 'WhatsApp मदत' : 'WhatsApp Help'}</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  // 'connecting' or 'starting' (non-error amber/warm waiting state)
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="login-server-status"
      data-status-phase={effectivePhase}
      className="mb-4 rounded-xl bg-[#FAF6ED] dark:bg-[#2B140A] border border-[#E8A33A]/50 p-3.5 space-y-2 text-xs text-[#24352D] dark:text-amber-100"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          {effectivePhase === 'connecting' ? (
            <Wifi className="w-4 h-4 text-[#9B521F] dark:text-[#ffc933] animate-pulse shrink-0 mt-0.5" />
          ) : (
            <Loader2 className="w-4 h-4 text-[#9B521F] dark:text-[#ffc933] animate-spin shrink-0 mt-0.5" />
          )}
          <span className="font-bold leading-snug min-w-0 break-words">
            {effectivePhase === 'connecting'
              ? isMarathi
                ? 'सर्व्हरशी जोडत आहे...'
                : 'Connecting to server...'
              : isMarathi
              ? 'सर्व्हर सुरू होत आहे... कृपया प्रतीक्षा करा.'
              : 'Server is starting... Please wait.'}
          </span>
        </div>
        {effectivePhase === 'starting' && (
          <span
            data-testid="login-status-elapsed"
            className="text-[11px] font-bold tabular-nums text-[#855206] dark:text-amber-300 shrink-0"
          >
            {elapsedSec}s / {maxWait}s
          </span>
        )}
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPct}
        className="w-full h-1.5 rounded-full bg-[#E8A33A]/20 overflow-hidden"
      >
        <div
          className="h-full bg-[#205D48] dark:bg-[#ffc933] rounded-full transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
};
