import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  UtensilsCrossed,
  User,
  Phone,
  Mail,
  MapPin,
  ArrowRight,
  Clock,
  KeyRound,
  CheckCircle2,
  Eye,
  EyeOff,
  AlertCircle,
  Copy,
  Check,
  Globe,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { normalizeIndianMobileInput, isValidIndianMobile } from '../../utils/phone';

export const RegisterPage = () => {
  const [searchParams] = useSearchParams();
  const preselectedPlanId = searchParams.get('planId') || '';
  const isSubmittingRef = useRef(false);

  const [isMarathi, setIsMarathi] = useState(true);
  const [formData, setFormData] = useState({
    name: '',
    phone: searchParams.get('phone') || '',
    email: '',
    password: '',
    address: '',
    emergencyContact: '',
    planId: preselectedPlanId,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submittedCustomer, setSubmittedCustomer] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const navigate = useNavigate();

  const toggleLang = () => {
    setIsMarathi((prev) => !prev);
  };

  useEffect(() => {
    const fetchPlans = async () => {
      try {
        const res = await api.get('/subscriptions/plans');
        if (res?.data?.plans) {
          setPlans(res.data.plans);
          if (!preselectedPlanId && res.data.plans.length > 0) {
            setFormData((prev) => ({ ...prev, planId: res.data.plans[0].id }));
          }
        }
      } catch (err) {
        console.error('Error fetching plans:', err);
      }
    };
    fetchPlans();
  }, [preselectedPlanId]);

  // Real-time inline field validation
  const validateField = (field, value) => {
    let error = '';

    if (field === 'name') {
      if (!value.trim()) {
        error = isMarathi ? 'पूर्ण नाव आवश्यक आहे.' : 'Full name is required.';
      } else if (value.trim().length < 2) {
        error = isMarathi ? 'नाव किमान २ अक्षरांचे असावे.' : 'Name must be at least 2 characters.';
      }
    }

    if (field === 'phone') {
      const digits = value.replace(/[^0-9]/g, '');
      if (!digits) {
        error = isMarathi ? 'मोबाइल नंबर आवश्यक आहे.' : 'Mobile number is required.';
      } else if (digits.length !== 10) {
        error = isMarathi ? '१०-अंकी मोबाइल नंबर प्रविष्ट करा.' : 'Must be exactly 10 digits.';
      } else if (!/^[6-9]/.test(digits)) {
        error = isMarathi ? 'नंबर ६, ७, ८ किंवा ९ ने सुरू होणारा असावा.' : 'Number must start with 6, 7, 8, or 9.';
      }
    }

    if (field === 'email' && value.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value.trim())) {
        error = isMarathi ? 'वैध ईमेल पत्ता प्रविष्ट करा.' : 'Please enter a valid email address.';
      }
    }

    if (field === 'password' && value.trim()) {
      if (value.trim().length < 6) {
        error = isMarathi ? 'पासवर्ड किमान ६ अक्षरांचा असावा.' : 'Password must be at least 6 characters.';
      } else if (['123456', '000000', 'password'].includes(value.trim().toLowerCase())) {
        error = isMarathi ? 'अत्यंत सोपा पासवर्ड वापरू नका.' : 'Password is too simple.';
      }
    }

    setFieldErrors((prev) => ({ ...prev, [field]: error }));
    return !error;
  };

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    toast.success(isMarathi ? 'ग्राहक कोड कॉपी केला!' : 'Customer Code copied!');
    setTimeout(() => setCopiedCode(false), 2500);
  };

  // Submit Registration with Duplicate Submission Prevention
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || isSubmittingRef.current) return; // Prevent double submission

    setApiError('');

    // Validate all fields
    const isNameValid = validateField('name', formData.name);
    const isPhoneValid = validateField('phone', formData.phone);
    const isEmailValid = validateField('email', formData.email);
    const isPasswordValid = validateField('password', formData.password);

    if (!isNameValid || !isPhoneValid || !isEmailValid || !isPasswordValid) {
      toast.error(isMarathi ? 'कृपया फॉर्ममधील त्रुटी तपासा.' : 'Please fix the errors in the form.');
      return;
    }

    const cleanPhone = normalizeIndianMobileInput(formData.phone);
    if (!isValidIndianMobile(cleanPhone)) {
      toast.error(isMarathi ? 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.' : 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    try {
      const payload = {
        name: formData.name.trim(),
        phone: cleanPhone,
        email: formData.email ? formData.email.trim() : undefined,
        address: formData.address ? formData.address.trim() : undefined,
        emergencyContact: formData.emergencyContact ? normalizeIndianMobileInput(formData.emergencyContact) : undefined,
        planId: formData.planId || undefined,
      };

      if (formData.password && formData.password.trim()) {
        payload.password = formData.password.trim();
      }

      const res = await api.post('/auth/register-customer', payload);

      if (res?.success || res?.customer || res?.data?.customer || res?.status === 'PENDING_APPROVAL') {
        const cust = res.customer || res.data?.customer || {
          name: formData.name,
          phone: cleanPhone,
          customerCode: 'BMW-PENDING',
          status: 'PENDING_APPROVAL',
        };
        setSubmittedCustomer(cust);
        toast.success(isMarathi ? 'नोंदणी यशस्वीरीत्या प्राप्त झाली!' : 'Registration submitted successfully!');
      }
    } catch (err) {
      const errMsg = err.response?.data?.message || err.message || (isMarathi ? 'नोंदणी अयशस्वी झाली.' : 'Registration failed.');
      setApiError(errMsg);
      toast.error(errMsg);

      // Check if duplicate mobile or email to highlight field
      if (errMsg.includes('मोबाइल') || errMsg.toLowerCase().includes('phone') || errMsg.toLowerCase().includes('mobile')) {
        setFieldErrors((prev) => ({
          ...prev,
          phone: isMarathi ? 'हा नंबर आधीच नोंदणीकृत आहे.' : 'This phone is already registered.',
        }));
      }
      if (errMsg.toLowerCase().includes('email') || errMsg.includes('ईमेल')) {
        setFieldErrors((prev) => ({
          ...prev,
          email: isMarathi ? 'हा ईमेल आधीच नोंदणीकृत आहे.' : 'This email is already registered.',
        }));
      }
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen py-8 px-4 sm:px-6 flex items-center justify-center font-sans"
      style={{
        background: 'linear-gradient(135deg, #1f0d06 0%, #3a190b 50%, #150803 100%)',
      }}
    >
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl border border-amber-950/20 overflow-hidden">
        {/* Top bar with Back and Language Switcher */}
        <div className="bg-[#2B1208] px-5 py-3 flex items-center justify-between border-b border-amber-500/20">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200/90 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isMarathi ? 'मुख्यपृष्ठ' : 'Home'}</span>
          </Link>

          <button
            onClick={toggleLang}
            type="button"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/40 hover:bg-black/60 text-amber-200 border border-amber-500/30 transition-all font-bold text-xs"
          >
            <Globe className="w-3.5 h-3.5 text-[#ffc933]" />
            <span>{isMarathi ? 'English' : 'मराठी'}</span>
          </button>
        </div>

        {/* Brand Header */}
        <div
          className="relative p-6 text-center text-white overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, #5A2710 0%, #2B1208 100%)',
          }}
        >
          <div className="relative mb-2 shrink-0 flex justify-center">
            <div className="relative w-16 h-16 flex items-center justify-center">
              <img
                src="/images/baramati-logo.png"
                alt="बारामतीचा डबेवाला"
                className="w-16 h-16 object-contain drop-shadow-md"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  if (e.currentTarget.nextElementSibling) {
                    e.currentTarget.nextElementSibling.style.display = 'flex';
                  }
                }}
              />
              <div
                style={{ display: 'none' }}
                className="w-14 h-14 rounded-full bg-[#ffc933] border-[3px] border-[#d6112b] shadow-lg flex items-center justify-center"
              >
                <UtensilsCrossed className="w-7 h-7 text-[#d6112b]" strokeWidth={2.5} />
              </div>
            </div>
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-amber-100 tracking-tight">
            {isMarathi ? 'बारामतीचा डबेवाला' : 'Baramaticha Dabewala'}
          </h1>
          <div className="inline-block px-3 py-0.5 mt-1 rounded-full bg-[#ffc933] text-[#421b0a] text-[11px] font-black uppercase tracking-wider">
            {isMarathi ? 'शाखा नं. १९' : 'Branch No. 19'}
          </div>
          <p className="text-xs text-amber-200/80 mt-1 font-medium">
            {isMarathi ? 'नवीन ग्राहक नोंदणी (Customer Registration)' : 'New Customer Registration'}
          </p>
        </div>

        {/* ========================================================
            SUBMITTED SUCCESS CONFIRMATION SCREEN
           ======================================================== */}
        {submittedCustomer ? (
          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 bg-amber-100 text-amber-700 rounded-3xl flex items-center justify-center mx-auto shadow-md">
              <Clock className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {isMarathi ? 'नोंदणी यशस्वी – मंजुरी प्रलंबित!' : 'Registration Successful – Approval Pending!'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                {isMarathi
                  ? 'आपली माहिती यशस्वीरीत्या नोंदवली गेली आहे. बारामती मेस व्यवस्थापकाद्वारे आपले खाते पडताळून मंजूर (Approved) केल्यानंतर ग्राहक डॅशबोर्ड सुरू होईल.'
                  : 'Your details have been submitted. Your customer dashboard will be activated once approved by mess management.'}
              </p>
            </div>

            {/* Customer Details Summary Card */}
            <div className="bg-amber-50/60 p-4 rounded-2xl border border-amber-200/80 text-left text-xs space-y-2 max-w-sm mx-auto shadow-sm">
              <div className="flex justify-between items-center py-0.5 border-b border-amber-200/40">
                <span className="text-slate-600">{isMarathi ? 'नाव:' : 'Name:'}</span>
                <span className="font-bold text-slate-900">{submittedCustomer.name}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-amber-200/40">
                <span className="text-slate-600">{isMarathi ? 'मोबाइल:' : 'Mobile:'}</span>
                <span className="font-bold text-slate-900 font-mono">+91 {submittedCustomer.phone}</span>
              </div>
              <div className="flex justify-between items-center py-0.5 border-b border-amber-200/40">
                <span className="text-slate-600">{isMarathi ? 'ग्राहक कोड:' : 'Customer Code:'}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-black text-[#5A2710] bg-amber-200/60 px-2 py-0.5 rounded-md">
                    {submittedCustomer.customerCode || 'BMW-PENDING'}
                  </span>
                  {submittedCustomer.customerCode && (
                    <button
                      onClick={() => handleCopyCode(submittedCustomer.customerCode)}
                      title={isMarathi ? 'कोड कॉपी करा' : 'Copy Code'}
                      className="p-1 hover:bg-amber-200/80 rounded transition-colors text-amber-900"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center py-0.5">
                <span className="text-slate-600">{isMarathi ? 'खाते स्थिती:' : 'Status:'}</span>
                <span className="text-amber-800 font-bold bg-amber-100 px-2 py-0.5 rounded-full text-[11px]">
                  {isMarathi ? 'मंजुरीच्या प्रतीक्षेत (Pending Approval)' : 'Pending Approval'}
                </span>
              </div>
            </div>

            {/* Initial Password Notice */}
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-xs text-blue-950 max-w-sm mx-auto text-left flex items-start gap-3 shadow-sm">
              <KeyRound className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block text-blue-950">
                  {isMarathi ? 'लॉगिन पासवर्ड माहिती:' : 'Login Password Info:'}
                </span>
                <p className="leading-relaxed text-blue-900/90 text-[11px]">
                  {formData.password
                    ? (isMarathi
                        ? 'तुम्ही नोंदवलेला पासवर्ड लॉगिनसाठी वापरा. मंजुरीनंतर तुम्ही थेट लॉगिन करू शकता.'
                        : 'Use your registered password for login once your account is approved.')
                    : (isMarathi
                        ? 'तुमचा सुरुवातीचा पासवर्ड तुमचा १०-अंकी मोबाइल नंबर आहे. सुरक्षिततेसाठी पहिल्या लॉगिननंतर पासवर्ड बदला.'
                        : 'Your initial password is your 10-digit mobile number. Please change it after your first login.')}
                </p>
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="pt-2 flex flex-col gap-2 max-w-sm mx-auto">
              <Link
                to="/login"
                className="w-full py-3.5 rounded-xl text-sm font-bold text-white shadow-md transition-all text-center flex items-center justify-center gap-2 hover:opacity-95"
                style={{
                  background: 'linear-gradient(180deg, #5A2710 0%, #301307 100%)',
                }}
              >
                <span>{isMarathi ? 'लॉगिन पृष्ठावर जा' : 'Proceed to Login'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/"
                className="w-full py-2.5 text-slate-600 hover:text-slate-900 text-xs font-bold text-center transition-colors"
              >
                {isMarathi ? 'मुख्यपृष्ठावर परत जा' : 'Return to Home'}
              </Link>
            </div>
          </div>
        ) : (
          /* ========================================================
              ACTIVE REGISTRATION FORM
             ======================================================== */
          <div className="p-6 sm:p-8 space-y-5">
            {/* API Error Alert Banner */}
            {apiError && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-xs text-red-900 flex items-start gap-2.5 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span className="font-bold block text-red-950">{isMarathi ? 'नोंदणी अयशस्वी' : 'Registration Failed'}</span>
                  <p className="mt-0.5 text-red-800 leading-relaxed">{apiError}</p>
                  {apiError.toLowerCase().includes('already') || apiError.includes('आधीच') ? (
                    <Link to="/login" className="inline-block mt-1 font-bold text-[#5A2710] underline">
                      {isMarathi ? 'येथे लॉगिन करा (Go to Login) →' : 'Click here to login →'}
                    </Link>
                  ) : null}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className={`space-y-4 ${loading ? 'pointer-events-none opacity-80' : ''}`}>
              {/* Full Name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex justify-between">
                  <span>{isMarathi ? 'पूर्ण नाव *' : 'Full Name *'}</span>
                  {fieldErrors.name && <span className="text-red-500 text-[11px] font-normal">{fieldErrors.name}</span>}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => {
                      setFormData({ ...formData, name: e.target.value });
                      if (fieldErrors.name) validateField('name', e.target.value);
                    }}
                    onBlur={(e) => validateField('name', e.target.value)}
                    placeholder={isMarathi ? 'उदा. राहुल सचिन पाटील' : 'e.g. Rahul Sachin Patil'}
                    className={`w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border rounded-xl focus:bg-white focus:outline-none focus:ring-2 min-h-[44px] transition-colors ${
                      fieldErrors.name
                        ? 'border-red-300 focus:ring-red-400'
                        : 'border-slate-200 focus:ring-amber-800/20'
                    }`}
                  />
                </div>
              </div>

              {/* Mobile Number */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex justify-between">
                  <span>{isMarathi ? 'मोबाइल नंबर *' : 'Mobile Number *'}</span>
                  {fieldErrors.phone && <span className="text-red-500 text-[11px] font-normal">{fieldErrors.phone}</span>}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength="16"
                    value={formData.phone}
                    onChange={(e) => {
                      const clean = normalizeIndianMobileInput(e.target.value);
                      setFormData({ ...formData, phone: clean });
                      if (fieldErrors.phone) validateField('phone', clean);
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      const clean = normalizeIndianMobileInput(pasted);
                      if (clean) {
                        e.preventDefault();
                        setFormData({ ...formData, phone: clean });
                        if (fieldErrors.phone) validateField('phone', clean);
                      }
                    }}
                    onBlur={(e) => validateField('phone', e.target.value)}
                    placeholder="98XXXXXXXX"
                    className={`w-full pl-11 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border rounded-xl focus:bg-white focus:outline-none focus:ring-2 min-h-[44px] font-mono transition-colors ${
                      fieldErrors.phone
                        ? 'border-red-300 focus:ring-red-400'
                        : 'border-slate-200 focus:ring-amber-800/20'
                    }`}
                  />
                </div>
              </div>

              {/* Optional Password */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex justify-between">
                  <span>{isMarathi ? 'पासवर्ड (पर्यायी - किमान ६ अक्षरे)' : 'Password (Optional - min 6 chars)'}</span>
                  {fieldErrors.password && <span className="text-red-500 text-[11px] font-normal">{fieldErrors.password}</span>}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={(e) => {
                      setFormData({ ...formData, password: e.target.value });
                      if (fieldErrors.password) validateField('password', e.target.value);
                    }}
                    onBlur={(e) => validateField('password', e.target.value)}
                    placeholder={isMarathi ? 'रिक्त ठेवल्यास मोबाइल नंबर पासवर्ड असेल' : 'Leave empty to use phone number as password'}
                    className={`w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm bg-slate-50 border rounded-xl focus:bg-white focus:outline-none focus:ring-2 min-h-[44px] transition-colors ${
                      fieldErrors.password
                        ? 'border-red-300 focus:ring-red-400'
                        : 'border-slate-200 focus:ring-amber-800/20'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  {isMarathi
                    ? '💡 पासवर्ड रिक्त ठेवल्यास तुमचा १०-अंकी मोबाइल नंबर सुरुवातीचा पासवर्ड असेल.'
                    : '💡 If left blank, your 10-digit mobile number will be your initial password.'}
                </p>
              </div>

              {/* Address */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex justify-between">
                  <span>{isMarathi ? 'पत्ता / हॉस्टेल / रूम नंबर (पर्यायी)' : 'Address / Hostel / Room No (Optional)'}</span>
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder={isMarathi ? 'उदा. रूम नं ४, विद्यानगरी, बारामती' : 'e.g. Room 4, Vidyanagari, Baramati'}
                    className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-800/20 min-h-[44px]"
                  />
                </div>
              </div>

              {/* Emergency Contact */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  {isMarathi ? 'आणीबाणी संपर्क / पालकांचा फोन (पर्यायी)' : 'Emergency Contact / Parent Phone (Optional)'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength="16"
                    value={formData.emergencyContact}
                    onChange={(e) => {
                      const clean = normalizeIndianMobileInput(e.target.value);
                      setFormData({
                        ...formData,
                        emergencyContact: clean,
                      });
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      const clean = normalizeIndianMobileInput(pasted);
                      if (clean) {
                        e.preventDefault();
                        setFormData({
                          ...formData,
                          emergencyContact: clean,
                        });
                      }
                    }}
                    placeholder="98XXXXXXXX"
                    className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-800/20 min-h-[44px] font-mono"
                  />
                </div>
              </div>

              {/* Email */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex justify-between">
                  <span>{isMarathi ? 'ईमेल (पर्यायी)' : 'Email (Optional)'}</span>
                  {fieldErrors.email && <span className="text-red-500 text-[11px] font-normal">{fieldErrors.email}</span>}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => {
                      setFormData({ ...formData, email: e.target.value });
                      if (fieldErrors.email) validateField('email', e.target.value);
                    }}
                    onBlur={(e) => validateField('email', e.target.value)}
                    placeholder="rahul@example.com"
                    className={`w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border rounded-xl focus:bg-white focus:outline-none focus:ring-2 min-h-[44px] transition-colors ${
                      fieldErrors.email
                        ? 'border-red-300 focus:ring-red-400'
                        : 'border-slate-200 focus:ring-amber-800/20'
                    }`}
                  />
                </div>
              </div>

              {/* Meal Plan Preference */}
              {plans.length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">
                    {isMarathi ? 'पसंतीचा मेस प्लॅन' : 'Preferred Mess Plan'}
                  </label>
                  <select
                    value={formData.planId}
                    onChange={(e) => setFormData({ ...formData, planId: e.target.value })}
                    className="w-full px-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-800/20 min-h-[44px]"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameMarathi || p.name} – ₹{p.price} ({p.durationDays} {isMarathi ? 'दिवस' : 'days'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Submit Button with Loading State */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 text-white rounded-xl text-sm font-bold shadow-lg flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60 transition-all hover:opacity-95 active:scale-98 mt-2"
                style={{
                  background: 'linear-gradient(180deg, #5A2710 0%, #301307 100%)',
                }}
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{isMarathi ? 'नोंदणी सादर करत आहे...' : 'Submitting Registration...'}</span>
                  </>
                ) : (
                  <>
                    <span>{isMarathi ? 'नोंदणी करा (Register Now)' : 'Register Now'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="text-center text-xs text-slate-600 pt-2 border-t border-slate-100">
              {isMarathi ? 'आधीच नोंदणी केली आहे?' : 'Already have an account?'}{' '}
              <Link to="/login" className="font-extrabold text-[#5A2710] hover:underline">
                {isMarathi ? 'येथे लॉगिन करा' : 'Login here'}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default RegisterPage;
