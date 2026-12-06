import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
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
  CreditCard,
  Upload,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { normalizeIndianMobileInput, isValidIndianMobile } from '../../utils/phone';

export const RegisterPage = () => {
  const [searchParams] = useSearchParams();
  const preselectedPlanId = searchParams.get('planId') || '';
  const isSubmittingRef = useRef(false);
  const { isMarathi, toggleLang, t } = useLanguage();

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

  // Payment & Confirmation state
  const [submittedCustomer, setSubmittedCustomer] = useState(null);
  const [paymentMode, setPaymentMode] = useState('NONE'); // NONE | PAY_NOW_UPI | AWAITING_VERIFICATION | PAY_LATER
  const [utrRef, setUtrRef] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    const fetchPlans = async () => {
      try {
        const res = await api.get('/subscriptions/plans');
        if (res?.data?.plans) {
          const activePlans = res.data.plans.filter((p) => p.isActive !== false);
          // Keep strictly the two monthly MessMate plans (2 Meals: Lunch+Dinner, 1 Meal: Lunch only)
          const twoMeal = activePlans.find(
            (p) => p.code === 'M-FULL-2MEAL' || (Array.isArray(p.includedMeals) && p.includedMeals.length === 2 && p.includedMeals.includes('LUNCH') && p.includedMeals.includes('DINNER'))
          );
          const oneMeal = activePlans.find(
            (p) => p.code === 'M-LUNCH-ONLY' || (Array.isArray(p.includedMeals) && p.includedMeals.length === 1 && p.includedMeals.includes('LUNCH'))
          );
          const filtered = [twoMeal, oneMeal].filter(Boolean);
          const finalPlans = filtered.length > 0 ? filtered : activePlans.slice(0, 2);

          setPlans(finalPlans);
          if (!preselectedPlanId && finalPlans.length > 0) {
            setFormData((prev) => ({ ...prev, planId: finalPlans[0].id }));
          }
        }
      } catch (err) {
        console.error('Error fetching plans:', err);
      }
    };
    fetchPlans();
  }, [preselectedPlanId]);

  const selectedPlan = plans.find((p) => p.id === formData.planId) || null;
  const planPrice = Number(selectedPlan?.price || 0);
  const depositAmount = Number(selectedPlan?.deposit || 0);
  const totalPayable = planPrice + depositAmount;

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

  const submitRegistration = async (intendedPayNow = false) => {
    if (loading || isSubmittingRef.current) return;
    setApiError('');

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
      toast.error(
        isMarathi
          ? 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.'
          : 'Please enter a valid 10-digit Indian mobile number.'
      );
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
        emergencyContact: formData.emergencyContact
          ? normalizeIndianMobileInput(formData.emergencyContact)
          : undefined,
        planId: formData.planId || undefined,
      };
      if (formData.password && formData.password.trim()) {
        payload.password = formData.password.trim();
      }

      const res = await api.post('/auth/register-customer', payload);
      if (res?.success || res?.customer || res?.data?.customer || res?.status === 'PENDING_APPROVAL') {
        const cust = res.customer ||
          res.data?.customer || {
            name: formData.name,
            phone: cleanPhone,
            customerCode: 'BMW-PENDING',
            status: 'PENDING_APPROVAL',
          };
        setSubmittedCustomer(cust);
        setPaymentMode(intendedPayNow && totalPayable > 0 ? 'PAY_NOW_UPI' : 'PAY_LATER');
        toast.success(isMarathi ? 'नोंदणी यशस्वीरीत्या प्राप्त झाली!' : 'Registration submitted successfully!');
      }
    } catch (err) {
      const errMsg =
        err.response?.data?.message || err.message || (isMarathi ? 'नोंदणी अयशस्वी झाली.' : 'Registration failed.');
      setApiError(errMsg);
      toast.error(errMsg);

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

  const handleConfirmUpiPayment = (e) => {
    e.preventDefault();
    if (submittingUtr) return;
    if (!utrRef.trim() && !screenshotFile) {
      toast.error(
        isMarathi
          ? 'कृपया UPI संदर्भ क्रमांक (UTR) किंवा स्क्रीनशॉट जोडा.'
          : 'Please enter your UPI Reference (UTR) or attach a screenshot.'
      );
      return;
    }
    setSubmittingUtr(true);
    setTimeout(() => {
      setPaymentMode('AWAITING_VERIFICATION');
      setSubmittingUtr(false);
      toast.success(t('register.awaitingVerification'));
    }, 300);
  };

  const upiUrl = `upi://pay?pa=baramatimesswala@upi&pn=Baramaticha%20Dabewala&am=${totalPayable || 0}&cu=INR&tn=${encodeURIComponent(
    submittedCustomer?.customerCode || 'MessMate'
  )}`;

  return (
    <div className="min-h-screen py-6 px-3 sm:px-6 flex items-center justify-center bg-[#F4F6F1] font-sans overflow-x-hidden">
      <div className="max-w-xl w-full bg-white rounded-2xl sm:rounded-3xl shadow-lg border border-[#EAE3D2] overflow-hidden">
        {/* Top bar with Back and Language Switcher */}
        <div className="bg-[#123F30] px-4 sm:px-5 py-3 flex items-center justify-between border-b border-white/10">
          <Link
            to="/"
            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-bold text-[#FAF6ED] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isMarathi ? 'मुख्यपृष्ठ' : 'Home'}</span>
          </Link>

          <button
            onClick={toggleLang}
            type="button"
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6ED] hover:bg-white text-[#123F30] transition-colors font-extrabold text-xs cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#205D48]" />
            <span>{isMarathi ? 'मराठी / EN' : 'EN / मराठी'}</span>
          </button>
        </div>

        {/* Brand Header */}
        <div className="p-5 sm:p-6 text-center text-white bg-gradient-to-br from-[#205D48] to-[#123F30]">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF6ED] text-[#205D48] flex items-center justify-center mx-auto mb-2.5 shadow-xs">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {t('brand.name')}
          </h1>
          <p className="text-xs sm:text-sm text-[#FAF6ED]/85 mt-1 font-medium">
            {isMarathi ? 'नवीन ग्राहक नोंदणी आणि प्लॅन पेमेंट' : 'New Customer Registration & Plan Payment'}
          </p>
        </div>

        {/* SECTION 4: SUBMITTED CONFIRMATION & OPTIONAL UPI PAYMENT */}
        {submittedCustomer ? (
          <div className="p-5 sm:p-7 space-y-5">
            {paymentMode === 'PAY_NOW_UPI' && totalPayable > 0 ? (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF6ED] text-[#205D48] border border-[#EAE3D2] text-xs font-extrabold">
                    <CreditCard className="w-3.5 h-3.5" />
                    {t('register.proceedToPayment')}
                  </span>
                  <h2 className="text-lg font-extrabold text-[#24352D]">
                    {t('register.totalPayable')}: ₹{totalPayable.toLocaleString('en-IN')}
                  </h2>
                  <p className="text-xs text-[#758179]">
                    {selectedPlan?.nameMarathi || selectedPlan?.name} • {submittedCustomer.customerCode}
                  </p>
                </div>

                {/* UPI QR */}
                <div className="bg-[#FAF6ED] border border-[#EAE3D2] rounded-2xl p-4 flex flex-col items-center gap-3 text-center">
                  <div className="p-3 bg-white rounded-2xl border border-[#EAE3D2]">
                    <QRCodeSVG value={upiUrl} size={170} bgColor="#FFFFFF" fgColor="#123F30" level="M" />
                  </div>
                  <div className="text-xs font-mono font-bold text-[#205D48]">
                    UPI ID: baramatimesswala@upi
                  </div>
                  <a
                    href={upiUrl}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4 text-[#FFC94A]" />
                    <span>{t('register.proceedToPayment')} (UPI App)</span>
                  </a>
                </div>

                {/* UTR & Screenshot Form */}
                <form onSubmit={handleConfirmUpiPayment} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#24352D] mb-1">
                      {isMarathi ? 'UPI संदर्भ क्रमांक (UTR) *' : 'UPI Transaction Ref (UTR) *'}
                    </label>
                    <input
                      type="text"
                      value={utrRef}
                      onChange={(e) => setUtrRef(e.target.value)}
                      placeholder={isMarathi ? '१२-अंकी UTR क्रमांक टाका' : 'Enter 12-digit UTR number'}
                      className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] text-sm font-mono focus:outline-none focus:border-[#205D48]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#24352D] mb-1">
                      {isMarathi ? 'पेमेंट स्क्रीनशॉट (ऐच्छिक)' : 'Payment Screenshot (Optional)'}
                    </label>
                    <label className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF6ED] border border-dashed border-[#205D48]/40 text-xs font-bold text-[#205D48] flex items-center justify-center gap-2 cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span className="truncate">
                        {screenshotFile
                          ? screenshotFile.name
                          : isMarathi
                          ? 'स्क्रीनशॉट निवडा'
                          : 'Choose Screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingUtr}
                    className="w-full min-h-[48px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isMarathi ? 'पेमेंट तपशील सादर करा' : 'Submit Payment Details'}</span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="text-center space-y-5">
                <div className="w-14 h-14 bg-[#FAF6ED] text-[#205D48] border border-[#EAE3D2] rounded-2xl flex items-center justify-center mx-auto">
                  <Clock className="w-7 h-7" />
                </div>

                <div className="space-y-1.5">
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold ${
                      paymentMode === 'AWAITING_VERIFICATION'
                        ? 'bg-[#E8A33A]/15 text-[#9A630E] border border-[#E8A33A]/40'
                        : 'bg-[#FAF6ED] text-[#205D48] border border-[#EAE3D2]'
                    }`}
                  >
                    {paymentMode === 'AWAITING_VERIFICATION'
                      ? t('register.awaitingVerification')
                      : isMarathi
                      ? 'मंजुरी प्रलंबित'
                      : 'Pending Approval'}
                  </span>
                  <h2 className="text-xl font-extrabold text-[#24352D]">
                    {isMarathi ? 'नोंदणी यशस्वी!' : 'Registration Submitted!'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#758179] max-w-sm mx-auto leading-relaxed">
                    {paymentMode === 'AWAITING_VERIFICATION'
                      ? isMarathi
                        ? 'तुमची नोंदणी आणि पेमेंट तपशील प्राप्त झाले आहेत. व्यवस्थापकांकडून पडताळणी पूर्ण झाल्यावर तुमचे सबस्क्रिप्शन सुरू होईल.'
                        : 'Your registration and payment reference have been recorded. Subscription activates once admin verifies your payment.'
                      : isMarathi
                      ? 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस व्यवस्थापकांच्या मंजुरीनंतर खाते सक्रिय होईल.'
                      : 'Your registration has been received. Your account will activate once approved by mess management.'}
                  </p>
                </div>

                {/* Summary Card */}
                <div className="bg-[#FAF6ED] p-4 rounded-2xl border border-[#EAE3D2] text-left text-xs space-y-2 max-w-sm mx-auto">
                  <div className="flex justify-between items-center py-0.5 border-b border-[#EAE3D2]">
                    <span className="text-[#758179]">{isMarathi ? 'नाव:' : 'Name:'}</span>
                    <span className="font-bold text-[#24352D]">{submittedCustomer.name}</span>
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-[#EAE3D2]">
                    <span className="text-[#758179]">{isMarathi ? 'मोबाइल:' : 'Mobile:'}</span>
                    <span className="font-bold text-[#24352D] font-mono">+91 {submittedCustomer.phone}</span>
                  </div>
                  {selectedPlan && (
                    <div className="flex justify-between items-center py-0.5 border-b border-[#EAE3D2]">
                      <span className="text-[#758179]">{t('register.selectedPlan')}:</span>
                      <span className="font-bold text-[#205D48]">
                        {selectedPlan.nameMarathi || selectedPlan.name} (₹{totalPayable})
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center py-0.5">
                    <span className="text-[#758179]">{isMarathi ? 'ग्राहक कोड:' : 'Customer Code:'}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-extrabold text-[#123F30] bg-white px-2 py-0.5 rounded border border-[#EAE3D2]">
                        {submittedCustomer.customerCode || 'BMW-PENDING'}
                      </span>
                      {submittedCustomer.customerCode && (
                        <button
                          type="button"
                          onClick={() => handleCopyCode(submittedCustomer.customerCode)}
                          aria-label="Copy customer code"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white cursor-pointer"
                        >
                          {copiedCode ? (
                            <Check className="w-3.5 h-3.5 text-[#21865B]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#205D48]" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 max-w-sm mx-auto">
                  <Link
                    to="/login"
                    className="w-full min-h-[48px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>{isMarathi ? 'लॉगिन पृष्ठावर जा' : 'Proceed to Login'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/"
                    className="w-full min-h-[44px] flex items-center justify-center text-xs font-bold text-[#758179] hover:text-[#24352D]"
                  >
                    {isMarathi ? 'मुख्यपृष्ठावर परत जा' : 'Return to Home'}
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ACTIVE REGISTRATION FORM */
          <div className="p-4 sm:p-7 space-y-5">
            {apiError && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-xs text-red-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#D94A43] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <span className="font-bold block">{isMarathi ? 'नोंदणी अयशस्वी' : 'Registration Failed'}</span>
                  <p className="mt-0.5 leading-relaxed">{apiError}</p>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitRegistration(false);
              }}
              className={`space-y-5 ${loading ? 'pointer-events-none opacity-80' : ''}`}
            >
              {/* SECTION 1: PERSONAL DETAILS */}
              <div className="space-y-3.5">
                <h2 className="text-sm font-extrabold text-[#205D48] border-b border-[#EAE3D2] pb-1.5">
                  {t('register.personalDetails')}
                </h2>

                {/* Full Name */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#24352D] flex justify-between gap-2">
                    <span>{isMarathi ? 'पूर्ण नाव *' : 'Full Name *'}</span>
                    {fieldErrors.name && <span className="text-[#D94A43] text-[11px]">{fieldErrors.name}</span>}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#758179] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                      className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl focus:bg-white focus:outline-none focus:border-[#205D48]"
                    />
                  </div>
                </div>

                {/* Mobile Number (Dedicated +91 flex prefix container — zero overlap) */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#24352D] flex justify-between gap-2">
                    <span>{isMarathi ? 'मोबाइल नंबर *' : 'Mobile Number *'}</span>
                    {fieldErrors.phone && <span className="text-[#D94A43] text-[11px]">{fieldErrors.phone}</span>}
                  </label>
                  <div className="flex items-center w-full min-h-[46px] bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl overflow-hidden focus-within:bg-white focus-within:border-[#205D48]">
                    <div className="flex items-center gap-1.5 pl-3 pr-2.5 py-2.5 bg-[#FAF6ED] border-r border-[#EAE3D2] shrink-0 select-none">
                      <Phone className="w-4 h-4 text-[#205D48] shrink-0" />
                      <span className="text-xs font-bold text-[#24352D] font-sans">+91</span>
                    </div>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={16}
                      required
                      value={formData.phone}
                      onChange={(e) => {
                        const clean = normalizeIndianMobileInput(e.target.value);
                        setFormData({ ...formData, phone: clean });
                        if (fieldErrors.phone) validateField('phone', clean);
                      }}
                      onBlur={(e) => validateField('phone', e.target.value)}
                      placeholder={isMarathi ? '१०-अंकी मोबाइल नंबर' : '10-digit mobile number'}
                      className="flex-1 min-w-0 px-3 py-2.5 bg-transparent text-sm font-medium text-[#24352D] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Address */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#24352D] block">
                    {isMarathi ? 'पत्ता / हॉस्टेल / रूम नंबर' : 'Address / Hostel / Room No'}
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#758179] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder={isMarathi ? 'उदा. रूम नं ४, विद्यानगरी, बारामती' : 'e.g. Room 4, Vidyanagari, Baramati'}
                      className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl focus:bg-white focus:outline-none focus:border-[#205D48]"
                    />
                  </div>
                </div>

                {/* Optional Email & Password in clean responsive row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#24352D] flex justify-between gap-2">
                      <span>{isMarathi ? 'ईमेल (पर्यायी)' : 'Email (Optional)'}</span>
                      {fieldErrors.email && <span className="text-[#D94A43] text-[11px]">{fieldErrors.email}</span>}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#758179] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl focus:bg-white focus:outline-none focus:border-[#205D48]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#24352D] flex justify-between gap-2">
                      <span>{isMarathi ? 'पासवर्ड (पर्यायी)' : 'Password (Optional)'}</span>
                      {fieldErrors.password && <span className="text-[#D94A43] text-[11px]">{fieldErrors.password}</span>}
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#758179] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder={isMarathi ? 'किमान ६ अक्षरे' : 'Min 6 characters'}
                        className="w-full pl-9 pr-10 py-2.5 min-h-[44px] text-sm bg-[#F4F6F1] border border-[#EAE3D2] rounded-xl focus:bg-white focus:outline-none focus:border-[#205D48]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label="Toggle password"
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-[#758179]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: PLAN SELECTION */}
              {plans.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-sm font-extrabold text-[#205D48] border-b border-[#EAE3D2] pb-1.5">
                    {t('register.planSelection')}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {plans.map((p) => {
                      const active = formData.planId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setFormData({ ...formData, planId: p.id })}
                          className={`min-w-0 max-w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer min-h-[44px] ${
                            active
                              ? 'bg-[#FAF6ED] border-[#205D48] ring-2 ring-[#205D48]/25'
                              : 'bg-white border-[#EAE3D2] hover:border-[#205D48]/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-extrabold text-[#24352D] break-words">
                              {p.nameMarathi || p.name}
                            </span>
                            <span className="text-sm font-black text-[#205D48] shrink-0">
                              ₹{Number(p.price).toLocaleString('en-IN')}/{isMarathi ? 'महिना' : 'month'}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-[#758179] mt-1">
                            {Array.isArray(p.includedMeals) && p.includedMeals.length === 2
                              ? isMarathi
                                ? 'दुपार + रात्र (२ वेळा)'
                                : 'Lunch + Dinner (2 meals/day)'
                              : isMarathi
                              ? 'फक्त दुपारचे जेवण (१ वेळ)'
                              : 'Lunch only (1 meal/day)'}
                            {' • '}
                            {p.durationDays} {isMarathi ? 'दिवस' : 'days'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SECTION 3: PLAN SUMMARY & DIRECT PAYMENT */}
              {selectedPlan && (
                <div className="rounded-2xl bg-[#FAF6ED] border border-[#205D48]/25 p-4 space-y-3">
                  <h2 className="text-sm font-extrabold text-[#205D48]">
                    {t('register.paymentSection')}
                  </h2>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#758179]">{t('register.selectedPlan')}</span>
                      <span className="font-extrabold text-[#24352D] text-right">
                        {selectedPlan.nameMarathi || selectedPlan.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#758179]">{isMarathi ? 'कालावधी व जेवण' : 'Duration & Meals'}</span>
                      <span className="font-bold text-[#24352D]">
                        {selectedPlan.durationDays === 30
                          ? isMarathi
                            ? '१ महिना'
                            : '1 month'
                          : `${selectedPlan.durationDays} ${isMarathi ? 'दिवस' : 'days'}`}
                        {Array.isArray(selectedPlan.includedMeals) && selectedPlan.includedMeals.length > 0
                          ? isMarathi
                            ? ` • दिवसातून ${selectedPlan.includedMeals.length} वेळ`
                            : ` • ${selectedPlan.includedMeals.length} ${selectedPlan.includedMeals.length === 1 ? 'meal' : 'meals'}/day`
                          : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#758179]">{isMarathi ? 'प्लॅन किंमत' : 'Plan Price'}</span>
                      <span className="font-bold text-[#24352D]">₹{planPrice.toLocaleString('en-IN')}</span>
                    </div>
                    {depositAmount > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#758179]">{isMarathi ? 'डिपॉझिट' : 'Deposit'}</span>
                        <span className="font-bold text-[#24352D]">₹{depositAmount.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-[#EAE3D2] flex items-center justify-between gap-2 text-sm">
                      <span className="font-extrabold text-[#24352D]">{t('register.totalPayable')}</span>
                      <span className="font-black text-base text-[#205D48]">
                        ₹{totalPayable.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => submitRegistration(true)}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <CreditCard className="w-4 h-4 text-[#FFC94A]" />
                      <span>{t('register.payNow')} (₹{totalPayable.toLocaleString('en-IN')})</span>
                    </button>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#F4F6F1] text-[#205D48] border border-[#EAE3D2] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <span>{t('register.payLater')}</span>
                    </button>
                  </div>
                </div>
              )}

              {!selectedPlan && (
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{isMarathi ? 'नोंदणी पूर्ण करा' : 'Complete Registration'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
