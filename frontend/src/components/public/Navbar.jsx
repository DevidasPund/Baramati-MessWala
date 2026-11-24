import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Utensils, Menu, X, PhoneCall, User, LogOut, Instagram, Globe } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { user, logout, isAdmin, isCustomer } = useAuth();
  const { lang, toggleLang, isMarathi } = useLanguage();

  const navLinks = isMarathi ? [
    { name: 'मुख्यपृष्ठ', path: '/' },
    { name: 'आजचा मेनू', path: '/menu' },
    { name: 'मेस व डबा प्लॅन्स', path: '/plans' },
    { name: 'आमच्याबद्दल', path: '/about' },
    { name: 'संपर्क', path: '/contact' },
  ] : [
    { name: 'Home', path: '/' },
    { name: "Today's Menu", path: '/menu' },
    { name: 'Meal Plans', path: '/plans' },
    { name: 'About Us', path: '/about' },
    { name: 'Contact', path: '/contact' },
  ];

  const getDashboardLink = () => {
    if (isAdmin) return '/admin/dashboard';
    if (isCustomer) return '/customer/dashboard';
    return '/login';
  };

  return (
    <header className="sticky top-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Logo - Baramaticha Dabewala */}
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-12 h-12 rounded-xl bg-signboard-red flex flex-col items-center justify-center text-white shadow-md shadow-red-600/30 group-hover:scale-105 transition-transform border border-signboard-yellow/40">
              <span className="text-[10px] font-black tracking-tight text-signboard-yellow leading-none">शाखा १९</span>
              <Utensils className="w-5 h-5 text-white mt-0.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-xl tracking-tight text-slate-900 dark:text-white font-marathi">बारामतीचा डबेवाला</span>
              </div>
              <p className="text-xs text-signboard-red font-bold tracking-wide font-marathi">
                मोजकेच पण, चांगलं जेवण...
              </p>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-7">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.name}
                  to={link.path}
                  className={`text-sm font-bold font-marathi transition-colors ${
                    isActive ? 'text-signboard-red' : 'text-slate-600 dark:text-slate-300 hover:text-signboard-red'
                  }`}
                >
                  {link.name}
                </Link>
              );
            })}
          </nav>

          {/* Action CTAs */}
          <div className="hidden md:flex items-center gap-3">
            {/* Language Toggle Button */}
            <button
              onClick={toggleLang}
              title={isMarathi ? "Switch to English" : "मराठीमध्ये बदला"}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-signboard-red transition-all cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-signboard-red" />
              <span className={isMarathi ? "text-signboard-red font-black" : "text-slate-500"}>मराठी</span>
              <span className="text-slate-300">/</span>
              <span className={!isMarathi ? "text-signboard-red font-black" : "text-slate-500"}>EN</span>
            </button>

            <a
              href="https://www.instagram.com/baramaticha_dabewala_mh16"
              target="_blank"
              rel="noreferrer"
              title="Instagram: baramaticha_dabewala_mh16"
              className="p-2 text-pink-600 hover:bg-pink-50 dark:hover:bg-pink-950/40 rounded-xl transition-colors border border-pink-200 dark:border-pink-900/50"
            >
              <Instagram className="w-4 h-4" />
            </a>

            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डबा%2Fमेस%20प्लॅनबद्दल%20चौकशी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 text-xs font-bold px-3.5 py-2.5 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-colors border border-emerald-300 font-marathi"
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isMarathi ? 'व्हॉट्सअ‍ॅप संपर्क' : 'WhatsApp'}</span>
            </a>

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  to={getDashboardLink()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-signboard-red hover:bg-signboard-darkRed text-white text-sm font-bold rounded-xl shadow-sm shadow-red-600/30 transition-all hover:shadow-md font-marathi"
                >
                  <User className="w-4 h-4 text-signboard-yellow" />
                  <span>{isMarathi ? 'डॅशबोर्ड' : 'Dashboard'}</span>
                </Link>
                <button
                  onClick={logout}
                  title="Logout"
                  className="p-2.5 text-slate-400 hover:text-red-600 rounded-xl transition-colors hover:bg-red-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl shadow-sm transition-all hover:shadow font-marathi"
              >
                <span>{isMarathi ? 'लॉगिन करा' : 'Login'}</span>
              </Link>
            )}
          </div>

          {/* Mobile Menu & Language Button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={toggleLang}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              {isMarathi ? 'English' : 'मराठी'}
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-3 text-slate-700 dark:text-slate-200 hover:text-signboard-red focus:outline-none min-h-[48px] min-w-[48px] flex items-center justify-center"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 pt-3 pb-6 space-y-3">
          {navLinks.map((link) => (
            <Link
              key={link.name}
              to={link.path}
              onClick={() => setMobileMenuOpen(false)}
              className="block py-3 text-base font-bold text-slate-800 dark:text-slate-200 hover:text-signboard-red font-marathi min-h-[48px] flex items-center"
            >
              {link.name}
            </Link>
          ))}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2.5">
            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डबा%2Fमेस%20प्लॅनबद्दल%20चौकशी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-emerald-800 bg-emerald-50 rounded-xl border border-emerald-300 font-marathi min-h-[48px]"
            >
              <PhoneCall className="w-4 h-4 text-emerald-600" />
              व्हॉट्सअ‍ॅपवर चौकशी करा
            </a>
            <a
              href="https://www.instagram.com/baramaticha_dabewala_mh16"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-pink-700 bg-pink-50 rounded-xl border border-pink-200 font-marathi min-h-[48px]"
            >
              <Instagram className="w-4 h-4 text-pink-600" />
              Instagram (@baramaticha_dabewala_mh16)
            </a>
            {user ? (
              <Link
                to={getDashboardLink()}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-white bg-signboard-red rounded-xl font-marathi min-h-[48px]"
              >
                डॅशबोर्डवर जा
              </Link>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-2 w-full py-3 text-sm font-bold text-white bg-slate-900 rounded-xl font-marathi min-h-[48px]"
              >
                लॉगिन / नोंदणी करा
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
