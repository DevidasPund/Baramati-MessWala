import React, { useState, useEffect, useMemo } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  QrCode,
  CreditCard,
  UtensilsCrossed,
  ShoppingBag,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Bell,
  CalendarCheck,
  Package,
  CalendarClock,
  Receipt,
  MessageSquareHeart,
  BadgeCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  Globe,
  ClipboardList,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

/**
 * Formats today's date in Asia/Kolkata (IST) for Marathi or English display.
 */
const formatISTDateLabel = (isMarathi) => {
  const now = new Date();
  if (!isMarathi) {
    return now.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  const istParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(now);

  const partMap = Object.fromEntries(istParts.map((p) => [p.type, p.value]));
  const weekdayMap = {
    Sun: 'रविवार',
    Mon: 'सोमवार',
    Tue: 'मंगळवार',
    Wed: 'बुधवार',
    Thu: 'गुरुवार',
    Fri: 'शुक्रवार',
    Sat: 'शनिवार',
  };
  const monthsMr = [
    'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
    'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर',
  ];
  const toDev = (val) => String(val).replace(/\d/g, (d) => '०१२३४५६७८९'[d]);
  const monthIdx = Math.max(0, Number(partMap.month || 1) - 1);
  return `${weekdayMap[partMap.weekday] || ''}, ${toDev(partMap.day)} ${monthsMr[monthIdx]} ${toDev(partMap.year)}`;
};

export const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('messmate_admin_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [unreadCount, setUnreadCount] = useState(0);

  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { lang, setLang, isMarathi } = useLanguage();

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('messmate_admin_sidebar_collapsed', String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  // Lock background scroll while mobile drawer is open
  useEffect(() => {
    document.body.style.overflow = sidebarOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [sidebarOpen]);

  // Fetch unread notifications badge count from live API
  useEffect(() => {
    let mounted = true;
    const loadUnread = async () => {
      try {
        const res = await api.get('/notifications', { params: { isRead: false, limit: 1 } });
        if (!mounted) return;
        const totalUnread = res?.data?.pagination?.total ?? res?.data?.notifications?.length ?? 0;
        setUnreadCount(Number(totalUnread) || 0);
      } catch {
        // Keep silent if notifications endpoint temporarily fails
      }
    };
    loadUnread();
    return () => {
      mounted = false;
    };
  }, [location.pathname]);

  const navGroups = useMemo(
    () => [
      {
        headingMr: 'मुख्य आढावा',
        headingEn: 'Overview',
        items: [
          {
            nameMr: 'डॅशबोर्ड',
            nameEn: 'Dashboard',
            path: '/admin/dashboard',
            icon: LayoutDashboard,
            isActive: (p) => p === '/admin' || p === '/admin/dashboard',
          },
        ],
      },
      {
        headingMr: 'दैनिक कामकाज',
        headingEn: 'Operations',
        items: [
          {
            nameMr: 'हजेरी (QR स्कॅनर)',
            nameEn: 'QR Scanner',
            path: '/admin/qr-scanner',
            icon: QrCode,
            isActive: (p) => p.startsWith('/admin/qr-scanner'),
          },
          {
            nameMr: 'हजेरी नोंदी',
            nameEn: 'Attendance',
            path: '/admin/attendance',
            icon: CalendarCheck,
            isActive: (p) => p.startsWith('/admin/attendance'),
          },
          {
            nameMr: 'डबा व्यवस्थापन',
            nameEn: 'Dabba Tracking',
            path: '/admin/dabba-management',
            icon: Package,
            isActive: (p) => p.startsWith('/admin/dabba-management'),
          },
          {
            nameMr: 'आजचा मेनू',
            nameEn: "Today's Menu",
            path: '/admin/menu',
            icon: UtensilsCrossed,
            isActive: (p) => p.startsWith('/admin/menu'),
          },
          {
            nameMr: 'अतिरिक्त / सुट्टी विनंत्या',
            nameEn: 'Extra & Skip Meals',
            path: '/admin/extra-meals',
            icon: ClipboardList,
            isActive: (p) => p.startsWith('/admin/extra-meals'),
          },
        ],
      },
      {
        headingMr: 'ग्राहक व प्लॅन्स',
        headingEn: 'Customers & Plans',
        items: [
          {
            nameMr: 'ग्राहक यादी',
            nameEn: 'Customers',
            path: '/admin/customers',
            icon: Users,
            isActive: (p) =>
              p === '/admin/customers' ||
              (p.startsWith('/admin/customers/') && !p.includes('customer-verification')),
          },
          {
            nameMr: 'ग्राहक पडताळणी',
            nameEn: 'Verification',
            path: '/admin/customer-verification',
            icon: ShieldCheck,
            isActive: (p) => p.startsWith('/admin/customer-verification'),
          },
          {
            nameMr: 'सबस्क्रिप्शन',
            nameEn: 'Subscriptions',
            path: '/admin/subscriptions',
            icon: CalendarClock,
            isActive: (p) => p.startsWith('/admin/subscriptions'),
          },
          {
            nameMr: 'मेस प्लॅन्स',
            nameEn: 'Mess Plans',
            path: '/admin/plans',
            icon: BadgeCheck,
            isActive: (p) => p.startsWith('/admin/plans'),
          },
        ],
      },
      {
        headingMr: 'वित्त व व्यवस्थापन',
        headingEn: 'Finance & Admin',
        items: [
          {
            nameMr: 'पेमेंट मॅनेजमेंट',
            nameEn: 'Payments',
            path: '/admin/payment-management',
            icon: CreditCard,
            isActive: (p) => p.startsWith('/admin/payment-management') || p.startsWith('/admin/payments'),
          },
          {
            nameMr: 'बिले व पावत्या',
            nameEn: 'Billing & Invoices',
            path: '/admin/billing',
            icon: Receipt,
            isActive: (p) => p.startsWith('/admin/billing'),
          },
          {
            nameMr: 'खर्च व किराणा',
            nameEn: 'Grocery & Expense',
            path: '/admin/reports?tab=grocery',
            icon: ShoppingBag,
            isActive: (p) => p.startsWith('/admin/reports') && location.search.includes('grocery'),
          },
          {
            nameMr: 'अहवाल व विश्लेषण',
            nameEn: 'Reports',
            path: '/admin/reports',
            icon: BarChart3,
            isActive: (p) => p.startsWith('/admin/reports') && !location.search.includes('grocery'),
          },
          {
            nameMr: 'अभिप्राय व तक्रारी',
            nameEn: 'Feedback',
            path: '/admin/feedback',
            icon: MessageSquareHeart,
            isActive: (p) => p.startsWith('/admin/feedback'),
          },
          {
            nameMr: 'सूचना केंद्र',
            nameEn: 'Notifications',
            path: '/admin/notifications',
            icon: Bell,
            isActive: (p) => p.startsWith('/admin/notifications'),
          },
          {
            nameMr: 'कर्मचारी',
            nameEn: 'Staff',
            path: '/admin/staff',
            icon: ShieldCheck,
            isActive: (p) => p.startsWith('/admin/staff'),
          },
          {
            nameMr: 'सेटिंग्ज',
            nameEn: 'Settings',
            path: '/admin/settings',
            icon: Settings,
            isActive: (p) => p.startsWith('/admin/settings'),
          },
        ],
      },
    ],
    [location.search]
  );

  const activeNavItem = useMemo(() => {
    for (const group of navGroups) {
      const found = group.items.find((item) => item.isActive(location.pathname));
      if (found) return found;
    }
    return null;
  }, [navGroups, location.pathname]);

  const currentSectionLabel = activeNavItem
    ? isMarathi
      ? activeNavItem.nameMr
      : activeNavItem.nameEn
    : isMarathi
    ? 'ॲडमिन पॅनेल'
    : 'Admin Panel';

  const handleLogout = () => {
    logout();
    toast.success(
      isMarathi ? 'व्यवस्थापक खात्यातून यशस्वीरीत्या लॉगआउट झाले.' : 'Signed out of admin portal.'
    );
    navigate('/login', { replace: true });
  };

  const istDateLabel = formatISTDateLabel(isMarathi);

  const renderBrandBlock = (compact = false) => (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-[#FFC94A] text-[#123F30] flex items-center justify-center font-black text-sm shadow-xs shrink-0">
        BM
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="font-extrabold text-sm text-white tracking-tight truncate leading-tight">
            {isMarathi ? 'बारामती मेसवाला' : 'Baramati MessWala'}
          </div>
          <div className="text-[10px] text-emerald-200/85 font-semibold truncate">
            {isMarathi ? 'स्मार्ट मेस व्यवस्थापन' : 'Smart Mess SaaS'}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF6ED] flex font-sans text-[#2D312E] selection:bg-[#205D48] selection:text-white">
      {/* 1. Desktop Collapsible Sidebar (lg+) */}
      <aside
        className={`hidden lg:flex flex-col bg-[#123F30] text-white shrink-0 select-none border-r border-[#0E3125] transition-all duration-200 ${
          sidebarCollapsed ? 'w-[78px]' : 'w-64'
        }`}
      >
        <div
          className={`h-16 px-4 flex items-center border-b border-white/10 bg-[#0F3528] ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {renderBrandBlock(sidebarCollapsed)}
        </div>

        <nav
          aria-label="Desktop Admin Navigation"
          className="flex-1 overflow-y-auto px-2.5 py-4 space-y-4 scrollbar-thin scrollbar-thumb-emerald-900"
        >
          {navGroups.map((group) => (
            <div key={group.headingEn} className="space-y-1">
              {!sidebarCollapsed ? (
                <div className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-200/60">
                  {isMarathi ? group.headingMr : group.headingEn}
                </div>
              ) : (
                <div className="mx-3 border-t border-white/10 pt-1" />
              )}
              {group.items.map((item) => {
                const active = item.isActive(location.pathname);
                const Icon = item.icon;
                const label = isMarathi ? item.nameMr : item.nameEn;
                return (
                  <Link
                    key={item.path + item.nameEn}
                    to={item.path}
                    title={sidebarCollapsed ? label : undefined}
                    className={`flex items-center gap-3 rounded-xl text-[13px] font-semibold transition-all duration-150 ${
                      sidebarCollapsed ? 'justify-center p-2.5' : 'px-3 py-2'
                    } ${
                      active
                        ? 'bg-white text-[#123F30] shadow-xs font-extrabold'
                        : 'text-emerald-100/80 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon
                      className={`w-[17px] h-[17px] shrink-0 ${
                        active ? 'text-[#205D48]' : 'text-emerald-200/75'
                      }`}
                    />
                    {!sidebarCollapsed && <span className="truncate">{label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Profile + Collapse Footer */}
        <div className="p-3 border-t border-white/10 bg-[#0F3528] flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#FFC94A] text-[#123F30] flex items-center justify-center text-xs font-black shrink-0">
                {user?.name?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {user?.name || (isMarathi ? 'ॲडमिन' : 'Admin')}
                </div>
                <div className="text-[10px] text-emerald-200/75 font-medium truncate">
                  {isMarathi ? 'मुख्य व्यवस्थापक' : 'Owner / Admin'}
                </div>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            title={isMarathi ? 'लॉगआउट' : 'Logout'}
            className={`p-2 text-emerald-100/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer ${
              sidebarCollapsed ? 'mx-auto' : ''
            }`}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* 2. Mobile Full Navigation Drawer (< lg) */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#123F30] text-white flex flex-col z-10 shadow-2xl">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 bg-[#0F3528]">
              {renderBrandBlock(false)}
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation menu"
                className="text-white/80 hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              {navGroups.map((group) => (
                <div key={group.headingEn} className="space-y-1">
                  <div className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-200/60">
                    {isMarathi ? group.headingMr : group.headingEn}
                  </div>
                  {group.items.map((item) => {
                    const active = item.isActive(location.pathname);
                    const Icon = item.icon;
                    const label = isMarathi ? item.nameMr : item.nameEn;
                    return (
                      <Link
                        key={item.path + item.nameEn}
                        to={item.path}
                        onClick={() => setSidebarOpen(false)}
                        className={`flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition-all ${
                          active
                            ? 'bg-white text-[#123F30] font-extrabold shadow-xs'
                            : 'text-emerald-100/85 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4.5 h-4.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-3.5 border-t border-white/10 bg-[#0F3528] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#FFC94A] text-[#123F30] flex items-center justify-center text-xs font-black shrink-0">
                  {user?.name?.charAt(0).toUpperCase() || 'A'}
                </div>
                <span className="text-xs text-white/90 font-bold truncate">
                  {user?.name || (isMarathi ? 'ॲडमिन' : 'Admin')}
                </span>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 text-xs font-bold text-white bg-white/15 hover:bg-white/25 px-3 py-2 rounded-lg min-h-[40px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isMarathi ? 'लॉगआउट' : 'Logout'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Top Responsive Header */}
        <header className="h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#EAE3D2] px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sticky top-0 z-30">
          {/* Left: Hamburger / Brand + Breadcrumb / Sidebar Collapse */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center text-[#205D48] hover:bg-[#F0F6F2] rounded-xl transition-colors cursor-pointer shrink-0 -ml-1"
              title={isMarathi ? 'मेनू उघडा' : 'Open menu'}
            >
              <Menu className="w-5.5 h-5.5" />
            </button>

            <button
              onClick={toggleSidebarCollapse}
              aria-label="Toggle sidebar"
              className="hidden lg:flex w-9 h-9 items-center justify-center text-stone-500 hover:text-[#205D48] hover:bg-[#F0F6F2] rounded-xl border border-[#EAE3D2] transition-colors cursor-pointer shrink-0"
              title={sidebarCollapsed ? (isMarathi ? 'साइडबार उघडा' : 'Expand sidebar') : (isMarathi ? 'साइडबार लहान करा' : 'Collapse sidebar')}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            {/* Mobile compact brand & active section */}
            <Link to="/admin/dashboard" className="flex lg:hidden items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#FFC94A] text-[#123F30] flex items-center justify-center font-black text-[11px] shrink-0 shadow-2xs">
                BM
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-[13px] text-[#123F30] truncate leading-tight">
                  {isMarathi ? 'बारामती मेसवाला' : 'Baramati MessWala'}
                </div>
                <div className="text-[10px] text-stone-500 font-semibold truncate leading-tight">
                  {currentSectionLabel}
                </div>
              </div>
            </Link>

            {/* Desktop Breadcrumb + Live IST Badge */}
            <div className="hidden lg:flex items-center gap-2 min-w-0">
              <Link
                to="/admin/dashboard"
                className="text-xs font-bold text-stone-500 hover:text-[#205D48] transition-colors whitespace-nowrap"
              >
                {isMarathi ? 'बारामती मेसवाला' : 'Baramati MessWala'}
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-stone-300 shrink-0" />
              <span className="text-xs font-extrabold text-[#123F30] bg-[#F0F6F2] px-2.5 py-1 rounded-lg border border-[#DDF1E7] truncate">
                {currentSectionLabel}
              </span>
              <span className="hidden xl:inline-flex items-center text-[11px] font-semibold text-stone-500 ml-2">
                • {istDateLabel} (IST)
              </span>
            </div>
          </div>

          {/* Right Header Controls: Language Switcher, Notifications Bell, Admin Profile, Logout */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Marathi / English Switcher */}
            <div
              role="group"
              aria-label="Language selector"
              className="inline-flex items-center bg-[#F0F6F2] border border-[#DDF1E7] rounded-xl p-0.5"
            >
              <button
                type="button"
                onClick={() => setLang('mr')}
                className={`px-2 sm:px-2.5 py-1 min-h-[32px] text-[11px] font-extrabold rounded-lg transition-all cursor-pointer ${
                  lang === 'mr'
                    ? 'bg-[#205D48] text-white shadow-2xs'
                    : 'text-[#205D48] hover:bg-white/70'
                }`}
              >
                मराठी
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 sm:px-2.5 py-1 min-h-[32px] text-[11px] font-extrabold rounded-lg transition-all cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#205D48] text-white shadow-2xs'
                    : 'text-[#205D48] hover:bg-white/70'
                }`}
              >
                EN
              </button>
            </div>

            {/* Notification Bell with Unread Count */}
            <Link
              to="/admin/notifications"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center text-stone-600 hover:text-[#205D48] hover:bg-[#F0F6F2] rounded-xl transition-colors relative border border-transparent hover:border-[#DDF1E7]"
              title={isMarathi ? 'सूचना केंद्र' : 'Notifications'}
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center leading-none shadow-xs">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            {/* Admin Profile Chip (Desktop/Tablet) */}
            <div className="hidden md:flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
              <div className="w-7 h-7 rounded-lg bg-[#205D48] text-[#FFC94A] flex items-center justify-center text-xs font-black shrink-0">
                {user?.name?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-extrabold text-[#123F30] max-w-[110px] truncate">
                  {user?.name || (isMarathi ? 'ॲडमिन' : 'Admin')}
                </div>
                <div className="text-[9px] font-bold text-[#205D48]">
                  {isMarathi ? 'प्रशासक' : 'Admin'}
                </div>
              </div>
            </div>

            {/* Logout Button */}
            <button
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 min-h-[38px] sm:min-h-[40px] min-w-[38px] text-xs font-bold text-rose-700 hover:bg-rose-50 rounded-xl border border-rose-200 transition-colors cursor-pointer"
              title={isMarathi ? 'खात्यातून बाहेर पडा' : 'Logout'}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden min-[380px]:inline">
                {isMarathi ? 'लॉगआउट' : 'Logout'}
              </span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-3 py-3 sm:p-6 lg:p-7 max-w-[1440px] mx-auto w-full pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8">
          <Outlet />
        </main>

        {/* 4. Mobile 5-Tab Bottom Navigation (Equal-width tabs, 44px+ touch target, safe-area inset) */}
        <nav
          aria-label="अ‍ॅडमिन मोबाइल नेव्हिगेशन"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EAE3D2] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom,0px))] grid grid-cols-5 items-stretch"
        >
          {[
            {
              nameMr: 'डॅशबोर्ड',
              nameEn: 'Home',
              path: '/admin/dashboard',
              icon: LayoutDashboard,
              isActive: (p) => p === '/admin' || p === '/admin/dashboard',
            },
            {
              nameMr: 'ग्राहक',
              nameEn: 'Customers',
              path: '/admin/customers',
              icon: Users,
              isActive: (p) =>
                p === '/admin/customers' ||
                (p.startsWith('/admin/customers/') && !p.includes('customer-verification')),
            },
            {
              nameMr: 'हजेरी (QR)',
              nameEn: 'Scan QR',
              path: '/admin/qr-scanner',
              icon: QrCode,
              isActive: (p) =>
                p.startsWith('/admin/qr-scanner') ||
                p.startsWith('/admin/attendance') ||
                p.startsWith('/admin/dabba-management'),
            },
            {
              nameMr: 'पेमेंट',
              nameEn: 'Payments',
              path: '/admin/payment-management',
              icon: CreditCard,
              isActive: (p) =>
                p.startsWith('/admin/payment-management') ||
                p.startsWith('/admin/billing') ||
                p.startsWith('/admin/payments'),
            },
            {
              nameMr: 'मेनू',
              nameEn: 'Menu',
              path: '/admin/menu',
              icon: UtensilsCrossed,
              isActive: (p) => p.startsWith('/admin/menu') || p.startsWith('/admin/extra-meals'),
            },
          ].map((item) => {
            const active = item.isActive(location.pathname);
            const Icon = item.icon;
            const label = isMarathi ? item.nameMr : item.nameEn;
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[48px] w-full flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-colors ${
                  active
                    ? 'bg-[#F0F6F2] text-[#205D48] font-black'
                    : 'text-stone-500 hover:text-[#205D48] font-semibold'
                }`}
              >
                {active && (
                  <span className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#205D48]" />
                )}
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] sm:text-[11px] leading-tight mt-0.5 whitespace-nowrap">
                  {label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
