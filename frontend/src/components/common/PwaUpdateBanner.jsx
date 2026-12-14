import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { usePwaInstall } from '../../context/PwaContext';
import { useLanguage } from '../../context/LanguageContext';

export const PwaUpdateBanner = () => {
  const { updateAvailable, applyUpdate, dismissUpdate } = usePwaInstall();
  const { isMarathi } = useLanguage();

  if (!updateAvailable) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 rounded-2xl bg-[#123F30] text-white border border-[#2d7a5f] shadow-xl px-4 py-3 flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="text-xs font-extrabold text-[#FFC94A]">
          {isMarathi ? 'नवीन अपडेट उपलब्ध' : 'New Version Available'}
        </p>
        <p className="text-xs text-stone-200 leading-snug mt-0.5">
          {isMarathi
            ? 'ताजी आवृत्ती वापरण्यासाठी ॲप रीलोड करा.'
            : 'Reload to apply the latest MessMate updates.'}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={applyUpdate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFC94A] hover:bg-[#f5be35] text-[#123F30] text-xs font-extrabold transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{isMarathi ? 'रीलोड' : 'Update'}</span>
        </button>
        <button
          type="button"
          onClick={dismissUpdate}
          aria-label={isMarathi ? 'बंद करा' : 'Dismiss'}
          className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
