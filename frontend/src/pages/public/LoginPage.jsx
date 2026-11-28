import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Phone, Lock, Eye, EyeOff, Loader2, Clock, UtensilsCrossed } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export const LoginPage = () => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Pending approval notice modal
  const [pendingNotice, setPendingNotice] = useState(null);

  const navigate = useNavigate();
  const { login } = useAuth();

  // Unified Mobile Number + Password / PIN Login (Owner & Customer)
  const handleLogin = async (e) => {
    e.preventDefault();
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');

    if (cleanPhone.length !== 10) {
      toast.error('कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.');
      return;
    }

    if (!password) {
      toast.error('कृपया आपला पासवर्ड किंवा PIN प्रविष्ट करा.');
      return;
    }

    setLoading(true);

    try {
      const res = await api.post('/auth/login', {
        phone: cleanPhone,
        emailOrPhone: cleanPhone,
        password: password,
      });

      if (res?.data?.token) {
        login(res.data.token, res.data.user);
        toast.success(`स्वागत आहे, ${res.data.user.customer?.name || 'वापरकर्ता'}!`);

        // Automatic Role Redirection: OWNER (SUPER_ADMIN/ADMIN) vs CUSTOMER
        if (['SUPER_ADMIN', 'ADMIN'].includes(res.data.user.role)) {
          navigate('/admin/dashboard');
        } else {
          navigate('/customer/dashboard');
        }
      }
    } catch (err) {
      const resp = err.response?.data;
      if (resp?.code === 'PENDING_APPROVAL') {
        setPendingNotice({
          name: resp.customer?.name,
          phone: resp.customer?.phone,
          message: resp.message,
        });
      } else {
        toast.error(resp?.message || 'मोबाइल नंबर किंवा पासवर्ड चुकीचा आहे.');
      }
    } finally {
      setLoading(false);
    }
  };

  const ownerPhone = import.meta.env.VITE_OWNER_PHONE || '9209184035';
  const whatsappHelpUrl = `https://wa.me/91${ownerPhone}?text=${encodeURIComponent('नमस्कार, मी बारामतीचा डबेवाला ॲपचा पासवर्ड / पिन विसरलो आहे. कृपया मदत करा.')}`;

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-3 sm:p-6 font-marathi select-none selection:bg-[#D70D2E] selection:text-white overflow-x-hidden"
      style={{
        background: 'radial-gradient(ellipse at 50% 20%, #4A200E 0%, #2B1208 55%, #180803 100%)',
      }}
    >
      {/* Centered Login Card */}
      <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-[24px] sm:rounded-[26px] overflow-hidden shadow-2xl shadow-black/50 border border-[#9B521F]/30 transition-all">
        {/* ========================================================
            TOP BRAND HEADER: Dark Brown Gradient (#6A3216 to #2B1208)
           ======================================================== */}
        <section
          className="relative min-h-[190px] sm:min-h-[210px] p-5 sm:p-6 flex flex-col items-center justify-center text-center text-white overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, #6A3216 0%, #2B1208 100%)',
          }}
        >
          {/* Subtle warm lighting/glow behind the logo */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full bg-[#FFC533]/15 blur-2xl pointer-events-none" />

          {/* Logo Emblem: Yellow circular badge with red border & utensil symbol */}
          <div className="relative mb-2 shrink-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#FFC533] border-[3px] border-[#D70D2E] shadow-md flex items-center justify-center transition-transform hover:scale-105">
              <UtensilsCrossed className="w-7 h-7 sm:w-8 sm:h-8 text-[#D70D2E]" strokeWidth={2.5} />
            </div>
            {/* Subtle thin halo outline */}
            <div className="absolute -inset-1 rounded-full border border-[#FFC533]/40 pointer-events-none" />
          </div>

          {/* Marathi Business Name */}
          <h1 className="text-3xl sm:text-[34px] font-black text-white tracking-wide drop-shadow-md leading-none mt-1">
            डबेवाला
          </h1>

          {/* Subtitle */}
          <p className="text-xs sm:text-sm font-bold text-amber-100 tracking-normal mt-1">
            बारामतीचा डबेवाला
          </p>

          {/* Tagline in Golden Yellow */}
          <p className="text-[11px] sm:text-xs font-semibold text-[#FFC533] italic mt-0.5">
            "मोजकेच पण, चांगले जेवण..."
          </p>

          {/* Small Branch Badge */}
          <div className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D70D2E] text-white border border-[#FFC533]/40 shadow-xs">
            शाखा नं. ११
          </div>
        </section>

        {/* ========================================================
            LOGIN SECTION: Pure White Background (#FFFFFF)
           ======================================================== */}
        <section className="p-5 sm:p-7 bg-white dark:bg-slate-900">
          <div className="text-center mb-5">
            <h2 className="text-xl sm:text-[22px] font-extrabold text-gray-900 dark:text-white leading-tight">
              लॉगिन करा
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
              मोबाइल नंबर व पिन टाका
            </p>
          </div>

          {/* PRIMARY FORM: MOBILE NUMBER + PASSWORD / PIN */}
          <form onSubmit={handleLogin} className="space-y-4">
            {/* Input 1: Mobile Number */}
            <div>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 flex items-center gap-1.5 pointer-events-none text-gray-500 dark:text-gray-400">
                  <Phone className="w-4 h-4 text-[#9B521F]" />
                  <span className="text-xs font-bold text-gray-600 dark:text-gray-300 border-r border-gray-300 dark:border-slate-700 pr-1.5">
                    +91
                  </span>
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={10}
                  required
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="मोबाइल नंबर"
                  className="w-full pl-17 pr-4 h-[48px] sm:h-[52px] bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm font-medium placeholder-gray-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#D70D2E]/25 focus:border-[#D70D2E] transition-all"
                />
              </div>
            </div>

            {/* Input 2: PIN / Password */}
            <div>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 flex items-center pointer-events-none text-gray-400">
                  <Lock className="w-4 h-4 text-[#9B521F]" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="पिन / पासवर्ड"
                  className="w-full pl-10 pr-11 h-[48px] sm:h-[52px] bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm font-medium placeholder-gray-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#D70D2E]/25 focus:border-[#D70D2E] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 focus:outline-none transition-colors"
                  aria-label={showPassword ? 'पासवर्ड लपवा' : 'पासवर्ड दाखवा'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Login Button: Deep Red (#D70D2E), Full width */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-[48px] sm:h-[50px] bg-[#D70D2E] hover:bg-[#b50a24] active:scale-[0.99] text-white font-extrabold text-base rounded-xl transition-all shadow-md shadow-[#D70D2E]/25 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>लॉगिन होत आहे...</span>
                </>
              ) : (
                <span>लॉगिन →</span>
              )}
            </button>
          </form>

          {/* Forgot Password Section: WhatsApp Contact */}
          <div className="mt-4 text-center">
            <a
              href={whatsappHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 text-xs sm:text-[13px] font-bold text-[#1E7E34] dark:text-emerald-400 hover:text-[#155724] dark:hover:text-emerald-300 transition-colors py-1 group"
            >
              {/* WhatsApp Icon */}
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 fill-[#25D366] group-hover:scale-110 transition-transform shrink-0"
              >
                <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.771-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.312.045-.694.075-2.001-.466-1.558-.646-2.551-2.227-2.629-2.331-.077-.104-.633-.843-.633-1.609 0-.766.401-1.144.544-1.301.144-.157.313-.196.417-.196.104 0 .209.001.3.006.096.004.225-.036.35.267.13.315.445 1.085.484 1.164.039.078.065.17.013.274-.052.105-.078.17-.156.262-.078.092-.164.205-.235.275-.078.079-.16.164-.069.32.091.157.406.67 871 1.084.598.532 1.103.697 1.26.775.156.079.248.066.339-.039.092-.105.391-.457.495-.613.104-.157.209-.131.348-.079.139.053.882.416 1.034.492.152.079.253.118.29.183.037.066.037.38-.107.785z"/>
                <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984 0 1.761.459 3.479 1.332 4.992l-1.414 5.163 5.289-1.387c1.464.799 3.112 1.22 4.778 1.221h.005c5.505 0 9.988-4.478 9.989-9.985 0-5.507-4.483-9.988-9.989-9.988zm0 18.243h-.004c-1.492 0-2.956-.401-4.232-1.158l-.304-.18-3.146.825.839-3.067-.198-.315c-.833-1.326-1.273-2.871-1.272-4.464.001-4.548 3.702-8.249 8.256-8.249 4.551 0 8.251 3.701 8.252 8.249 0 4.548-3.701 8.249-8.252 8.249z"/>
              </svg>
              <span>पिन विसरलात? मालकांशी संपर्क करा</span>
            </a>
          </div>

          {/* New Customer Registration Link */}
          <div className="mt-3 text-center">
            <Link
              to="/register"
              className="text-xs font-semibold text-gray-500 hover:text-[#D70D2E] dark:text-gray-400 dark:hover:text-[#FFC533] transition-colors"
            >
              नवीन ग्राहक आहात? <span className="underline font-bold">येथे नोंदणी करा →</span>
            </Link>
          </div>

          {/* Footer Studio Credit & Branch */}
          <div className="mt-5 pt-4 border-t border-gray-100 dark:border-slate-800 text-center">
            <p className="text-[11px] sm:text-xs text-gray-400 dark:text-gray-500 font-normal">
              शाखा नं. ११ | बारामती • Poster: Gaurav GFX Studio
            </p>
          </div>
        </section>
      </div>

      {/* PENDING APPROVAL MODAL (Preserved from existing functionality) */}
      {pendingNotice && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 max-w-sm w-full space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto">
              <Clock className="w-8 h-8" />
            </div>

            <h3 className="text-lg font-bold text-gray-900 dark:text-white">
              नोंदणी मंजुरीच्या प्रतीक्षेत!
            </h3>

            <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
              {pendingNotice.message ||
                'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस मालकाच्या मंजुरीनंतर आपले खाते सुरू केले जाईल.'}
            </p>

            <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div>
                ग्राहक: <span className="font-bold">{pendingNotice.name || 'ग्राहक'}</span>
              </div>
              <div>
                मोबाइल: <span className="font-bold">{pendingNotice.phone}</span>
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                स्थिती: PENDING_APPROVAL
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPendingNotice(null)}
              className="w-full h-11 bg-[#D70D2E] hover:bg-[#b50a24] text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              समजले (Close)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginPage;
