import React from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Scan,
  CalendarCheck,
  Search,
  LogOut,
  Utensils,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { FloatingScanCta } from '../components/common/FloatingScanCta';

export const StaffLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const staff = user?.staff;

  const navLinks = [
    { name: 'Dashboard', path: '/staff/dashboard', icon: LayoutDashboard },
    { name: 'QR Scanner', path: '/staff/qr-scanner', icon: Scan },
    { name: "Today's Scans", path: '/staff/attendance', icon: CalendarCheck },
    { name: 'Customer Search', path: '/staff/search', icon: Search },
  ];

  return (
    <div className="min-h-screen bg-[#F0F6F2] flex flex-col pb-24 md:pb-6 overflow-x-hidden">
      {/* Header */}
      <header className="bg-white border-b border-[#DDF1E7] sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link to="/staff/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#205D48] text-white flex items-center justify-center font-bold shadow-xs shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-[#123F30] leading-tight truncate">बारामती मेसवाला</div>
              <div className="text-[10px] text-[#205D48] font-bold uppercase tracking-wider truncate">Staff Terminal</div>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-slate-900">{staff?.name || 'Staff Member'}</div>
              <div className="text-[10px] font-mono text-slate-400 font-bold">{staff?.staffCode || 'STAFF'}</div>
            </div>

            <button
              onClick={() => {
                logout();
                toast.success('यशस्वीरीत्या लॉगआउट झाले.');
                navigate('/login', { replace: true });
              }}
              title="Logout"
              className="min-h-[44px] min-w-[44px] p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop secondary nav */}
        <div className="hidden md:block border-t border-slate-100 bg-[#FAF6ED]/70">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center gap-2 py-2">
            {navLinks.map((item) => {
              const isActive = location.pathname === item.path;
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all min-h-[36px] ${
                    isActive
                      ? 'bg-[#205D48] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#123F30] hover:bg-[#DDF1E7]/60'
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
      <main className="flex-1 max-w-5xl mx-auto w-full min-w-0 p-3 sm:p-6 pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))] md:pb-12">
        <Outlet />
      </main>

      {location.pathname !== '/staff/qr-scanner' && (
        <FloatingScanCta to="/staff/qr-scanner" />
      )}

      {/* Mobile Bottom Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-slate-200 shadow-lg px-2 py-1 pb-safe flex items-center justify-around h-16">
        {navLinks.map((item) => {
          const isActive = location.pathname === item.path;
          const Icon = item.icon;
          return (
            <Link
              key={item.name}
              to={item.path}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
                isActive ? 'text-[#205D48] font-bold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">{item.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
