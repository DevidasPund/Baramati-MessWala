import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Utensils,
  CalendarCheck,
  Receipt,
  CreditCard,
  QrCode,
  LogOut,
  Menu as MenuIcon,
  X,
  User,
  Home,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { InitialPasswordChangeModal } from '../components/customer/InitialPasswordChangeModal';

export const CustomerLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isMarathi } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Lock body scroll when mobile dropdown menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  const customer = user?.customer;

  // Strict Customer-Only Navigation Tabs
  const navLinks = [
    { name: 'डॅशबोर्ड', path: '/customer/dashboard', tabParam: null, icon: LayoutDashboard },
    { name: '🍽️ आजचा मेनू', path: '/customer/menu', tabParam: null, icon: Utensils },
    { name: '📅 हजेरी इतिहास', path: '/customer/attendance', tabParam: null, icon: CalendarCheck },
    { name: '🧾 बिले व पेमेंट', path: '/customer/bills', tabParam: null, icon: Receipt },
    { name: '🪪 माझे QR कोड', path: '/customer/my-qr', tabParam: null, icon: QrCode },
    { name: '👤 प्रोफाइल', path: '/customer/profile', tabParam: null, icon: User },
  ];

  const handleLogout = () => {
    logout();
    toast.success('यशस्वीरीत्या लॉगआउट झाले.');
    navigate('/login', { replace: true });
  };

  // Determine active state considering query parameters
  const isLinkActive = (item) => {
    if (item.tabParam) {
      return location.pathname === '/customer/dashboard' && location.search.includes(`tab=${item.tabParam}`);
    }
    if (item.path === '/customer/dashboard') {
      return location.pathname === '/customer/dashboard' && (!location.search || location.search === '?tab=meals');
    }
    return location.pathname === item.path;
  };

  return (
    <div className="min-h-screen bg-[#F0F6F2] flex flex-col font-sans text-[#123F30] pb-24 md:pb-8">
      {/* Unified Forest-Green Navigation Bar (Hidden on mobile /customer/dashboard which has compact BM header) */}
      <header className={`sticky top-0 z-40 bg-gradient-to-r from-[#1A4D3B] via-[#205D48] to-[#123F30] text-white shadow-md border-b border-emerald-950/30 ${
        location.pathname === '/customer/dashboard' ? 'hidden md:block' : ''
      }`}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          {/* Left: Official MessMate Logo + Title */}
          <Link to="/customer/dashboard" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-white/95 p-1 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform shrink-0">
              <img
                src="/images/baramati-logo.png"
                alt="बारामतीचा डबेवाला"
                className="w-full h-full object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  if (e.currentTarget.nextElementSibling) e.currentTarget.nextElementSibling.style.display = 'block';
                }}
              />
              <Utensils style={{ display: 'none' }} className="w-5 h-5 text-[#205D48]" />
            </div>
            <div>
              <div className="font-extrabold text-base sm:text-lg tracking-tight leading-tight flex items-center gap-2 font-marathi">
                <span>बारामतीचा डबेवाला</span>
              </div>
              <div className="text-[11px] text-emerald-100/90 font-medium">MessMate • शाखा नं. १९</div>
            </div>
          </Link>

          {/* Right: Customer Profile Summary + Logout */}
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-white tracking-wide">
                {customer?.name || user?.email}
              </div>
              <div className="text-[11px] font-mono font-semibold text-emerald-100 flex items-center justify-end gap-1.5">
                <span>{customer?.phone ? `+91 ${customer.phone}` : ''}</span>
                <span className="px-1.5 py-0.2 bg-white/15 rounded text-[10px]">
                  {customer?.customerCode || 'BMW-MEMBER'}
                </span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/20 active:bg-white/30 text-white rounded-xl text-xs font-bold transition-all border border-white/15 min-h-[40px] cursor-pointer"
              title="खात्यातून बाहेर पडा"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">बाहेर पडा</span>
            </button>

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-white/90 hover:text-white md:hidden rounded-lg focus:outline-none min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              aria-label="मेनू उघडा"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <MenuIcon className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Desktop Secondary Sub-navigation Bar */}
        <div className="hidden md:block bg-[#143D2F]/70 border-t border-white/10 backdrop-blur-xs">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 py-1.5 overflow-x-auto scrollbar-none">
            {navLinks.map((item) => {
              const active = isLinkActive(item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap min-h-[36px] ${
                    active
                      ? 'bg-white text-[#205D48] shadow-xs'
                      : 'text-emerald-100 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#164233] border-t border-white/10 px-4 py-3 space-y-1">
            {navLinks.map((item) => {
              const active = isLinkActive(item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all min-h-[44px] ${
                    active
                      ? 'bg-white text-[#205D48] shadow-xs'
                      : 'text-emerald-100 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className={`flex-1 max-w-6xl mx-auto w-full min-w-0 ${
        location.pathname === '/customer/dashboard' ? 'p-0 sm:p-6' : 'p-2.5 sm:p-6 lg:p-8'
      }`}>
        <Outlet />
      </main>

      {/* Fixed 4-Tab Mobile Bottom Navigation Bar across all Customer Pages */}
      <nav
        aria-label="Customer bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-slate-200/90 shadow-lg px-2 py-1 pb-safe flex items-center justify-around h-16"
      >
        {[
          { name: isMarathi ? 'होम' : 'Home', path: '/customer/dashboard', tabParam: null, icon: Home },
          { name: isMarathi ? 'अटेंडन्स' : 'Attendance', path: '/customer/attendance', tabParam: null, icon: CalendarCheck },
          { name: isMarathi ? 'बिल' : 'Bills', path: '/customer/bills', tabParam: null, icon: Receipt },
          { name: isMarathi ? 'प्रोफाइल' : 'Profile', path: '/customer/profile', tabParam: null, icon: User },
        ].map((item) => {
          const active = isLinkActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-colors ${
                active ? 'text-[#205D48] font-extrabold' : 'text-slate-400 hover:text-slate-600 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
              <span className="text-[11px] mt-0.5 whitespace-nowrap leading-tight">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Mandatory Initial Password Change Gate */}
      <InitialPasswordChangeModal isOpen={Boolean(user?.mustChangePassword || user?.customer?.mustChangePassword)} />
    </div>
  );
};
