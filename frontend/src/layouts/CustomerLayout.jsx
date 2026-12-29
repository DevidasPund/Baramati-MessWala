import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  QrCode,
  CalendarCheck,
  Receipt,
  UtensilsCrossed,
  LogOut,
  ShieldCheck,
  Bell,
  Globe,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export const CustomerLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toggleLang, t, isMarathi } = useLanguage();
  const customer = user?.customer;

  const [unreadCount, setUnreadCount] = useState(0);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchUnread = async () => {
      try {
        const res = await api.get('/notifications', { params: { isRead: false, limit: 1 } });
        if (!mounted) return;
        const count = res?.data?.pagination?.total ?? res?.data?.notifications?.length ?? 0;
        setUnreadCount(Number(count) || 0);
      } catch {
        // Ignore silent notification polling errors
      }
    };
    fetchUnread();
    return () => {
      mounted = false;
    };
  }, [location.pathname]);

  const handleLogoutConfirm = () => {
    setLogoutConfirmOpen(false);
    logout();
    toast.success(t('common.logoutSuccess'));
    navigate('/login', { replace: true });
  };

  // Primary Customer Portal links (Desktop nav includes Attendance)
  const desktopNavLinks = [
    { label: t('customer.nav.home'), path: '/customer/dashboard', icon: LayoutDashboard },
    { label: isMarathi ? 'मेनू' : 'Menu', path: '/customer/menu', icon: UtensilsCrossed },
    { label: isMarathi ? 'हजेरी' : 'Attendance', path: '/customer/attendance', icon: CalendarCheck },
    { label: t('customer.nav.payments'), path: '/customer/bills', icon: Receipt },
    { label: t('customer.nav.myQr'), path: '/customer/my-qr', icon: QrCode },
    { label: t('customer.nav.security'), path: '/customer/security', icon: ShieldCheck },
    { label: t('customer.nav.profile'), path: '/customer/profile', icon: User },
  ];

  // Mobile 4-tab bottom navigation (Reference Screen): Home | Menu | Payments | Profile
  const bottomNavLinks = [
    { label: t('customer.nav.home'), path: '/customer/dashboard', icon: LayoutDashboard },
    { label: isMarathi ? 'मेनू' : 'Menu', path: '/customer/menu', icon: UtensilsCrossed },
    { label: isMarathi ? 'पेमेंट' : 'Payments', path: '/customer/bills', icon: Receipt },
    { label: t('customer.nav.profile'), path: '/customer/profile', icon: User },
  ];

  const isDashboardPage = location.pathname === '/customer/dashboard';
  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div className={`min-h-screen ${isDashboardPage ? 'bg-[#F3F4F6]' : 'bg-[#F6F4EE]'} text-[#25352D] flex flex-col pb-24 md:pb-8 overflow-x-hidden`}>
      {/* Compact Branded Header (omitted on /customer/dashboard which renders its own blue account header) */}
      {!isDashboardPage && (
        <header className="bg-[#1F5C3D] text-white sticky top-0 z-40 shadow-sm border-b border-[#17482f]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link to="/customer/dashboard" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/icon-192x192.png"
              alt={isMarathi ? 'बारामती मेसवाला लोगो' : 'Baramati Messwala Logo'}
              className="w-9 h-9 rounded-xl object-cover shadow-xs shrink-0 border border-[#FFC94A]/40"
            />
            <div className="min-w-0">
              <div className="font-extrabold text-sm sm:text-base leading-tight truncate">
                {t('brand.name')}
              </div>
              <div className="text-[11px] font-medium text-[#FAF6ED]/90 truncate">
                {t('brand.customerSubtitle')}
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {customer?.name && (
              <Link
                to="/customer/profile"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#123F30]/60 hover:bg-[#123F30] text-xs font-bold text-[#FAF6ED] min-h-[40px] max-w-[170px]"
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{customer.name}</span>
              </Link>
            )}

            <Link
              to="/customer/notifications"
              aria-label={t('customer.nav.notifications')}
              className="relative min-w-[44px] min-h-[44px] rounded-xl bg-[#123F30]/50 hover:bg-[#123F30] flex items-center justify-center transition-colors"
            >
              <Bell className="w-4 h-4 text-[#FAF6ED]" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C2352E] text-white text-[10px] font-extrabold flex items-center justify-center leading-none border border-[#205D48]">
                  {badgeLabel}
                </span>
              )}
            </Link>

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
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#123F30]/60 hover:bg-[#C2352E] text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop Secondary Navigation */}
        <div className="hidden md:block bg-[#123F30] border-t border-white/10">
          <nav className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center gap-1.5 py-1.5 overflow-x-auto">
            {desktopNavLinks.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap min-h-[38px] transition-colors ${
                    isActive
                      ? 'bg-[#FAF6ED] text-[#123F30] shadow-xs'
                      : 'text-[#FAF6ED]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        </header>
      )}

      {/* Main Content */}
      <main className={isDashboardPage ? 'flex-1 w-full min-w-0' : 'flex-1 max-w-5xl mx-auto w-full min-w-0 px-3 py-4 sm:px-6 sm:py-6'}>
        <Outlet />
      </main>

      {/* Mobile Fixed Bottom Navigation (4 equal-width 44px+ targets) */}
      <nav
        aria-label="Customer bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-[#EAE3D2] shadow-lg pb-[max(0.25rem,env(safe-area-inset-bottom,0px))]"
      >
        <div className="grid grid-cols-4 items-stretch h-16 px-1">
          {bottomNavLinks.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                  isActive ? 'text-[#1F5C3D]' : 'text-[#556159] hover:text-[#25352D]'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-1 rounded-b-full bg-[#1F5C3D]" />
                )}
                <Icon className="w-5 h-5 shrink-0" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="text-[11px] font-bold leading-tight text-center truncate max-w-full">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Logout Confirmation Dialog */}
      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-logout-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-[#EAE3D2] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 id="customer-logout-title" className="text-base font-extrabold text-[#123F30]">
                {isMarathi ? 'खात्यातून लॉगआउट करायचे का?' : 'Confirm Logout'}
              </h3>
              <p className="text-xs text-[#556159] leading-relaxed">
                {isMarathi
                  ? 'तुम्हाला खरोखर लॉगआउट करायचे आहे का? पुन्हा खाते उघडण्यासाठी तुम्हाला पुन्हा लॉगिन करावे लागेल.'
                  : 'Are you sure you want to log out? You will need to log in again to access your MessMate account.'}
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F6F1] hover:bg-[#EAE3D2] text-[#24352D] text-xs font-bold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleLogoutConfirm}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#C2352E] hover:bg-[#A12721] text-white text-xs font-extrabold cursor-pointer"
              >
                {t('common.logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
