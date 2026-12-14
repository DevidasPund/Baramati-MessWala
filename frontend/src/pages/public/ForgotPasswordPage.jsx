import React, { useState, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UtensilsCrossed,
  ArrowRight,
  RefreshCw,
  MessageSquare,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';

export const ForgotPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Steps: 'REQUEST_LINK' | 'LINK_SENT' | 'VERIFYING_TOKEN' | 'RESET_PASSWORD' | 'SUCCESS' | 'TOKEN_EXPIRED'
  const [step, setStep] = useState('REQUEST_LINK');

  // Input states
  const [identifier, setIdentifier] = useState('');
  const [token, setToken] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [generatedResetUrl, setGeneratedResetUrl] = useState('');

  // Password fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Status states
  const [loading, setLoading] = useState(false);
  const [tokenError, setTokenError] = useState('');

  const ownerPhone = import.meta.env.VITE_OWNER_PHONE || '9209184035';

  // 1. Automatic Token Detection from URL on Mount
  useEffect(() => {
    const tokenFromUrl = searchParams.get('token');
    if (tokenFromUrl && tokenFromUrl.trim()) {
      verifyToken(tokenFromUrl.trim());
    }
  }, [searchParams]);

  // Server-side Token Verification
  const verifyToken = async (rawToken) => {
    setLoading(true);
    setStep('VERIFYING_TOKEN');
    try {
      const res = await api.get(`/auth/verify-reset-token?token=${encodeURIComponent(rawToken)}`);
      if (res?.data?.valid) {
        setToken(rawToken);
        setAccountHolder(res.data.name || '');
        setStep('RESET_PASSWORD');
      } else {
        setTokenError(res?.message || 'Invalid or expired password reset token.');
        setStep('TOKEN_EXPIRED');
      }
    } catch (err) {
      setTokenError(err.response?.data?.message || 'Invalid or expired password reset token.');
      setStep('TOKEN_EXPIRED');
    } finally {
      setLoading(false);
    }
  };

  // 2. Request Password Reset Link (via Mobile Number or Email)
  const handleRequestReset = async (e) => {
    e.preventDefault();
    const cleanInput = identifier.trim();

    if (!cleanInput) {
      toast.error('कृपया आपला नोंदणीकृत मोबाइल नंबर प्रविष्ट करा.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', {
        phone: cleanInput,
        mobileNumber: cleanInput,
        email: cleanInput.includes('@') ? cleanInput : undefined,
      });

      if (res?.data?.deliveryConfigured === false) {
        setStep('NO_DELIVERY_PROVIDER');
      } else {
        setStep('LINK_SENT');
        toast.success(res.message || 'पासवर्ड रीसेट विनंती स्वीकारली.');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'पासवर्ड रीसेट विनंती पाठवता आली नाही.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  // 3. Set New Password
  const handleResetPassword = async (e) => {
    e.preventDefault();

    if (!token) {
      toast.error('रीसेट टोकन उपलब्ध नाही. कृपया नवीन लिंक मिळवा.');
      setStep('TOKEN_EXPIRED');
      return;
    }

    if (newPassword.length < 6) {
      toast.error('नवीन पासवर्ड किमान ६ अक्षरे किंवा अंकांचा असावा.');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('दोन्ही पासवर्ड जुळत नाहीत.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/reset-password', {
        token,
        newPassword,
      });

      toast.success(res.message || 'पासवर्ड यशस्वीरीत्या बदलला!');
      setStep('SUCCESS');
    } catch (err) {
      const msg = err.response?.data?.message || 'Invalid or expired password reset token.';
      toast.error(msg);
      if (msg.includes('expired') || msg.includes('Invalid')) {
        setTokenError(msg);
        setStep('TOKEN_EXPIRED');
      }
    } finally {
      setLoading(false);
    }
  };

  const whatsappOwnerUrl = `https://wa.me/91${ownerPhone}?text=${encodeURIComponent('नमस्कार, मी बारामतीचा डबेवाला ॲपचा पासवर्ड / पिन विसरलो आहे. कृपया मदत करा.')}`;

  return (
    <div
      className="min-h-[85vh] flex items-center justify-center p-3 sm:p-6 font-marathi select-none selection:bg-[#D70D2E] selection:text-white overflow-x-hidden"
      style={{
        background: 'radial-gradient(ellipse at 50% 20%, #4A200E 0%, #2B1208 55%, #180803 100%)',
      }}
    >
      <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-[24px] sm:rounded-[26px] overflow-hidden shadow-2xl shadow-black/50 border border-[#9B521F]/30 transition-all">
        {/* ========================================================
            TOP BRAND HEADER
           ======================================================== */}
        <section
          className="relative min-h-[170px] sm:min-h-[185px] p-5 sm:p-6 flex flex-col items-center justify-center text-center text-white overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, #6A3216 0%, #2B1208 100%)',
          }}
        >
          {/* Subtle warm glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 rounded-full bg-[#FFC533]/15 blur-2xl pointer-events-none" />

          {/* Logo Badge */}
          <Link to="/" className="relative mb-2 shrink-0 group">
            <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#FFC533] border-[3px] border-[#D70D2E] shadow-md flex items-center justify-center transition-transform group-hover:scale-105">
              <UtensilsCrossed className="w-6 h-6 sm:w-7 sm:h-7 text-[#D70D2E]" strokeWidth={2.5} />
            </div>
            <div className="absolute -inset-1 rounded-full border border-[#FFC533]/40 pointer-events-none" />
          </Link>

          <h1 className="text-2xl sm:text-[28px] font-black text-white tracking-wide drop-shadow-md leading-none mt-1">
            डबेवाला
          </h1>
          <p className="text-xs sm:text-sm font-bold text-amber-100 tracking-normal mt-0.5">
            बारामतीचा डबेवाला – पासवर्ड रीसेट
          </p>
          <div className="mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-[#D70D2E] text-white border border-[#FFC533]/40 shadow-xs">
            शाखा नं. ११
          </div>
        </section>

        {/* ========================================================
            CARD BODY
           ======================================================== */}
        <div className="p-5 sm:p-7 bg-white dark:bg-slate-900">
          {/* STEP 0: TOKEN VERIFICATION IN PROGRESS */}
          {step === 'VERIFYING_TOKEN' && (
            <div className="text-center py-8 space-y-4">
              <div className="w-12 h-12 border-3 border-[#D70D2E] border-t-transparent rounded-full animate-spin mx-auto" />
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                रीसेट टोकन पडताळत आहे...
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-300">
                सुरक्षेसाठी टोकन तपासणी सुरू आहे, कृपया थांबा.
              </p>
            </div>
          )}

          {/* STEP 1: REQUEST RESET LINK */}
          {step === 'REQUEST_LINK' && (
            <div className="space-y-4">
              <div className="text-center mb-5">
                <h2 className="text-xl sm:text-[22px] font-extrabold text-gray-900 dark:text-white leading-tight">
                  पासवर्ड विसरलात?
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-300 mt-1">
                  आपला नोंदणीकृत मोबाइल नंबर टाका
                </p>
              </div>

              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                    नोंदणीकृत मोबाइल नंबर (Mobile Number)
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center gap-1.5 pointer-events-none text-gray-500 dark:text-gray-300">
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
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="१०-अंकी मोबाइल नंबर"
                      className="w-full pl-17 pr-4 h-[48px] sm:h-[50px] bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm font-medium placeholder:text-[#556159] focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#D70D2E]/25 focus:border-[#D70D2E] transition-all"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[48px] sm:h-[50px] bg-[#D70D2E] hover:bg-[#b50a24] active:scale-[0.99] text-white font-extrabold text-sm sm:text-base rounded-xl transition-all shadow-md shadow-[#D70D2E]/25 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>तपासत आहे...</span>
                    </>
                  ) : (
                    <span>रीसेट लिंक मिळवा →</span>
                  )}
                </button>
              </form>

              {/* WhatsApp Help Option */}
              <div className="pt-2 text-center">
                <a
                  href={whatsappOwnerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#1E7E34] dark:text-emerald-400 hover:underline py-1"
                >
                  <span>पिन विसरलात? थेट मालकांशी संपर्क करा (WhatsApp)</span>
                </a>
              </div>

              <div className="pt-3 border-t border-gray-100 dark:border-slate-800 text-center">
                <Link
                  to="/login"
                  className="text-xs font-bold text-gray-500 hover:text-[#D70D2E] dark:text-gray-300 transition-colors"
                >
                  ← लॉगिन पृष्ठावर परत जा (Back to Login)
                </Link>
              </div>
            </div>
          )}

          {/* STEP 2A: LINK SENT NOTIFICATION (WHEN PROVIDER IS ACTIVE) */}
          {step === 'LINK_SENT' && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/50 text-[#1E7E34] dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
                  रीसेट लिंक पाठवली आहे!
                </h2>
                <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                  आपला नंबर नोंदणीकृत असल्यास व्हॉट्सॲपवर पासवर्ड रीसेट लिंक पाठवण्यात आली आहे. कृपया आपला व्हॉट्सॲप मेसेज तपासून त्या लिंकवर क्लिक करा.
                </p>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 text-left space-y-1">
                <div className="font-bold">⏰ वेळ मर्यादा: १५ मिनिटे</div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                  सुरक्षेसाठी ही लिंक फक्त एकदाच वापरता येईल.
                </div>
              </div>

              <div className="pt-2 text-center space-y-2">
                <Link
                  to="/login"
                  className="w-full h-[48px] bg-[#D70D2E] hover:bg-[#b50a24] text-white font-extrabold text-sm rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  ← लॉगिन पृष्ठावर परत जा
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStep('REQUEST_LINK');
                    setIdentifier('');
                  }}
                  className="text-xs text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                >
                  दुसरा नंबर वापरायचा आहे? (Try another number)
                </button>
              </div>
            </div>
          )}

          {/* STEP 2B: NO DELIVERY PROVIDER CONFIGURED */}
          {step === 'NO_DELIVERY_PROVIDER' && (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-800">
                <AlertCircle className="w-8 h-8" />
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
                  एसएमएस / व्हॉट्सॲप सेवा उपलब्ध नाही
                </h2>
                <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                  मेस सिस्टीममध्ये स्वयंचलित एसएमएस किंवा व्हॉट्सॲप गेटवे सक्रिय नाही. आपला पिन किंवा पासवर्ड रीसेट करण्यासाठी थेट मेस मालकाशी संपर्क साधा.
                </p>
              </div>

              <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 text-xs text-gray-700 dark:text-gray-300 text-left space-y-1.5">
                <div className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#D70D2E]" />
                  <span>मेस हेल्पलाइन / मालक संपर्क:</span>
                </div>
                <div className="text-sm font-extrabold text-[#D70D2E]">
                  +91 {ownerPhone}
                </div>
              </div>

              {/* Direct WhatsApp Contact Button */}
              <a
                href={whatsappOwnerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-[48px] bg-[#1E7E34] hover:bg-[#155724] text-white font-extrabold text-sm rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>थेट मालकांशी संपर्क करा (WhatsApp)</span>
              </a>

              <div className="pt-2 text-center space-y-2">
                <Link
                  to="/login"
                  className="block text-xs font-bold text-gray-500 hover:text-[#D70D2E] dark:text-gray-300 transition-colors"
                >
                  ← लॉगिन पृष्ठावर परत जा
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStep('REQUEST_LINK');
                    setIdentifier('');
                  }}
                  className="text-xs text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                >
                  दुसरा नंबर वापरायचा आहे? (Try another number)
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: RESET PASSWORD FORM */}
          {step === 'RESET_PASSWORD' && (
            <div className="space-y-4">
              <div className="text-center mb-5">
                <h2 className="text-xl sm:text-[22px] font-extrabold text-gray-900 dark:text-white leading-tight">
                  नवीन पासवर्ड सेट करा
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-300 mt-1">
                  {accountHolder ? `${accountHolder} यांच्या खात्यासाठी` : 'नवीन पासवर्ड किंवा PIN प्रविष्ट करा'}
                </p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-4">
                {/* New Password */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                    नवीन पासवर्ड (New Password)
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center pointer-events-none text-gray-600">
                      <Lock className="w-4 h-4 text-[#9B521F]" />
                    </div>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="किमान ६ अक्षरे किंवा अंक"
                      className="w-full pl-10 pr-11 h-[48px] sm:h-[50px] bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm font-medium placeholder:text-[#556159] focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#D70D2E]/25 focus:border-[#D70D2E] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-2.5 p-2 text-gray-600 hover:text-gray-600 dark:hover:text-gray-200 focus:outline-none"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm Password */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                    पासवर्डची पुष्टी करा (Confirm Password)
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center pointer-events-none text-gray-600">
                      <Lock className="w-4 h-4 text-[#9B521F]" />
                    </div>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="नवीन पासवर्ड पुन्हा प्रविष्ट करा"
                      className="w-full pl-10 pr-11 h-[48px] sm:h-[50px] bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm font-medium placeholder:text-[#556159] focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#D70D2E]/25 focus:border-[#D70D2E] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-2.5 p-2 text-gray-600 hover:text-gray-600 dark:hover:text-gray-200 focus:outline-none"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Inline Validation Warnings */}
                {confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    ⚠️ दोन्ही पासवर्ड जुळत नाहीत (Passwords do not match)
                  </p>
                )}
                {newPassword && newPassword.length < 6 && (
                  <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    ℹ️ पासवर्ड किमान ६ अक्षरे किंवा अंकांचा असावा.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading || newPassword.length < 6 || newPassword !== confirmPassword}
                  className="w-full h-[48px] sm:h-[50px] bg-[#D70D2E] hover:bg-[#b50a24] active:scale-[0.99] text-white font-extrabold text-sm sm:text-base rounded-xl transition-all shadow-md shadow-[#D70D2E]/25 flex items-center justify-center gap-2 disabled:opacity-75 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>पासवर्ड बदलत आहे...</span>
                    </>
                  ) : (
                    <span>पासवर्ड जतन करा (Save Password) →</span>
                  )}
                </button>
              </form>

              <div className="pt-3 border-t border-gray-100 dark:border-slate-800 text-center">
                <Link
                  to="/login"
                  className="text-xs font-bold text-gray-500 hover:text-[#D70D2E] dark:text-gray-300 transition-colors"
                >
                  रद्द करा (Cancel)
                </Link>
              </div>
            </div>
          )}

          {/* STEP 4: SUCCESS */}
          {step === 'SUCCESS' && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/60 text-[#1E7E34] dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto border-2 border-emerald-300 dark:border-emerald-700">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
                  पासवर्ड यशस्वीरीत्या बदलला!
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-300 leading-relaxed">
                  आपला नवीन पासवर्ड सक्रिय झाला आहे. आता आपण थेट लॉगिन करू शकता.
                </p>
              </div>

              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full h-[48px] bg-[#D70D2E] hover:bg-[#b50a24] text-white font-extrabold text-sm rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-4"
              >
                <span>लॉगिन करा (Proceed to Login) →</span>
              </button>
            </div>
          )}

          {/* STEP 5: TOKEN EXPIRED / INVALID */}
          {step === 'TOKEN_EXPIRED' && (
            <div className="text-center py-6 space-y-4">
              <div className="w-14 h-14 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-900/60">
                <AlertCircle className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
                  रीसेट लिंक कालबाह्य झाली आहे
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-300 leading-relaxed">
                  {tokenError || 'ही पासवर्ड रीसेट लिंक अमान्य आहे किंवा तिचा १५ मिनिटांचा वेळ संपला आहे.'}
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep('REQUEST_LINK');
                    setToken('');
                    setTokenError('');
                  }}
                  className="w-full h-[48px] bg-[#D70D2E] hover:bg-[#b50a24] text-white font-extrabold text-sm rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>नवीन रीसेट लिंक मिळवा (Request New Link)</span>
                </button>

                <a
                  href={whatsappOwnerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-[44px] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
                >
                  <span>थेट मालकांशी बोला (Contact Owner on WhatsApp)</span>
                </a>
              </div>

              <div className="pt-2 text-center">
                <Link
                  to="/login"
                  className="text-xs font-bold text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                >
                  ← लॉगिन पृष्ठावर जा
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
