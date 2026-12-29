import React, { useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Scan,
  CalendarCheck,
  Search,
  LogOut,
  Globe,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { FloatingScanCta } from '../components/common/FloatingScanCta';
import { ConfirmDialog } from '../components/admin/AdminUiPrimitives';

export const StaffLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t, isMarathi, toggleLang } = useLanguage();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const staff = user?.staff;

  const handleLogoutConfirm = () => {
    setLogoutConfirmOpen(false);
    logout();
    toast.success(t('common.logoutSuccess'));
    navigate('/login', { replace: true });
  };

  const navLinks = [
    { name: t('staff.dashboard'), path: '/staff/dashboard', icon: LayoutDashboard },
    { name: t('staff.quickEntry'), path: '/admin/quick-entry', icon: Zap },
    { name: t('staff.qrScanner'), path: '/staff/qr-scanner', icon: Scan },
    { name: t('staff.todayScans'), path: '/staff/attendance', icon: CalendarCheck },
    { name: t('staff.customerSearch'), path: '/staff/search', icon: Search },
  ];

  const showFloatingScan = location.pathname !== '/staff/qr-scanner';

  return (
    <div className="min-h-screen bg-[#F4F6F1] text-[#24352D] flex flex-col overflow-x-hidden">
      {/* Header */}
      <header className="bg-[#205D48] text-white border-b border-[#123F30] sticky top-0 z-40 shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link to="/staff/dashboard" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/icon-192x192.png"
              alt={isMarathi ? 'बारामती मेसवाला लोगो' : 'Baramati Messwala Logo'}
              className="w-9 h-9 rounded-xl object-cover shadow-xs shrink-0 border border-[#FFC94A]/40"
            />
            <div className="min-w-0">
              <div className="font-extrabold text-sm leading-tight truncate">
                {t('brand.shortName')}
              </div>
              <div className="text-[11px] text-[#FAF6ED]/90 font-bold truncate">
                {t('brand.staffSubtitle')}
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="text-right hidden sm:block mr-1">
              <div className="text-xs font-bold text-white">{staff?.name || (isMarathi ? 'स्टाफ' : 'Staff Member')}</div>
              <div className="text-[10px] font-mono text-[#FAF6ED]/75 font-bold">{staff?.staffCode || 'STAFF'}</div>
            </div>

            <button
              type="button"
              onClick={toggleLang}
              aria-label="Switch language"
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-[#FAF6ED] hover:bg-white text-[#123F30] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#205D48] shrink-0" />
              <span>{isMarathi ? 'मराठी' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              title={t('common.logout')}
              aria-label={t('common.logout')}
              className="min-h-[44px] min-w-[44px] p-2 text-white bg-[#123F30]/60 hover:bg-[#C2352E] rounded-xl transition-colors cursor-pointer flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop secondary nav */}
        <div className="hidden md:block border-t border-white/10 bg-[#123F30]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center gap-2 py-2">
            {navLinks.map((item) => {
              const isActive = location.pathname === item.path;
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all min-h-[38px] ${
                    isActive
                      ? 'bg-[#FAF6ED] text-[#123F30] shadow-xs'
                      : 'text-[#FAF6ED]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 max-w-5xl mx-auto w-full min-w-0 p-3 sm:p-6 ${
          showFloatingScan
            ? 'pb-[calc(8.75rem+env(safe-area-inset-bottom,0px))] md:pb-24'
            : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-8'
        }`}
      >
        <Outlet />
      </main>

      {showFloatingScan && (
        <FloatingScanCta to="/staff/qr-scanner" desktopBreakpoint="md" />
      )}

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="Staff bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#EAE3D2] shadow-lg px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] grid grid-cols-5 items-stretch min-h-[4rem]"
      >
        {navLinks.map((item) => {
          const isActive = location.pathname === item.path;
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`relative min-h-[44px] flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-colors ${
                isActive ? 'text-[#205D48] font-extrabold' : 'text-[#556159] font-semibold'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 w-7 h-0.5 rounded-b-full bg-[#205D48]" />
              )}
              <Icon className="w-5 h-5" />
              <span className="text-xs mt-0.5 whitespace-nowrap truncate max-w-full">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <ConfirmDialog
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogoutConfirm}
        danger
        title={isMarathi ? 'लॉगआउटची खात्री करा' : 'Confirm Logout'}
        message={
          isMarathi
            ? 'तुम्हाला स्टाफ पोर्टलमधून खरोखर बाहेर पडायचे आहे का?'
            : 'Are you sure you want to sign out of the staff portal?'
        }
        confirmLabel={isMarathi ? 'होय, लॉगआउट करा' : 'Yes, Logout'}
        cancelLabel={isMarathi ? 'रद्द करा' : 'Cancel'}
      />
    </div>
  );
};
