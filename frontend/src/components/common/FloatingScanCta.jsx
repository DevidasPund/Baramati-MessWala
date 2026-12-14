import React from 'react';
import { Link } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useScrollDirectionVisibility } from '../../hooks/useScrollDirectionVisibility';

/**
 * Floating "Scan QR" CTA button for Admin home & authorized Staff pages.
 * Automatically stays clear of fixed mobile bottom navigation bars, hides while
 * scrolling down so content underneath remains unobstructed, and reappears on scroll up.
 */
export const FloatingScanCta = ({
  to = '/admin/qr-scanner',
  label,
  desktopBreakpoint = 'lg',
  scrollContainerRef = null,
}) => {
  const { t } = useLanguage();
  const isVisible = useScrollDirectionVisibility({ containerRef: scrollContainerRef });

  const bottomOffsetClasses =
    desktopBreakpoint === 'md'
      ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6'
      : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6';

  return (
    <Link
      to={to}
      aria-label={label || t('common.scanQr')}
      aria-hidden={!isVisible}
      tabIndex={isVisible ? 0 : -1}
      className={`fixed ${bottomOffsetClasses} right-4 z-30 min-h-[48px] px-4 py-3 rounded-2xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-sm shadow-lg shadow-[#123F30]/30 border border-[#FFC94A]/50 inline-flex items-center gap-2 transition-all duration-200 ease-out motion-reduce:transition-none active:scale-95 ${
        isVisible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-y-6 opacity-0 pointer-events-none'
      }`}
    >
      <span className="w-7 h-7 rounded-xl bg-[#FFC94A] text-[#123F30] flex items-center justify-center shrink-0">
        <QrCode className="w-4 h-4" />
      </span>
      <span>{label || t('common.scanQr')}</span>
    </Link>
  );
};
