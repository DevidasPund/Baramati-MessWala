import React, { useEffect, useState } from 'react';
import { UtensilsCrossed, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { checkServerHealth } from '../../services/api';

/**
 * DabewalaLoadingScreen
 * Traditional Indian Mess Branding Loading Screen
 *
 * Brand: डबेवाला – बारामतीचा डबेवाला
 * Colors: Dark brown (#2B1208), Coffee brown (#6A3216), Golden yellow (#FFC533), Red accent (#D70D2E)
 * Features: Circular logo badge, branch badge, circular loading spinner, yellow progress bar, Marathi loading message.
 */
export const DabewalaLoadingScreen = ({ message, onRetry }) => {
  const { isMarathi } = useLanguage();
  const [isSlow, setIsSlow] = useState(false);
  const [showRetry, setShowRetry] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [healthStatus, setHealthStatus] = useState('');

  useEffect(() => {
    const slowTimer = setTimeout(() => setIsSlow(true), 3500);
    const retryTimer = setTimeout(() => setShowRetry(true), 12000);
    const handleColdStart = (e) => {
      if (e.detail?.active) setIsSlow(true);
    };
    window.addEventListener('messmate:cold-start', handleColdStart);
    return () => {
      clearTimeout(slowTimer);
      clearTimeout(retryTimer);
      window.removeEventListener('messmate:cold-start', handleColdStart);
    };
  }, []);

  const handleRetryClick = async () => {
    setRetrying(true);
    setHealthStatus('');
    const result = await checkServerHealth({ timeoutMs: 12000 });
    setRetrying(false);
    if (result.ok) {
      if (typeof onRetry === 'function') {
        onRetry();
      } else {
        window.location.reload();
      }
      return;
    }
    setHealthStatus(
      result.isTimeout
        ? isMarathi
          ? 'सर्व्हर अजूनही सुरू होत आहे (Timeout). कृपया पुन्हा प्रयत्न करा.'
          : 'Server is still waking up (timeout). Please retry.'
        : isMarathi
        ? 'सर्व्हरशी संपर्क होऊ शकला नाही. कृपया कनेक्शन तपासा.'
        : 'Unable to reach server. Please check your connection.'
    );
  };

  const resolvedMessage =
    message ||
    (isSlow
      ? isMarathi
        ? 'सर्व्हर सुरू होत आहे, कृपया थोडा वेळ थांबा…'
        : 'Server is waking up. Please wait...'
      : isMarathi
      ? 'मेस सर्व्हर सुरू होत आहे, कृपया काही सेकंद थांबा...'
      : 'Connecting to MessMate server, please wait...');
  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center p-4 relative overflow-hidden font-marathi select-none"
      style={{
        background: 'radial-gradient(ellipse at 50% 30%, #6A3216 0%, #2B1208 60%, #150602 100%)',
      }}
    >
      {/* Background warm lighting / radial glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#FFC533]/15 blur-3xl pointer-events-none" />

      {/* Brand Header & Logo Emblem */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm px-4">
        {/* Yellow Circular Logo Badge with Red Border */}
        <div className="relative mb-3">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#FFC533] border-[3.5px] border-[#D70D2E] shadow-2xl shadow-black/60 flex items-center justify-center transition-transform transform">
            <UtensilsCrossed className="w-10 h-10 sm:w-12 sm:h-12 text-[#D70D2E]" strokeWidth={2.5} />
          </div>
          {/* Subtle warm halo */}
          <div className="absolute -inset-1 rounded-full border border-[#FFC533]/40 pointer-events-none" />
        </div>

        {/* Business Name */}
        <h1 className="text-4xl sm:text-5xl font-black text-white tracking-wide drop-shadow-md leading-none mt-1">
          डबेवाला
        </h1>

        {/* Subtitle */}
        <p className="text-base sm:text-lg font-bold text-amber-200 mt-1">
          बारामतीचा डबेवाला
        </p>

        {/* Tagline */}
        <p className="text-xs sm:text-sm font-semibold text-[#FFC533] italic mt-0.5">
          "मोजकेच पण, चांगले जेवण..."
        </p>

        {/* Small Branch Badge */}
        <div className="mt-2 inline-flex items-center px-3 py-0.5 rounded-full text-[11px] font-extrabold bg-[#D70D2E] text-white border border-[#FFC533]/50 shadow-md">
          शाखा नं. ११
        </div>

        {/* Circular Loading Indicator */}
        <div className="mt-8 relative flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-3 border-[#FFC533]/25 border-t-[#FFC533] animate-spin" />
        </div>

        {/* Progress Bar with Yellow Highlight */}
        <div className="w-56 sm:w-64 h-1.5 bg-black/40 rounded-full overflow-hidden mt-4 border border-[#FFC533]/30 shadow-inner">
          <div className="h-full bg-gradient-to-r from-[#D70D2E] via-[#FFC533] to-[#FFC533] animate-pulse w-3/4 rounded-full" />
        </div>

        {/* Loading Message */}
        <div className="mt-4 text-center space-y-2">
          <p className="text-xs sm:text-sm font-medium text-amber-100/90 leading-relaxed whitespace-pre-line">
            {resolvedMessage}
          </p>
          {healthStatus && (
            <p className="text-xs font-bold text-amber-200 bg-black/30 rounded-xl px-3 py-1.5 border border-amber-300/30">
              {healthStatus}
            </p>
          )}
          {showRetry && (
            <button
              type="button"
              onClick={handleRetryClick}
              disabled={retrying}
              className="mt-2 inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#FFC533] text-[#2B1208] text-xs font-extrabold shadow-md hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle Footer Studio Credit */}
      <div className="absolute bottom-4 text-center text-[10px] text-amber-200/40 font-normal">
        शाखा नं. ११ | बारामती • Poster: Gaurav GFX Studio
      </div>
    </div>
  );
};

export default DabewalaLoadingScreen;
