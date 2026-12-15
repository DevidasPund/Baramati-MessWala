import React, { useEffect } from 'react';
import { Search, X, AlertTriangle, Coffee, Utensils, Moon } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const SearchBar = ({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className = '',
}) => (
  <div className={`relative flex-1 min-w-0 ${className}`}>
    <Search className="w-4 h-4 text-[#556159] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel || placeholder}
      className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl text-xs sm:text-sm font-medium text-[#24352D] placeholder:text-[#556159] focus:outline-none focus:ring-2 focus:ring-[#205D48]/30 focus:border-[#205D48]"
    />
  </div>
);

export const FilterChips = ({ options = [], value, onChange, className = '' }) => (
  <div className={`flex flex-wrap items-center gap-1.5 ${className}`} role="group">
    {options.map((opt) => {
      const active = opt.id === value;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          aria-pressed={active}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
            active
              ? 'bg-[#205D48] text-white border-[#205D48] shadow-2xs'
              : 'bg-white text-[#24352D] border-[#EAE3D2] hover:bg-[#FAF6ED]'
          }`}
        >
          <span>{opt.label}</span>
          {opt.count !== undefined && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                active ? 'bg-white/20 text-white' : 'bg-[#F0F6F2] text-[#205D48]'
              }`}
            >
              {opt.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const MealSwitch = ({ value, onChange, className = '' }) => {
  const { isMarathi } = useLanguage();
  const meals = [
    { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast', Icon: Coffee },
    { id: 'LUNCH', label: isMarathi ? 'दुपार' : 'Lunch', Icon: Utensils },
    { id: 'DINNER', label: isMarathi ? 'रात्र' : 'Dinner', Icon: Moon },
  ];

  return (
    <div
      role="tablist"
      aria-label={isMarathi ? 'जेवणाचा प्रकार निवडा' : 'Select meal type'}
      className={`grid grid-cols-3 gap-1.5 bg-[#FAF6ED] p-1 rounded-2xl border border-[#EAE3D2] ${className}`}
    >
      {meals.map(({ id, label, Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              active
                ? 'bg-[#205D48] text-white shadow-xs'
                : 'text-[#556159] hover:text-[#24352D]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};

export const Modal = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`bg-white rounded-2xl ${maxWidth} w-full p-5 sm:p-6 border border-[#EAE3D2] shadow-xl max-h-[90vh] overflow-y-auto space-y-4`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAE3D2]">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-[#123F30] truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#556159] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] hover:bg-[#EAE3D2] text-[#24352D] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ConfirmDialog = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  loading = false,
}) => {
  const { isMarathi } = useLanguage();
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-[#24352D]">
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${danger ? 'text-[#B8322C]' : 'text-[#855206]'}`}
          />
          <p className="leading-relaxed">{message}</p>
        </div>
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F6F1] hover:bg-[#EAE3D2] text-[#24352D] text-xs font-bold cursor-pointer"
          >
            {cancelLabel || (isMarathi ? 'रद्द करा' : 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 min-h-[44px] px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 ${
              danger ? 'bg-[#C2352E] hover:bg-[#A12721]' : 'bg-[#205D48] hover:bg-[#123F30]'
            }`}
          >
            {confirmLabel || (isMarathi ? 'निश्चित करा' : 'Confirm')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
