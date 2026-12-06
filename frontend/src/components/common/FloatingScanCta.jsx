import React from 'react';
import { Link } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Floating "Scan QR" CTA button for Admin home & authorized Staff pages.
 * Positioned safely above the fixed mobile bottom navigation bar.
 */
export const FloatingScanCta = ({ to = '/admin/qr-scanner', label }) => {
  const { t } = useLanguage();
  return (
    <Link
      to={to}
      aria-label={label || t('common.scanQr')}
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 right-4 z-30 min-h-[48px] px-4 py-3 rounded-2xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-sm shadow-lg shadow-[#123F30]/30 border border-[#FFC94A]/50 inline-flex items-center gap-2 transition-transform active:scale-95"
    >
      <span className="w-7 h-7 rounded-xl bg-[#FFC94A] text-[#123F30] flex items-center justify-center shrink-0">
        <QrCode className="w-4 h-4" />
      </span>
      <span>{label || t('common.scanQr')}</span>
    </Link>
  );
};
