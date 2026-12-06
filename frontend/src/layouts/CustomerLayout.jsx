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
import { InitialPasswordChangeModal } from '../components/customer/InitialPasswordChangeModal';

export const CustomerLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toggleLang, t, isMarathi } = useLanguage();
  const customer = user?.customer;

  const [unreadCount, setUnreadCount] = useState(0);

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

  const handleLogout = () => {
    logout();
    toast.success(t('common.logoutSuccess'));
    navigate('/login', { replace: true });
  };

  // Primary & supporting routes (preserving all existing customer URLs)
  const desktopNavLinks = [
    { label: t('customer.nav.home'), path: '/customer/dashboard', icon: LayoutDashboard },
    { label: t('customer.nav.dailyAttendance'), path: '/customer/attendance', icon: CalendarCheck },
    { label: t('customer.nav.payments'), path: '/customer/bills', icon: Receipt },
    { label: t('customer.nav.myQr'), path: '/customer/my-qr', icon: QrCode },
    { label: t('customer.nav.menu'), path: '/customer/menu', icon: UtensilsCrossed },
    { label: t('customer.nav.profile'), path: '/customer/profile', icon: User },
    { label: t('customer.nav.security'), path: '/customer/security', icon: ShieldCheck },
  ];

  // Mobile bottom navigation anchored on 3 primary sections + Home + Security
  const bottomNavLinks = [
    { label: t('customer.nav.home'), path: '/customer/dashboard', icon: LayoutDashboard },
    { label: t('customer.nav.dailyAttendance'), path: '/customer/attendance', icon: CalendarCheck },
    { label: t('customer.nav.payments'), path: '/customer/bills', icon: Receipt },
    { label: t('customer.nav.myQr'), path: '/customer/my-qr', icon: QrCode },
    { label: t('customer.nav.security'), path: '/customer/security', icon: ShieldCheck },
  ];

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div className="min-h-screen bg-[#F4F6F1] text-[#24352D] flex flex-col pb-20 md:pb-8 overflow-x-hidden">
      <InitialPasswordChangeModal />

      {/* Compact Branded Header */}
      <header className="bg-[#205D48] text-white sticky top-0 z-40 shadow-sm border-b border-[#123F30]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link to="/customer/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FAF6ED] text-[#205D48] flex items-center justify-center shadow-xs shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm sm:text-base leading-tight truncate">
                {t('brand.name')}
              </div>
              <div className="text-[11px] font-medium text-[#FAF6ED]/80 truncate">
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
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94A43] text-white text-[10px] font-extrabold flex items-center justify-center leading-none border border-[#205D48]">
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
              onClick={handleLogout}
              title={t('common.logout')}
              aria-label={t('common.logout')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#123F30]/60 hover:bg-[#D94A43] text-white flex items-center justify-center transition-colors cursor-pointer"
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

      {/* Main Content */}
      <main className="flex-1 max-w-5xl mx-auto w-full min-w-0 px-3 py-4 sm:px-6 sm:py-6">
        <Outlet />
      </main>

      {/* Mobile Fixed Bottom Navigation (5 equal-width 44px+ targets) */}
      <nav
        aria-label="Customer bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-stone-200 shadow-lg pb-safe"
      >
        <div className="grid grid-cols-5 items-stretch h-16 px-1">
          {bottomNavLinks.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                  isActive ? 'text-[#205D48]' : 'text-[#758179] hover:text-[#24352D]'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-1 rounded-b-full bg-[#205D48]" />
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
    </div>
  );
};
