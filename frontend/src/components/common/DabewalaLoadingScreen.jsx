import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { checkServerHealth } from '../../services/api';

/**
 * DabewalaLoadingScreen
 * Traditional Indian Mess Branding Loading Screen
 *
 * Brand: MessMate – Baramati Messwala (बारामती मेसवाला)
 * Colors: Primary green (#205D48), Dark green (#123F30), Cream (#FAF6ED), Accent yellow (#FFC94A)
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
    const result = await checkServerHealth({ timeoutMs: 20000 });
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
      result.isTimeout || result.isRateLimited || result.isWakingUp
        ? isMarathi
          ? 'सर्व्हर अजूनही सुरू होत आहे किंवा तात्पुरता व्यस्त आहे. कृपया काही सेकंदांनी पुन्हा प्रयत्न करा.'
          : 'Server is still waking up or temporarily busy. Please wait a few seconds and retry.'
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
        background: 'radial-gradient(ellipse at 50% 30%, #205D48 0%, #123F30 60%, #0A251C 100%)',
      }}
    >
      {/* Background warm lighting / radial glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#FFC94A]/15 blur-3xl pointer-events-none" />

      {/* Brand Header & Logo Emblem */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm px-4">
        {/* Brand Emblem */}
        <div className="relative mb-3">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#FAF6ED] border-[3.5px] border-[#FFC94A] shadow-2xl shadow-black/50 flex items-center justify-center overflow-hidden transition-transform transform">
            <img
              src="/icons/icon-192x192.png"
              alt={isMarathi ? 'बारामती मेसवाला लोगो' : 'Baramati Messwala Logo'}
              className="w-full h-full object-cover"
            />
          </div>
          {/* Subtle warm halo */}
          <div className="absolute -inset-1 rounded-full border border-[#FFC94A]/40 pointer-events-none" />
        </div>

        {/* Product Name */}
        <h1 className="text-4xl sm:text-5xl font-black text-white tracking-wide drop-shadow-md leading-none mt-1 font-sans">
          MessMate
        </h1>

        {/* Business Name */}
        <p className="text-base sm:text-lg font-bold text-[#FFC94A] mt-1.5">
          {isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
        </p>

        {/* Tagline */}
        <p className="text-xs sm:text-sm font-semibold text-[#FAF6ED]/90 italic mt-0.5">
          {isMarathi ? '"स्वच्छ, ताजे आणि घरगुती जेवण"' : '"Fresh, Hygienic & Homestyle Meals"'}
        </p>

        {/* Circular Loading Indicator */}
        <div className="mt-8 relative flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-3 border-[#FFC94A]/25 border-t-[#FFC94A] animate-spin" />
        </div>

        {/* Progress Bar with Yellow Highlight */}
        <div className="w-56 sm:w-64 h-1.5 bg-black/35 rounded-full overflow-hidden mt-4 border border-[#FFC94A]/30 shadow-inner">
          <div className="h-full bg-gradient-to-r from-[#205D48] via-[#FFC94A] to-[#FFC94A] animate-pulse w-3/4 rounded-full" />
        </div>

        {/* Loading Message */}
        <div className="mt-4 text-center space-y-2">
          <p className="text-xs sm:text-sm font-medium text-[#FAF6ED]/90 leading-relaxed whitespace-pre-line">
            {resolvedMessage}
          </p>
          {healthStatus && (
            <p className="text-xs font-bold text-[#FFC94A] bg-black/30 rounded-xl px-3 py-1.5 border border-[#FFC94A]/30">
              {healthStatus}
            </p>
          )}
          {showRetry && (
            <button
              type="button"
              onClick={handleRetryClick}
              disabled={retrying}
              className="mt-2 inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#FFC94A] text-[#123F30] text-xs font-extrabold shadow-md hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle Footer */}
      <div className="absolute bottom-4 text-center text-[10px] text-[#FAF6ED]/60 font-normal">
        {isMarathi ? 'MessMate • बारामती मेसवाला' : 'MessMate • Baramati Messwala'}
      </div>
    </div>
  );
};

export default DabewalaLoadingScreen;
