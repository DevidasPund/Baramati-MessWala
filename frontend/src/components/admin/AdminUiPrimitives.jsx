import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, AlertTriangle, Coffee, Utensils, Moon, CheckCircle2, CreditCard, Phone } from 'lucide-react';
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

export const StatCard = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'green',
  className = '',
}) => {
  const toneStyles = {
    green: 'bg-[#F0F6F2] text-[#1F5C3D]',
    amber: 'bg-[#F2B632]/20 text-[#1B2B22]',
    red: 'bg-[#B3261E]/10 text-[#B3261E]',
    neutral: 'bg-[#F6F4EE] text-[#1B2B22]',
  };
  const valueColor = tone === 'red' ? 'text-[#B3261E]' : 'text-[#1B2B22]';
  return (
    <div
      className={`rounded-2xl bg-white border border-[#EAE3D2] p-3.5 sm:p-4 shadow-2xs min-w-0 max-w-full flex flex-col justify-between gap-2 ${className}`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="text-xs font-bold text-[#5B6B61] leading-snug break-words min-w-0">
          {label}
        </span>
        {Icon && (
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${toneStyles[tone] || toneStyles.green}`}>
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className={`text-2xl font-black tracking-tight leading-tight break-words ${valueColor}`}>
          {value}
        </div>
        {sublabel && (
          <p className="text-[11px] font-medium text-[#5B6B61] mt-0.5 truncate">{sublabel}</p>
        )}
      </div>
    </div>
  );
};

export const PageHeader = ({ title, subtitle, actions, className = '' }) => (
  <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}>
    <div className="min-w-0">
      <h1 className="text-xl sm:text-2xl font-black text-[#1B2B22] tracking-tight truncate">
        {title}
      </h1>
      {subtitle && (
        <p className="text-xs font-medium text-[#5B6B61] mt-0.5 break-words">{subtitle}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const PaymentStatusChip = ({ status, className = '' }) => {
  const { isMarathi } = useLanguage();
  const s = String(status || '').toUpperCase();
  const map = {
    VERIFIED: {
      cls: 'bg-[#1F5C3D]/10 text-[#1F5C3D] border-[#1F5C3D]/30',
      label: isMarathi ? 'प्रमाणित' : 'Verified',
    },
    PAID: {
      cls: 'bg-[#1F5C3D]/10 text-[#1F5C3D] border-[#1F5C3D]/30',
      label: isMarathi ? 'भरलेले' : 'Paid',
    },
    PENDING: {
      cls: 'bg-[#F2B632]/20 text-[#855206] border-[#855206]/30',
      label: isMarathi ? 'पडताळणी बाकी' : 'Pending',
    },
    PARTIALLY_PAID: {
      cls: 'bg-[#F2B632]/20 text-[#855206] border-[#855206]/30',
      label: isMarathi ? 'अंशतः भरलेले' : 'Partial',
    },
    REJECTED: {
      cls: 'bg-[#B3261E]/10 text-[#B3261E] border-[#B3261E]/30',
      label: isMarathi ? 'नाकारलेले' : 'Rejected',
    },
    OVERDUE: {
      cls: 'bg-[#B3261E]/10 text-[#B3261E] border-[#B3261E]/30',
      label: isMarathi ? 'थकीत' : 'Overdue',
    },
  };
  const cfg = map[s] || {
    cls: 'bg-[#F6F4EE] text-[#1B2B22] border-[#EAE3D2]',
    label: status || '—',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${cfg.cls} ${className}`}>
      {cfg.label}
    </span>
  );
};

export const CustomerCard = ({
  name,
  customerCode,
  phone,
  planLabel,
  expiryLabel,
  pendingAmount = 0,
  onRecordPayment,
  whatsappHref,
  actions,
}) => {
  const { isMarathi } = useLanguage();
  const initial = String(name || 'M').trim().charAt(0).toUpperCase();
  return (
    <div className="rounded-2xl bg-white border border-[#EAE3D2] p-3.5 shadow-2xs space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1F5C3D] text-[#F2B632] flex items-center justify-center font-black text-sm shrink-0">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-[#1B2B22] truncate">{name}</div>
            <div className="text-[11px] font-mono font-semibold text-[#5B6B61] truncate">
              {customerCode} • {phone}
            </div>
          </div>
        </div>
        {Number(pendingAmount) > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[#B3261E]/10 text-[#B3261E] text-[11px] font-extrabold shrink-0">
            ₹{Number(pendingAmount).toLocaleString('en-IN')}
          </span>
        )}
      </div>
      {(planLabel || expiryLabel) && (
        <div className="text-xs text-[#5B6B61] flex items-center justify-between gap-2 bg-[#F6F4EE] px-3 py-2 rounded-xl">
          <span className="font-bold text-[#1B2B22] truncate">{planLabel || '—'}</span>
          {expiryLabel && <span className="text-[11px] shrink-0">{expiryLabel}</span>}
        </div>
      )}
      <div className="flex items-center gap-2">
        {onRecordPayment && (
          <button
            type="button"
            onClick={onRecordPayment}
            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#1F5C3D] hover:bg-[#123F30] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'पेमेंट' : 'Pay'}</span>
          </button>
        )}
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-[#25D366] text-[#1B2B22] text-xs font-extrabold inline-flex items-center justify-center gap-1"
            aria-label="WhatsApp"
          >
            <Phone className="w-3.5 h-3.5" />
          </a>
        )}
        {actions}
      </div>
    </div>
  );
};

export const BottomNav = ({ items = [], ariaLabel, className = '' }) => (
  <nav
    aria-label={ariaLabel}
    className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EAE3D2] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom,0px))] grid grid-cols-5 items-stretch ${className}`}
  >
    {items.map((item) => {
      const Icon = item.icon;
      return (
        <Link
          key={item.path}
          to={item.path}
          aria-current={item.active ? 'page' : undefined}
          className={`relative min-h-[48px] w-full flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-colors ${
            item.active
              ? 'bg-[#F0F6F2] text-[#1F5C3D] font-black'
              : 'text-[#5B6B61] hover:text-[#1F5C3D] font-semibold'
          }`}
        >
          {item.active && (
            <span className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#1F5C3D]" />
          )}
          <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={item.active ? 2.4 : 1.9} />
          <span className="text-xs leading-tight mt-0.5 whitespace-nowrap">{item.label}</span>
        </Link>
      );
    })}
  </nav>
);

export const ConfirmationOverlay = ({
  open,
  title,
  subtitle,
  success = true,
  onClose,
}) => {
  if (!open) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        className={`rounded-2xl max-w-xs w-full p-6 text-center space-y-2 border shadow-xl ${
          success
            ? 'bg-white border-[#1F5C3D]/30 text-[#1B2B22]'
            : 'bg-white border-[#B3261E]/30 text-[#B3261E]'
        }`}
      >
        <CheckCircle2
          className={`w-12 h-12 mx-auto ${success ? 'text-[#1F5C3D]' : 'text-[#B3261E]'}`}
        />
        <div className="text-base font-black">{title}</div>
        {subtitle && <p className="text-xs font-medium text-[#5B6B61]">{subtitle}</p>}
      </div>
    </div>
  );
};
