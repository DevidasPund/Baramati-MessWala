import React, { useState } from 'react';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { usePwaInstall } from '../../context/PwaContext';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Reusable Install App button powered by the global beforeinstallprompt listener.
 * Automatically stays hidden when already installed, running natively in Capacitor,
 * or when the browser has not made an install prompt available.
 */
export const InstallAppButton = ({
  className = '',
  compact = false,
  labelMr = 'ॲप इन्स्टॉल करा',
  labelEn = 'Install App',
  onInstalled,
}) => {
  const { canInstall, isInstalled, isNative, triggerInstall } = usePwaInstall();
  const { isMarathi } = useLanguage();
  const [installing, setInstalling] = useState(false);

  if (!canInstall || isInstalled || isNative) {
    return null;
  }

  const handleClick = async () => {
    setInstalling(true);
    try {
      const { outcome } = await triggerInstall();
      if (outcome === 'accepted') {
        toast.success(
          isMarathi
            ? 'MessMate यशस्वीरित्या इन्स्टॉल झाले!'
            : 'MessMate app installed successfully!'
        );
        if (typeof onInstalled === 'function') {
          onInstalled();
        }
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={installing}
      className={
        className ||
        (compact
          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFC94A] hover:bg-[#f5be35] text-[#123F30] text-xs font-extrabold shadow-sm transition-colors disabled:opacity-60'
          : 'min-h-[48px] px-6 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60')
      }
    >
      <Download className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 text-[#FFC94A] shrink-0'} />
      <span>{isMarathi ? labelMr : labelEn}</span>
    </button>
  );
};
