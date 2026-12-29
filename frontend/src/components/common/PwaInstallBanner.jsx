import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Smartphone, Download, Share, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { usePwaInstall } from '../../context/PwaContext';

export const PwaInstallBanner = () => {
  const { isMarathi } = useLanguage();
  const { canInstall, isInstalled, isNative, platform, triggerInstall } = usePwaInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem('messmate_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled || isNative || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('messmate_install_banner_dismissed', '1');
      }
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div
      role="region"
      aria-label={isMarathi ? 'बारामती मेसवाला ॲप इन्स्टॉल करा' : 'Install Baramati Messwala App'}
      className="bg-[#1F5C3D] text-white border-b border-[#16452D] px-3 sm:px-6 py-2.5"
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icons/icon-192x192.png"
            alt="Baramati Messwala"
            className="w-8 h-8 rounded-lg bg-white p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold leading-tight truncate">
              {isMarathi ? 'बारामती मेसवाला ॲप इन्स्टॉल करा' : 'Install Baramati Messwala App'}
            </div>
            <div className="text-[11px] text-emerald-100 leading-snug">
              {platform === 'ios-safari' ? (
                <span className="inline-flex items-center gap-1">
                  <Share className="w-3 h-3 inline shrink-0" />
                  <span>
                    {isMarathi
                      ? 'Safari → Share → Add to Home Screen वर टॅप करा'
                      : 'Safari → Share → Add to Home Screen'}
                  </span>
                </span>
              ) : isMarathi ? (
                'एक-टॅप प्रवेशासाठी होम स्क्रीनवर जोडा'
              ) : (
                'Add to your mobile home screen for instant access'
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canInstall ? (
            <button
              type="button"
              onClick={triggerInstall}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F2B632] hover:bg-[#e5a820] text-[#123F30] text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'ॲप इन्स्टॉल करा' : 'Install App'}</span>
            </button>
          ) : (
            <Link
              to="/download"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'कसे इन्स्टॉल करावे' : 'How to Install'}</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isMarathi ? 'बंद करा' : 'Dismiss'}
            className="p-1 rounded-lg text-emerald-100 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
