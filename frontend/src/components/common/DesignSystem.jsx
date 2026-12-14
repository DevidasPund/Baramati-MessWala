import React from 'react';

/**
 * Shared MessMate Design System Primitives
 * Palette: Primary #205D48, Deep #123F30, Cream #FAF6ED, Canvas #F4F6F1, Text #24352D / #556159
 */

export const SurfaceCard = ({ children, className = '', padding = 'p-4 sm:p-5' }) => (
  <div
    className={`rounded-2xl bg-white border border-[#EAE3D2] shadow-xs min-w-0 max-w-full ${padding} ${className}`}
  >
    {children}
  </div>
);

export const HeroCard = ({ children, className = '' }) => (
  <section
    className={`rounded-2xl bg-gradient-to-br from-[#205D48] to-[#123F30] text-white p-5 sm:p-6 shadow-md min-w-0 max-w-full ${className}`}
  >
    {children}
  </section>
);

export const StatTile = ({
  label,
  value,
  sublabel,
  icon: Icon,
  iconTone = 'bg-[#FAF6ED] text-[#205D48]',
  valueTone = 'text-[#24352D]',
  className = '',
}) => (
  <div
    className={`rounded-2xl bg-white border border-[#EAE3D2] p-3.5 sm:p-4 shadow-xs min-w-0 max-w-full flex flex-col justify-between gap-2 ${className}`}
  >
    <div className="flex items-start justify-between gap-2 min-w-0">
      <span className="text-[11px] sm:text-xs font-bold text-[#556159] leading-snug break-words min-w-0">
        {label}
      </span>
      {Icon && (
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}>
          <Icon className="w-4 h-4" />
        </span>
      )}
    </div>
    <div className="min-w-0">
      <div className={`text-xl sm:text-2xl font-extrabold tracking-tight leading-tight break-words ${valueTone}`}>
        {value}
      </div>
      {sublabel && <p className="text-[10px] sm:text-[11px] font-medium text-[#556159] mt-0.5 truncate">{sublabel}</p>}
    </div>
  </div>
);

const BUTTON_VARIANTS = {
  primary: 'bg-[#205D48] hover:bg-[#123F30] text-white shadow-xs',
  secondary: 'bg-[#FAF6ED] hover:bg-[#F4F6F1] text-[#205D48] border border-[#EAE3D2]',
  accent: 'bg-[#FFC94A] hover:bg-[#f5bc38] text-[#123F30] shadow-xs',
  danger: 'bg-[#C2352E] hover:bg-[#A62822] text-white shadow-xs',
  ghost: 'bg-transparent hover:bg-[#F4F6F1] text-[#24352D]',
};

export const ActionButton = ({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) => (
  <button
    type={type}
    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed ${
      BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary
    } ${className}`}
    {...props}
  >
    {children}
  </button>
);

const BADGE_VARIANTS = {
  success: 'bg-[#21865B]/12 text-[#1A6B48] border-[#1A6B48]/30',
  warning: 'bg-[#E8A33A]/15 text-[#855206] border-[#855206]/35',
  danger: 'bg-[#C2352E]/12 text-[#B8322C] border-[#B8322C]/30',
  neutral: 'bg-[#FAF6ED] text-[#205D48] border-[#EAE3D2]',
};

export const StatusBadge = ({ children, variant = 'neutral', className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
      BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral
    } ${className}`}
  >
    {children}
  </span>
);
