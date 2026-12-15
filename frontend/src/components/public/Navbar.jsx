import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Utensils, Menu, X, PhoneCall, User, LogOut, Instagram, Globe } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { InstallAppButton } from '../common/InstallAppButton';

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, isAdmin, isCustomer } = useAuth();
  const { toggleLang, isMarathi } = useLanguage();

  // Close mobile drawer whenever location changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const navLinks = isMarathi ? [
    { name: 'मुख्यपृष्ठ', path: '/' },
    { name: 'आमच्याबद्दल', path: '/about' },
    { name: 'आमचा मेनू', path: '/#menu' },
    { name: 'सभासद योजना', path: '/#plans' },
    { name: 'ॲप इन्स्टॉल', path: '/download' },
    { name: 'संपर्क', path: '/#contact' },
  ] : [
    { name: 'Home', path: '/' },
    { name: 'About Us', path: '/about' },
    { name: 'Our Menu', path: '/#menu' },
    { name: 'Subscription Plans', path: '/#plans' },
    { name: 'Install App', path: '/download' },
    { name: 'Contact', path: '/#contact' },
  ];

  const getDashboardLink = () => {
    if (isAdmin) return '/admin/dashboard';
    if (isCustomer) return '/customer/dashboard';
    return '/login';
  };

  const handleNavClick = (path) => {
    setMobileMenuOpen(false);
    if (path.includes('#')) {
      const hash = path.split('#')[1];
      if (location.pathname === '/') {
        const el = document.getElementById(hash);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      } else {
        navigate(`/${path.startsWith('/') ? path.slice(1) : path}`);
        setTimeout(() => {
          const el = document.getElementById(hash);
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 150);
      }
    } else {
      navigate(path);
    }
  };

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    toast.success(isMarathi ? 'यशस्वीरीत्या लॉगआउट झाले.' : 'Logged out successfully.');
    navigate('/login', { replace: true });
  };

  return (
    <>
      <header className="sticky top-0 z-50 bg-[#FAF6ED] dark:bg-[#1E0E07] border-b border-[#E8DFD0] dark:border-[#381E11] transition-colors shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          
          {/* Brand Logo & Name - Baramati Messwala (MessMate) */}
          <Link to="/" className="flex items-center gap-3 group" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
              <img
                src="/images/baramati-logo.png"
                alt={isMarathi ? 'बारामती मेसवाला अधिकृत लोगो' : 'Baramati Messwala Official Logo'}
                className="w-12 h-12 object-contain group-hover:scale-105 transition-transform"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  if (e.currentTarget.nextElementSibling) {
                    e.currentTarget.nextElementSibling.style.display = 'flex';
                  }
                }}
              />
              {/* Fallback brand emblem if logo image file is pending upload */}
              <div
                style={{ display: 'none' }}
                className="w-12 h-12 rounded-xl bg-[#205D48] border border-[#FFC94A]/50 flex-col items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform"
              >
                <span className="text-[9px] font-black tracking-tight text-[#FFC94A] leading-none">BM</span>
                <Utensils className="w-5 h-5 text-white mt-0.5" />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-xl tracking-tight text-[#123F30] dark:text-amber-100 font-marathi">
                  {isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
                </span>
                <span className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-black bg-[#FFC94A] text-[#123F30] rounded shadow-xs font-sans">
                  MessMate
                </span>
              </div>
              <p className="text-xs text-[#205D48] font-bold tracking-wide font-marathi">
                {isMarathi ? 'स्वच्छ, ताजे आणि घरगुती जेवण...' : 'Fresh, Hygienic & Homestyle Meals...'}
              </p>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <nav className="hidden lg:flex items-center gap-7">
            {navLinks.map((link) => {
              const isHash = link.path.includes('#');
              return isHash ? (
                <a
                  key={link.name}
                  href={link.path}
                  onClick={(e) => {
                    if (location.pathname === '/') {
                      e.preventDefault();
                      handleNavClick(link.path);
                    }
                  }}
                  className="text-sm font-bold font-marathi text-[#4A2613] dark:text-stone-300 hover:text-[#d6112b] dark:hover:text-[#ffc933] transition-colors"
                >
                  {link.name}
                </a>
              ) : (
                <Link
                  key={link.name}
                  to={link.path}
                  className={`text-sm font-bold font-marathi transition-colors ${
                    location.pathname === link.path
                      ? 'text-[#d6112b] dark:text-[#ffc933] font-black'
                      : 'text-[#4A2613] dark:text-stone-300 hover:text-[#d6112b] dark:hover:text-[#ffc933]'
                  }`}
                >
                  {link.name}
                </Link>
              );
            })}
          </nav>

          {/* Action CTAs & Language Switch (Desktop: lg+) */}
          <div className="hidden lg:flex items-center gap-3">
            <InstallAppButton compact />
            {/* Marathi / English Language Toggle */}
            <button
              onClick={toggleLang}
              title={isMarathi ? "Switch to English" : "मराठीमध्ये बदला"}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-[#D5C7B0] dark:border-stone-700 bg-white/80 dark:bg-stone-800 text-stone-800 dark:text-stone-200 hover:border-[#d6112b] transition-all cursor-pointer shadow-xs"
            >
              <Globe className="w-3.5 h-3.5 text-[#d6112b]" />
              <span className={isMarathi ? "text-[#d6112b] font-black" : "text-stone-500"}>मराठी</span>
              <span className="text-stone-500">/</span>
              <span className={!isMarathi ? "text-[#d6112b] font-black" : "text-stone-500"}>EN</span>
            </button>

            {/* Social / WhatsApp quick connect */}
            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामती%20मेसवाला%2C%20मला%20डबा%2Fमेस%20प्लॅनबद्दल%20चौकशी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              title="WhatsApp: +91 9209184035"
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 text-emerald-900 bg-emerald-100/70 hover:bg-emerald-200/70 rounded-xl transition-colors border border-emerald-300 font-marathi"
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-700" />
              <span>{isMarathi ? 'व्हॉट्सअ‍ॅप' : 'WhatsApp'}</span>
            </a>

            {/* User / Login Button */}
            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  to={getDashboardLink()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#d6112b] hover:bg-[#b50e24] text-white text-sm font-bold rounded-xl shadow-md shadow-red-900/20 transition-all font-marathi"
                >
                  <User className="w-4 h-4 text-[#ffc933]" />
                  <span>{isMarathi ? 'डॅशबोर्ड' : 'Dashboard'}</span>
                </Link>
                <button
                  onClick={handleLogout}
                  title="Logout"
                  className="p-2.5 text-stone-500 hover:text-red-600 rounded-xl transition-colors hover:bg-red-50 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2B1208] hover:bg-[#3E1B0D] text-white text-sm font-bold rounded-xl shadow-md transition-all font-marathi border border-amber-900/30"
              >
                <span>{isMarathi ? 'ग्राहक लॉगिन' : 'Customer Login'}</span>
              </Link>
            )}
          </div>

          {/* Mobile & Tablet Header Controls (visible below lg: < 1024px) */}
          <div className="flex lg:hidden items-center gap-2">
            {/* Quick dashboard/login CTA for tablet (md to lg) */}
            <div className="hidden md:flex items-center gap-2">
              {user ? (
                <Link
                  to={getDashboardLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#d6112b] text-white text-xs font-bold rounded-xl font-marathi"
                >
                  <User className="w-3.5 h-3.5 text-[#ffc933]" />
                  <span>{isMarathi ? 'डॅशबोर्ड' : 'Dashboard'}</span>
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2B1208] text-white text-xs font-bold rounded-xl font-marathi border border-amber-900/30"
                >
                  <span>{isMarathi ? 'लॉगिन' : 'Login'}</span>
                </Link>
              )}
            </div>

            {/* Language Switcher */}
            <button
              onClick={toggleLang}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-[#D5C7B0] dark:border-stone-700 bg-white/90 dark:bg-stone-800 text-stone-800 dark:text-stone-200 transition-colors"
              title={isMarathi ? 'Switch to English' : 'मराठीमध्ये बदला'}
            >
              {isMarathi ? 'EN' : 'मराठी'}
            </button>

            {/* Mobile / Tablet Menu Hamburger Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2.5 text-[#2B1208] dark:text-stone-200 hover:text-[#d6112b] focus:outline-none min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/80 dark:bg-stone-800 border border-[#D5C7B0] dark:border-stone-700 cursor-pointer shadow-xs"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>
    </header>

      {/* Backdrop overlay for Mobile/Tablet Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed top-20 inset-x-0 bottom-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden animate-in fade-in duration-200"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile & Tablet Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed top-20 inset-x-0 z-50 lg:hidden border-b border-[#E8DFD0] dark:border-[#381E11] bg-[#FAF6ED] dark:bg-[#1E0E07] px-4 pt-3 pb-6 space-y-2 shadow-2xl max-h-[calc(100vh-80px)] overflow-y-auto animate-in slide-in-from-top-2 duration-200">
          {navLinks.map((link) => {
            const isHash = link.path.includes('#');
            return isHash ? (
              <a
                key={link.name}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavClick(link.path);
                }}
                className="block py-3 px-2 text-base font-bold text-[#2B1208] dark:text-stone-200 hover:text-[#d6112b] hover:bg-stone-100/50 dark:hover:bg-stone-800/50 rounded-lg font-marathi border-b border-stone-200/50 dark:border-stone-800/50 transition-colors"
              >
                {link.name}
              </a>
            ) : (
              <Link
                key={link.name}
                to={link.path}
                onClick={() => setMobileMenuOpen(false)}
                className={`block py-3 px-2 text-base font-bold font-marathi border-b border-stone-200/50 dark:border-stone-800/50 rounded-lg transition-colors ${
                  location.pathname === link.path
                    ? 'text-[#d6112b] dark:text-[#ffc933] font-black bg-stone-100/80 dark:bg-stone-800/80'
                    : 'text-[#2B1208] dark:text-stone-200 hover:text-[#d6112b] hover:bg-stone-100/50 dark:hover:bg-stone-800/50'
                }`}
              >
                {link.name}
              </Link>
            );
          })}

          <div className="pt-3 flex flex-col gap-2.5">
            <InstallAppButton
              onInstalled={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-2 w-full py-3 text-sm font-extrabold text-[#123F30] bg-[#FFC94A] hover:bg-[#f5be35] rounded-xl font-marathi min-h-[44px] shadow-xs transition-colors"
            />
            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामती%20मेसवाला%2C%20मला%20डबा%2Fमेस%20प्लॅनबद्दल%20चौकशी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-xl border border-emerald-300 font-marathi min-h-[44px] transition-colors"
            >
              <PhoneCall className="w-4 h-4 text-emerald-700" />
              व्हॉट्सअ‍ॅपवर संपर्क करा (+91 9209184035)
            </a>
            <a
              href="https://www.instagram.com/baramaticha_dabewala_mh16"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-pink-800 bg-pink-100 hover:bg-pink-200 rounded-xl border border-pink-200 font-marathi min-h-[44px] transition-colors"
            >
              <Instagram className="w-4 h-4 text-pink-600" />
              Instagram (@baramaticha_dabewala_mh16)
            </a>
            {user ? (
              <div className="flex flex-col gap-2 pt-1">
                <Link
                  to={getDashboardLink()}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-white bg-[#d6112b] hover:bg-[#b50e24] rounded-xl font-marathi min-h-[44px] shadow-sm transition-colors"
                >
                  <User className="w-4 h-4 text-[#ffc933]" />
                  <span>{isMarathi ? 'डॅशबोर्ड उघडा' : 'Go to Dashboard'}</span>
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-2 w-full py-2.5 text-xs font-bold text-stone-600 dark:text-stone-300 bg-stone-200/80 dark:bg-stone-800 rounded-xl font-marathi min-h-[40px] hover:text-red-600 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'लॉगआउट करा' : 'Logout'}</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-white bg-[#2B1208] hover:bg-[#3E1B0D] rounded-xl font-marathi min-h-[44px] shadow-sm transition-colors border border-amber-900/30"
              >
                <span>{isMarathi ? 'ग्राहक लॉगिन करा' : 'Customer Login'}</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
};
