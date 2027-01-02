import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  Clock,
  UtensilsCrossed,
  ShieldCheck,
  UserCheck,
  AlertCircle,
  ArrowLeft,
  Globe,
  Sparkles,
  CheckCircle2,
  MessageCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, {
  checkServerHealth,
  ensureServerAwake,
  isServerWakeActive,
  triggerBackgroundWakeup,
  executeQueuedLogin,
} from '../../services/api';
import { ColdStartBanner } from '../../components/common/StatePrimitives';
import { PwaInstallBanner } from '../../components/common/PwaInstallBanner';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { normalizeIndianMobileInput, isValidIndianMobile } from '../../utils/phone';

export const LoginPage = () => {
  const [roleTab, setRoleTab] = useState('CUSTOMER'); // 'CUSTOMER' | 'ADMIN'
  const [autoSwitchedAdminFromRemembered, setAutoSwitchedAdminFromRemembered] = useState(false);
  const [needsCustomerTabSwitch, setNeedsCustomerTabSwitch] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [wakingForLogin, setWakingForLogin] = useState(false);
  const [checkingServer, setCheckingServer] = useState(false);
  const [canRetryConnection, setCanRetryConnection] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const loginSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);
  const latestCredentialsRef = useRef({ identifier: '', password: '', roleTab: 'CUSTOMER' });

  // Pending approval notice modal for newly registered customers
  const [pendingNotice, setPendingNotice] = useState(null);

  const navigate = useNavigate();
  const { login } = useAuth();
  const { toggleLang, isMarathi } = useLanguage();

  useEffect(() => {
    isMountedRef.current = true;
    triggerBackgroundWakeup();
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    latestCredentialsRef.current = { identifier, password, roleTab };
  }, [identifier, password, roleTab]);

  // Load remembered identifier on mount
  useEffect(() => {
    const savedIdentifier = localStorage.getItem('messmate_remembered_identifier');
    if (savedIdentifier) {
      setIdentifier(savedIdentifier);
      setRememberMe(true);
      if (savedIdentifier.includes('@')) {
        setRoleTab('ADMIN');
        setAutoSwitchedAdminFromRemembered(true);
      }
    }
  }, []);

  const handleWakeServer = async () => {
    setCheckingServer(true);
    setErrorMessage('');
    const result = await checkServerHealth({ timeoutMs: 20000 });
    setCheckingServer(false);
    if (result.ok) {
      setCanRetryConnection(false);
      setErrorMessage('');
      toast.success(
        isMarathi
          ? 'सर्व्हर तयार आहे! आता लॉगिन करा.'
          : 'Server is awake and ready. You can log in now.'
      );
    } else {
      const msg = result.isTimeout || result.isRateLimited || result.isWakingUp
        ? isMarathi
          ? 'मोफत सर्व्हर स्लीप मोडमधून सुरू होत आहे किंवा तात्पुरता व्यस्त आहे. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.'
          : 'Free server is waking up from sleep mode or temporarily busy. Please wait a few seconds and retry.'
        : isMarathi
        ? 'सर्व्हरशी संपर्क होऊ शकला नाही. कृपया इंटरनेट तपासा.'
        : 'Unable to connect to the server. Please check your connection.';
      setCanRetryConnection(true);
      setErrorMessage(msg);
    }
  };

  // Handle Login Submit (waits for shared 90s wake-up when server is sleeping; never retries 401/403/429)
  const handleLogin = async (e) => {
    e.preventDefault();
    if (loginSubmittingRef.current || loading || wakingForLogin) return;

    setErrorMessage('');
    setCanRetryConnection(false);
    setNeedsCustomerTabSwitch(false);

    const cleanInput = identifier.trim();

    if (!cleanInput) {
      setErrorMessage(
        isMarathi
          ? 'कृपया आपला मोबाइल नंबर किंवा ईमेल प्रविष्ट करा.'
          : 'Please enter your mobile number or email.'
      );
      return;
    }

    if (!password) {
      setErrorMessage(
        isMarathi
          ? 'कृपया आपला पासवर्ड किंवा पिन प्रविष्ट करा.'
          : 'Please enter your password or PIN.'
      );
      return;
    }

    // If customer role tab, validate 10-digit Indian mobile number
    let finalIdentifier = cleanInput;
    if (roleTab === 'CUSTOMER' && !cleanInput.includes('@') && !/^BMW-/i.test(cleanInput)) {
      const normalizedPhone = normalizeIndianMobileInput(cleanInput);
      if (!isValidIndianMobile(normalizedPhone)) {
        setErrorMessage(
          isMarathi
            ? 'कृपया ६, ७, ८ किंवा ९ ने सुरू होणारा वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.'
            : 'Please enter a valid 10-digit Indian mobile number starting with 6-9.'
        );
        return;
      }
      finalIdentifier = normalizedPhone;
    }

    loginSubmittingRef.current = true;

    const getLatestLoginPayload = () => {
      const latest = latestCredentialsRef.current;
      const rawId = (latest.identifier || finalIdentifier).trim();
      const mode = latest.roleTab || roleTab;
      const resolvedId =
        mode === 'CUSTOMER' && !rawId.includes('@') && !/^BMW-/i.test(rawId)
          ? normalizeIndianMobileInput(rawId) || finalIdentifier
          : rawId;
      const resolvedPhone = normalizeIndianMobileInput(resolvedId);
      return {
        emailOrPhone: resolvedId,
        phone: resolvedPhone || resolvedId,
        password: latest.password || password,
        loginMode: mode,
      };
    };

    const submitLoginOnce = (payload) => api.post('/auth/login', payload);

    const handleSuccess = (res) => {
      if (rememberMe) {
        localStorage.setItem('messmate_remembered_identifier', finalIdentifier);
      } else {
        localStorage.removeItem('messmate_remembered_identifier');
      }

      login(res.data.token, res.data.user);

      const welcomeName =
        res.data.user.customer?.name ||
        (res.data.user.role === 'SUPER_ADMIN' || res.data.user.role === 'ADMIN'
          ? isMarathi
            ? 'व्यवस्थापक'
            : 'Admin'
          : res.data.user.staff?.name ||
            (isMarathi ? 'वापरकर्ता' : 'User'));

      toast.success(
        isMarathi
          ? `स्वागत आहे, ${welcomeName}!`
          : `Welcome, ${welcomeName}!`
      );

      if (
        res.data.mustChangePassword ||
        res.data.user?.mustChangePassword ||
        res.data.user?.customer?.mustChangePassword
      ) {
        navigate('/change-password');
      } else if (['SUPER_ADMIN', 'ADMIN'].includes(res.data.user.role)) {
        navigate('/admin/dashboard');
      } else if (res.data.user.role === 'STAFF') {
        navigate('/staff/dashboard');
      } else {
        navigate('/customer/dashboard');
      }
    };

    try {
      let wakeFailed = false;
      const outcome = await executeQueuedLogin({
        submitLogin: submitLoginOnce,
        getPayload: getLatestLoginPayload,
        ensureAwakeFn: ensureServerAwake,
        onWaitingChange: (waiting) => {
          if (isMountedRef.current) setWakingForLogin(waiting);
        },
        onSubmittingChange: (submitting) => {
          if (isMountedRef.current) setLoading(submitting);
        },
        onWakeFailure: (wakeRes) => {
          wakeFailed = true;
          if (!isMountedRef.current || wakeRes?.aborted) return;
          setCanRetryConnection(true);
          setErrorMessage(
            isMarathi
              ? 'सर्व्हर ९० सेकंदांनंतरही प्रतिसाद देत नाही. कृपया पुन्हा प्रयत्न करा.'
              : 'Server is still unavailable after 90 seconds. Please try again.'
          );
        },
      });

      if (!isMountedRef.current || wakeFailed || !outcome?.submitted) {
        return;
      }

      const res = outcome.response;
      if (res?.data?.token) {
        handleSuccess(res);
      }
    } catch (err) {
      const resp = err.response?.data;
      if (resp?.code === 'PENDING_APPROVAL' && roleTab !== 'ADMIN') {
        setPendingNotice({
          name: resp.customer?.name,
          phone: resp.customer?.phone,
          message: resp.message,
        });
      } else if (resp?.code === 'ADMIN_ROLE_REQUIRED') {
        setNeedsCustomerTabSwitch(true);
        setErrorMessage(
          isMarathi
            ? 'हे विद्यार्थी / ग्राहक खाते आहे. कृपया विद्यार्थी / ग्राहक लॉगिनवर स्विच करा.'
            : 'This is a Customer account. Please switch to Customer Login.'
        );
      } else if (resp?.code === 'INVALID_MOBILE_FORMAT') {
        setErrorMessage(
          isMarathi
            ? 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा (६, ७, ८ किंवा ९ ने सुरू होणारा).'
            : 'Please enter a valid 10-digit Indian mobile number.'
        );
      } else if (resp?.code === 'ACCOUNT_NOT_FOUND') {
        setErrorMessage(
          isMarathi
            ? 'या मोबाइल नंबरवर खाते आढळले नाही. कृपया प्रथम नवीन नोंदणी करा.'
            : 'No account found for this mobile number. Please register first.'
        );
      } else if (resp?.code === 'INVALID_PASSWORD') {
        setErrorMessage(
          isMarathi
            ? 'प्रविष्ट केलेला पासवर्ड चुकीचा आहे. कृपया अचूक पासवर्ड टाका.'
            : 'Incorrect password. Please enter the correct password.'
        );
      } else if (resp?.code === 'ACCOUNT_DISABLED' || resp?.code === 'STAFF_DISABLED') {
        setErrorMessage(
          err.message ||
            (isMarathi
              ? 'आपले खाते निष्क्रिय किंवा स्थगित आहे. कृपया व्यवस्थापकाशी संपर्क साधा.'
              : 'Your account is disabled or suspended. Please contact management.')
        );
      } else if (err.isRateLimited || err.status === 429) {
        setErrorMessage(
          err.message ||
            (isMarathi
              ? 'खूप जास्त विनंत्या पाठवल्या आहेत. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.'
              : 'Too many requests. Please wait a moment and try again.')
        );
      } else if (err.isTimeout) {
        setCanRetryConnection(true);
        setErrorMessage(
          isMarathi
            ? 'सर्व्हर सुरू होण्यास जास्त वेळ लागत आहे (Timeout). कृपया पुन्हा प्रयत्न करा.'
            : 'Server request timed out while waking up. Please try again.'
        );
      } else if (!err.response || err.isConnectionError) {
        const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setCanRetryConnection(true);
        setErrorMessage(
          isBrowserOffline
            ? isMarathi
              ? 'इंटरनेट कनेक्शन बंद आहे. कृपया नेटवर्क तपासा आणि पुन्हा प्रयत्न करा.'
              : 'No internet connection detected. Please check your network and try again.'
            : isMarathi
            ? 'सर्व्हरशी संपर्क होऊ शकला नाही. कृपया काही सेकंदांनी पुन्हा प्रयत्न करा.'
            : 'Unable to reach the server. Please wait a few seconds and try again.'
        );
      } else if (
        resp?.code === 'DATABASE_UNAVAILABLE' ||
        resp?.code === 'SERVICE_CONFIGURATION_ERROR' ||
        resp?.code === 'AUTH_SERVICE_MISCONFIGURED' ||
        (err.status >= 500)
      ) {
        setCanRetryConnection(true);
        setErrorMessage(
          err.message ||
            (isMarathi
              ? 'सर्व्हर तात्पुरता उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.'
              : 'Service temporarily unavailable. Please try again shortly.')
        );
      } else {
        setErrorMessage(
          err.message ||
            resp?.message ||
            (isMarathi
              ? 'लॉगिन अयशस्वी झाले. कृपया तपशील तपासा.'
              : 'Login failed. Please check your details.')
        );
      }
    } finally {
      loginSubmittingRef.current = false;
      if (isMountedRef.current) {
        setWakingForLogin(false);
        setLoading(false);
      }
    }
  };

  const handleSwitchToCustomerTab = () => {
    const normalizedPhone = normalizeIndianMobileInput(identifier);
    if (isValidIndianMobile(normalizedPhone)) {
      setIdentifier(normalizedPhone);
    }
    setRoleTab('CUSTOMER');
    setAutoSwitchedAdminFromRemembered(false);
    setNeedsCustomerTabSwitch(false);
    setErrorMessage('');
  };

  const showCustomerTabSuggestion =
    roleTab === 'ADMIN' &&
    !identifier.includes('@') &&
    isValidIndianMobile(normalizeIndianMobileInput(identifier));

  const ownerPhone = import.meta.env.VITE_OWNER_PHONE || '9209184035';
  const whatsappHelpUrl = `https://wa.me/91${ownerPhone}?text=${encodeURIComponent(
    isMarathi
      ? 'नमस्कार, मी बारामती मेसवाला (MessMate) ॲपचा पासवर्ड / पिन विसरलो आहे. कृपया मदत करा.'
      : 'Hello, I forgot my MessMate (Baramati Messwala) password / PIN. Please help.'
  )}`;

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-3 sm:p-6 font-marathi select-none selection:bg-[#d6112b] selection:text-white overflow-x-hidden relative"
      style={{
        background: 'radial-gradient(ellipse at 50% 15%, #4A200E 0%, #2B1208 55%, #180803 100%)',
      }}
    >
      {/* Subtle food aroma / warm culinary ambient glows */}
      <div className="absolute top-10 left-10 w-72 h-72 rounded-full bg-[#ffc933]/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 rounded-full bg-[#d6112b]/15 blur-3xl pointer-events-none" />

      {/* Main Card Container */}
      <div className="w-full max-w-[430px] bg-white dark:bg-[#1E0E07] rounded-[24px] sm:rounded-[28px] overflow-hidden shadow-2xl shadow-black/60 border border-[#9B521F]/40 transition-all relative z-10">
        <PwaInstallBanner />
        
        {/* ========================================================
            TOP BAR: Navigation Back & Language Switcher
           ======================================================== */}
        <div className="bg-[#381A0B] px-4 py-2.5 flex items-center justify-between border-b border-amber-900/30 text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-amber-200/90 hover:text-white transition-colors font-bold font-marathi"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'मुख्यपृष्ठ' : 'Back to Home'}</span>
          </Link>

          <button
            onClick={toggleLang}
            title={isMarathi ? 'Switch to English' : 'मराठीमध्ये बदला'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/30 hover:bg-black/50 text-amber-200 border border-amber-500/30 transition-colors font-bold text-[11px]"
          >
            <Globe className="w-3 h-3 text-[#ffc933]" />
            <span>{isMarathi ? 'English' : 'मराठी'}</span>
          </button>
        </div>

        {/* ========================================================
            BRAND HEADER: Dark Brown Gradient with Golden Highlights
           ======================================================== */}
        <section
          className="relative min-h-[195px] sm:min-h-[210px] p-5 sm:p-6 flex flex-col items-center justify-center text-center text-white overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, #5A2710 0%, #2B1208 100%)',
          }}
        >
          {/* Subtle warm halo behind emblem */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 rounded-full bg-[#ffc933]/15 blur-2xl pointer-events-none" />

          {/* Official Logo or Circular Emblem Badge */}
          <div className="relative mb-2 shrink-0">
            <div className="relative w-16 h-16 flex items-center justify-center">
              <img
                src="/images/baramati-logo.png"
                alt={isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
                className="w-16 h-16 object-contain drop-shadow-md"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  if (e.currentTarget.nextElementSibling) {
                    e.currentTarget.nextElementSibling.style.display = 'flex';
                  }
                }}
              />
              {/* Fallback emblem with utensils icon if logo file is pending upload */}
              <div
                style={{ display: 'none' }}
                className="w-15 h-15 rounded-full bg-[#ffc933] border-[3px] border-[#d6112b] shadow-lg flex-col items-center justify-center transition-transform hover:scale-105"
              >
                <UtensilsCrossed className="w-7 h-7 text-[#d6112b]" strokeWidth={2.5} />
              </div>
            </div>
          </div>

          {/* Business Name & App Title */}
          <h1 className="text-2xl sm:text-[28px] font-black text-white tracking-tight drop-shadow-md leading-tight mt-1 font-marathi">
            {isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
          </h1>

          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs sm:text-sm font-bold text-amber-100 font-sans tracking-wide">
              MessMate
            </span>
          </div>

          {/* Tagline */}
          <p className="text-xs sm:text-[13px] font-bold text-[#ffc933] italic mt-1 font-marathi">
            "{isMarathi ? 'घरगुती चव, विश्वासाची सेवा!' : 'Homestyle Taste, Trusted Service!'}"
          </p>
        </section>

        {/* ========================================================
            LOGIN FORM SECTION: Warm Cream / Clean Modern Card
           ======================================================== */}
        <section className="p-5 sm:p-7 bg-[#FFFDF9] dark:bg-[#1E0E07]">
          
          {/* Role Switcher Tabs */}
          <div className="grid grid-cols-2 p-1 bg-[#FAF6ED] dark:bg-[#2B140A] rounded-xl border border-[#E8DFD0] dark:border-[#3E1D0E] mb-5">
            <button
              type="button"
              onClick={() => {
                setRoleTab('CUSTOMER');
                setAutoSwitchedAdminFromRemembered(false);
                setNeedsCustomerTabSwitch(false);
                setErrorMessage('');
              }}
              className={`py-2 text-xs sm:text-sm font-black rounded-lg transition-all flex items-center justify-center gap-1.5 font-marathi cursor-pointer ${
                roleTab === 'CUSTOMER'
                  ? 'bg-white dark:bg-[#3E1D0E] text-[#d6112b] dark:text-[#ffc933] shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'विद्यार्थी / ग्राहक' : 'Student / Customer'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoleTab('ADMIN');
                setAutoSwitchedAdminFromRemembered(false);
                setNeedsCustomerTabSwitch(false);
                setErrorMessage('');
              }}
              className={`py-2 text-xs sm:text-sm font-black rounded-lg transition-all flex items-center justify-center gap-1.5 font-marathi cursor-pointer ${
                roleTab === 'ADMIN'
                  ? 'bg-white dark:bg-[#3E1D0E] text-[#d6112b] dark:text-[#ffc933] shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'व्यवस्थापक (Admin)' : 'Admin / Staff'}</span>
            </button>
          </div>

          <div className="mb-4">
            <ColdStartBanner onManualRetry={handleWakeServer} />
          </div>

          {/* Inline Error Banner if error exists */}
          {errorMessage && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl space-y-2 text-xs text-red-700 dark:text-red-300 font-bold font-marathi animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{errorMessage}</span>
              </div>
              {needsCustomerTabSwitch && (
                <button
                  type="button"
                  onClick={handleSwitchToCustomerTab}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#d6112b] hover:bg-[#b50e24] text-white text-xs font-bold cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'विद्यार्थी / ग्राहक लॉगिनवर जा' : 'Switch to Customer Login'}</span>
                </button>
              )}
              {canRetryConnection && (
                <button
                  type="button"
                  onClick={handleWakeServer}
                  disabled={checkingServer}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {checkingServer && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isMarathi ? 'सर्व्हर स्थिती तपासा / पुन्हा प्रयत्न करा' : 'Check Server / Retry'}</span>
                </button>
              )}
            </div>
          )}

          {/* PRIMARY LOGIN FORM */}
          <form onSubmit={handleLogin} className="space-y-4">
            
            {/* Input 1: Identifier (Mobile Number or Email) */}
            <div>
              <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5 font-marathi">
                {roleTab === 'CUSTOMER'
                  ? (isMarathi ? 'नोंदणीकृत मोबाइल नंबर' : 'Registered Mobile Number')
                  : (isMarathi ? 'ईमेल किंवा मोबाइल नंबर' : 'Email or Mobile Number')}
              </label>
              
              <div className="relative flex items-center">
                {roleTab === 'CUSTOMER' ? (
                  <div className="flex items-center w-full h-[48px] sm:h-[50px] bg-white dark:bg-[#281309] border border-stone-200 dark:border-[#4A200E] rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-[#d6112b]/25 focus-within:border-[#d6112b] transition-all">
                    <div className="flex items-center gap-1.5 pl-3 pr-2.5 h-full bg-[#FAF6ED]/80 dark:bg-[#3E1D0E] border-r border-stone-200 dark:border-[#4A200E] shrink-0 select-none">
                      <Phone className="w-4 h-4 text-[#9B521F] shrink-0" />
                      <span className="text-xs font-bold text-stone-700 dark:text-stone-300 font-sans">
                        +91
                      </span>
                    </div>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={16}
                      required
                      autoComplete="tel"
                      value={identifier}
                      onChange={(e) => {
                        const clean = normalizeIndianMobileInput(e.target.value);
                        setIdentifier(clean);
                        if (errorMessage) setErrorMessage('');
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        const clean = normalizeIndianMobileInput(pasted);
                        if (clean) {
                          e.preventDefault();
                          setIdentifier(clean);
                          if (errorMessage) setErrorMessage('');
                        }
                      }}
                      placeholder={isMarathi ? '१०-अंकी मोबाइल नंबर' : '10-digit mobile number'}
                      className="flex-1 min-w-0 h-full px-3 bg-transparent text-stone-900 dark:text-white text-sm font-medium placeholder:text-[#556159] dark:placeholder:text-stone-300 focus:outline-none font-sans"
                    />
                  </div>
                ) : (
                  <>
                    <div className="absolute left-3.5 flex items-center pointer-events-none text-stone-600">
                      {identifier.includes('@') ? (
                        <Mail className="w-4 h-4 text-[#9B521F]" />
                      ) : (
                        <Phone className="w-4 h-4 text-[#9B521F]" />
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => {
                        const val = e.target.value;
                        setIdentifier(val);
                        if (autoSwitchedAdminFromRemembered && !val.trim()) {
                          setRoleTab('CUSTOMER');
                          setAutoSwitchedAdminFromRemembered(false);
                        }
                        if (needsCustomerTabSwitch) setNeedsCustomerTabSwitch(false);
                        if (errorMessage) setErrorMessage('');
                      }}
                      placeholder={isMarathi ? 'admin@baramatimesswala.com किंवा फोन' : 'Email or mobile number'}
                      className="w-full pl-10 pr-4 h-[48px] sm:h-[50px] bg-white dark:bg-[#281309] border border-stone-200 dark:border-[#4A200E] rounded-xl text-stone-900 dark:text-white text-sm font-medium placeholder:text-[#556159] dark:placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-[#d6112b]/25 focus:border-[#d6112b] transition-all"
                    />
                  </>
                )}
              </div>
              {showCustomerTabSuggestion && !needsCustomerTabSwitch && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs font-marathi">
                  <span className="text-amber-900 dark:text-amber-200 font-bold">
                    {isMarathi
                      ? 'विद्यार्थी / ग्राहक खाते आहे का?'
                      : 'Logging in as a Customer?'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSwitchToCustomerTab}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#d6112b] hover:bg-[#b50e24] text-white font-bold text-[11px] cursor-pointer transition-colors"
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>{isMarathi ? 'विद्यार्थी / ग्राहक लॉगिनवर जा' : 'Switch to Customer Login'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Input 2: Password / PIN */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 font-marathi">
                  {roleTab === 'CUSTOMER'
                    ? (isMarathi ? 'पासवर्ड' : 'Password')
                    : (isMarathi ? 'पासवर्ड' : 'Password')}
                </label>
                
                {/* Forgot Password Link */}
                <Link
                  to="/forgot-password"
                  className="text-xs font-bold text-[#d6112b] hover:text-[#b50e24] dark:text-[#ffc933] transition-colors font-marathi"
                >
                  {isMarathi ? 'पासवर्ड विसरलात?' : 'Forgot Password?'}
                </Link>
              </div>

              <div className="relative flex items-center">
                <div className="absolute left-3.5 flex items-center pointer-events-none text-stone-600">
                  <Lock className="w-4 h-4 text-[#9B521F]" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    roleTab === 'CUSTOMER'
                      ? (isMarathi ? 'आपला पासवर्ड किंवा पिन टाका' : 'Enter PIN or password')
                      : (isMarathi ? 'व्यवस्थापक / कर्मचारी पासवर्ड टाका' : 'Enter Admin / Staff password')
                  }
                  className="w-full pl-10 pr-11 h-[48px] sm:h-[50px] bg-white dark:bg-[#281309] border border-stone-200 dark:border-[#4A200E] rounded-xl text-stone-900 dark:text-white text-sm font-medium placeholder:text-[#556159] dark:placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-[#d6112b]/25 focus:border-[#d6112b] transition-all font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 p-2 text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white focus:outline-none transition-colors"
                  aria-label={
                    showPassword
                      ? (isMarathi ? 'पासवर्ड लपवा' : 'Hide password')
                      : (isMarathi ? 'पासवर्ड दाखवा' : 'Show password')
                  }
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Options Row: Remember Me Checkbox */}
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none text-stone-600 dark:text-stone-300 font-marathi">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded text-[#d6112b] border-stone-300 focus:ring-[#d6112b] cursor-pointer"
                />
                <span>{isMarathi ? 'लॉगिन माहिती लक्षात ठेवा' : 'Remember me'}</span>
              </label>
            </div>

            {/* Login Submit Button */}
            <button
              type="submit"
              disabled={loading || wakingForLogin}
              className="w-full h-[48px] sm:h-[50px] bg-[#d6112b] hover:bg-[#b50e24] active:scale-[0.99] text-white font-black text-base rounded-xl transition-all shadow-md shadow-red-950/20 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer font-marathi"
            >
              {wakingForLogin ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{isMarathi ? 'सर्व्हर सुरू होत आहे... कृपया थोडा वेळ थांबा.' : 'Starting server... Please wait.'}</span>
                </>
              ) : loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{isMarathi ? 'लॉगिन होत आहे...' : 'Logging in...'}</span>
                </>
              ) : (
                <span>{isMarathi ? 'लॉगिन करा →' : 'Login →'}</span>
              )}
            </button>
          </form>

          {/* New Customer Registration CTA */}
          <div className="mt-5 pt-4 border-t border-stone-200/60 dark:border-stone-800/60 text-center font-marathi">
            <p className="text-xs text-stone-600 dark:text-stone-300">
              {isMarathi ? 'आपण बारामती मेसचे नवीन ग्राहक आहात?' : 'New to Baramati Messwala?'}
            </p>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#d6112b] hover:text-[#b50e24] dark:text-[#ffc933] mt-1 transition-colors"
            >
              <span>{isMarathi ? 'नवीन डबा / मेस नोंदणी करा' : 'Register as a New Customer'}</span>
              <span>→</span>
            </Link>
          </div>

          {/* WhatsApp Direct Help Link */}
          <div className="mt-3 text-center">
            <a
              href={whatsappHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:text-emerald-900 transition-colors py-1 group font-marathi"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 group-hover:scale-110 transition-transform" />
              <span>{isMarathi ? 'पिन विसरलात किंवा अडचण? व्हॉट्सअ‍ॅपवर मदत मिळवा' : 'Need help? Contact on WhatsApp'}</span>
            </a>
          </div>

          {/* Footer Branch Badge */}
          <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/50 text-center">
            <p className="text-[11px] text-stone-600 dark:text-stone-300 font-marathi">
              {isMarathi
                ? 'MessMate • बारामती मेसवाला • सुरक्षित मेस व्यवस्थापन प्रणाली'
                : 'MessMate • Baramati Messwala • Secure Mess Management System'}
            </p>
          </div>

        </section>
      </div>

      {/* PENDING APPROVAL MODAL (Preserved from existing functionality) */}
      {pendingNotice && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 sm:p-8 max-w-sm w-full space-y-4 shadow-2xl border border-stone-200 dark:border-stone-800 text-center animate-in fade-in zoom-in-95 duration-200 font-marathi">
            <div className="w-14 h-14 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto shadow-md">
              <Clock className="w-8 h-8" />
            </div>

            <h3 className="text-lg font-black text-stone-900 dark:text-white">
              {isMarathi ? 'नोंदणी मंजुरीच्या प्रतीक्षेत!' : 'Registration Pending Approval!'}
            </h3>

            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {isMarathi
                ? (pendingNotice.message ||
                  'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस मालकाच्या मंजुरीनंतर आपले खाते सुरू केले जाईल.')
                : 'Your registration was received successfully. Your account will be activated after the mess owner approves it.'}
            </p>

            <div className="bg-stone-50 dark:bg-stone-800/60 p-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs text-stone-700 dark:text-stone-300 space-y-1 text-left">
              <div>
                {isMarathi ? 'ग्राहक:' : 'Customer:'}{' '}
                <span className="font-bold">{pendingNotice.name || (isMarathi ? 'ग्राहक' : 'Customer')}</span>
              </div>
              <div>
                {isMarathi ? 'मोबाइल:' : 'Mobile:'} <span className="font-bold">{pendingNotice.phone}</span>
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                {isMarathi ? 'स्थिती: मंजुरीच्या प्रतीक्षेत' : 'Status: Pending Approval'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPendingNotice(null)}
              className="w-full h-11 bg-[#d6112b] hover:bg-[#b50e24] text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
            >
              {isMarathi ? 'समजले (Close)' : 'Got It (Close)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginPage;
