import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  LogOut,
  Phone,
  Download,
  Maximize2,
  X,
  Check,
  QrCode,
  CalendarDays,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { translateStatusLabel } from '../../i18n/apiErrors';
import { formatDateDDMMYYYY, getTodayISTInputValue } from '../../utils/date';
import {
  DashboardSkeleton,
  ErrorState,
  ColdStartBanner,
  DashboardUpdatingTag,
  CachedRefreshWarning,
} from '../../components/common/StatePrimitives';
import { readDashboardCache, writeDashboardCache } from '../../services/dashboardCache';
import { formatCurrencyOrUnavailable } from '../../utils/dashboardMetrics';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

const MONTH_OPTIONS = [
  { value: 1, mr: 'जानेवारी', en: 'January' },
  { value: 2, mr: 'फेब्रुवारी', en: 'February' },
  { value: 3, mr: 'मार्च', en: 'March' },
  { value: 4, mr: 'एप्रिल', en: 'April' },
  { value: 5, mr: 'मे', en: 'May' },
  { value: 6, mr: 'जून', en: 'June' },
  { value: 7, mr: 'जुलै', en: 'July' },
  { value: 8, mr: 'ऑगस्ट', en: 'August' },
  { value: 9, mr: 'सप्टेंबर', en: 'September' },
  { value: 10, mr: 'ऑक्टोबर', en: 'October' },
  { value: 11, mr: 'नोव्हेंबर', en: 'November' },
  { value: 12, mr: 'डिसेंबर', en: 'December' },
];

const getISTNowInfo = () => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return {
    year: map.year,
    month: map.month,
    day: map.day,
  };
};

const formatINR = (amount) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const getPaymentStatusBadge = (status, isMarathi = true) => {
  switch (status) {
    case 'VERIFIED':
      return { label: isMarathi ? 'मंजूर' : 'Verified', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'PENDING':
      return { label: isMarathi ? 'प्रलंबित' : 'Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'REJECTED':
      return { label: isMarathi ? 'नाकारले' : 'Rejected', cls: 'bg-red-50 text-red-700 border-red-200' };
    default:
      return { label: status || '—', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
};

export const CustomerDashboardPage = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isMarathi, toggleLang } = useLanguage();
  const istNow = useMemo(() => getISTNowInfo(), []);
  const todayStr = useMemo(() => getTodayISTInputValue(), []);

  const [selectedMonth, setSelectedMonth] = useState(istNow.month);
  const [selectedYear, setSelectedYear] = useState(istNow.year);
  const [activeTab, setActiveTab] = useState('attendance'); // 'attendance' | 'advance'

  const cacheKey = `customer_dashboard_${selectedMonth}_${selectedYear}`;
  const initialCache = useMemo(
    () => readDashboardCache({ user, key: cacheKey }),
    [user, cacheKey]
  );

  const [data, setData] = useState(() => initialCache?.data?.data || null);
  const [qrPass, setQrPass] = useState(() => initialCache?.data?.qrPass || null);
  const [payments, setPayments] = useState([]);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const [loading, setLoading] = useState(() => !initialCache?.data?.data);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState('');
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const requestInFlightRef = useRef(false);
  const hasDataRef = useRef(Boolean(initialCache?.data?.data));
  const lastFetchedAtRef = useRef(initialCache?.savedAt || 0);
  const isMarathiRef = useRef(isMarathi);
  isMarathiRef.current = isMarathi;

  const yearOptions = useMemo(() => {
    const startYear = Math.min(2024, istNow.year - 2);
    const endYear = istNow.year + 1;
    const years = [];
    for (let y = endYear; y >= startYear; y -= 1) {
      years.push(y);
    }
    return years;
  }, [istNow.year]);

  const fetchDashboard = useCallback(
    async ({ month = selectedMonth, year = selectedYear, force = false, bypassCache = false } = {}) => {
      if (requestInFlightRef.current && !force) return;
      requestInFlightRef.current = true;

      if (hasDataRef.current) {
        setIsUpdating(true);
      } else {
        setLoading(true);
      }
      setError(null);
      setRefreshError('');

      try {
        const dashConfig = bypassCache ? { forceRefresh: true } : {};
        const [dashRes, qrRes] = await Promise.all([
          api.get(`/customer/dashboard?month=${month}&year=${year}`, dashConfig),
          api.get('/customers/qr-pass').catch(() => null),
        ]);

        const payload = dashRes?.data?.data || dashRes?.data || null;
        const nextQr = qrRes?.data || null;
        setData(payload);
        if (nextQr) {
          setQrPass(nextQr);
        }
        hasDataRef.current = Boolean(payload);
        const nowMs = Date.now();
        lastFetchedAtRef.current = nowMs;
        if (payload) {
          writeDashboardCache({
            user,
            key: `customer_dashboard_${month}_${year}`,
            data: { data: payload, qrPass: nextQr || qrPass },
            now: nowMs,
          });
        }
      } catch (err) {
        const errMsg =
          err?.message ||
          (isMarathiRef.current
            ? 'माहिती लोड करताना अडचण आली. कृपया पुन्हा प्रयत्न करा.'
            : 'Unable to load dashboard details. Please try again.');
        if (hasDataRef.current) {
          setRefreshError(errMsg);
        } else {
          setError(errMsg);
        }
      } finally {
        setLoading(false);
        setIsUpdating(false);
        requestInFlightRef.current = false;
      }
    },
    [selectedMonth, selectedYear, user, qrPass]
  );

  const fetchAdvancePayments = useCallback(async (forceRefresh = false) => {
    setLoadingPayments(true);
    try {
      const res = await api.get('/payments', {
        params: { page: 1, limit: 100 },
        ...(forceRefresh ? { forceRefresh: true } : {}),
      });
      setPayments(res?.data?.payments || []);
      setPaymentsLoaded(true);
    } catch {
      toast.error(
        isMarathiRef.current
          ? 'पेमेंट इतिहास लोड करता आला नाही.'
          : 'Unable to load payment history.'
      );
    } finally {
      setLoadingPayments(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard({ month: selectedMonth, year: selectedYear, force: true });
  }, [selectedMonth, selectedYear, fetchDashboard]);

  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastFetchedAtRef.current > 15000) {
        fetchDashboard({ month: selectedMonth, year: selectedYear });
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fetchDashboard, selectedMonth, selectedYear]);

  useEffect(() => {
    if (!qrModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qrModalOpen]);

  useEffect(() => {
    if (activeTab === 'advance' && !paymentsLoaded) {
      fetchAdvancePayments();
    }
  }, [activeTab, paymentsLoaded, fetchAdvancePayments]);

  useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback(() => {
      fetchDashboard({ month: selectedMonth, year: selectedYear, force: true, bypassCache: true });
    }, [fetchDashboard, selectedMonth, selectedYear]),
    onPaymentEvent: useCallback(() => {
      fetchDashboard({ month: selectedMonth, year: selectedYear, force: true, bypassCache: true });
      if (paymentsLoaded) fetchAdvancePayments(true);
    }, [fetchDashboard, selectedMonth, selectedYear, paymentsLoaded, fetchAdvancePayments]),
    onReconnect: useCallback(() => {
      if (Date.now() - lastFetchedAtRef.current > 10000) {
        fetchDashboard({ month: selectedMonth, year: selectedYear, bypassCache: true });
      }
    }, [fetchDashboard, selectedMonth, selectedYear]),
  });

  const handleLogout = () => {
    logout();
    toast.success('लॉगआउट यशस्वी झाले');
    navigate('/login', { replace: true });
  };

  const customer = data?.customer || user?.customer || {};
  const balance = data?.balance || {};
  const monthCalendar = data?.monthCalendar || {};
  const perMealRate = Number(monthCalendar.perMealRate || 0);

  // Build Attendance History rows for selected month/year (only dates <= todayStr)
  const attendanceRows = useMemo(() => {
    const days = Array.isArray(monthCalendar.days) ? monthCalendar.days : [];
    const visibleDays = days.filter((d) => d.date && d.date <= todayStr);
    return visibleDays.map((d) => {
      const meals = Array.isArray(d.mealsServed) ? d.mealsServed : [];
      const morningPresent = d.status === 'ATE' && (meals.includes('Lunch') || meals.includes('Breakfast'));
      const eveningPresent = d.status === 'ATE' && meals.includes('Dinner');
      const dayMealCount = (morningPresent ? 1 : 0) + (eveningPresent ? 1 : 0);
      const dayAmount = dayMealCount * perMealRate;
      return {
        date: d.date,
        formattedDate: formatDateDDMMYYYY(d.date),
        morningPresent,
        eveningPresent,
        dayMealCount,
        rate: perMealRate,
        amount: dayAmount,
      };
    });
  }, [monthCalendar.days, perMealRate, todayStr]);

  const monthTotalMeals = useMemo(
    () => attendanceRows.reduce((sum, r) => sum + r.dayMealCount, 0),
    [attendanceRows]
  );
  const monthTotalAmount = useMemo(
    () => attendanceRows.reduce((sum, r) => sum + r.amount, 0),
    [attendanceRows]
  );

  // Total verified advance / payments
  const totalVerifiedAdvance = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'VERIFIED')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  // Secure QR value: signed short-lived token or static customer QR token (never password/JWT/phone)
  const qrValue =
    qrPass?.signedToken || qrPass?.staticQrToken || user?.customer?.qrToken || '';

  const handleDownloadQr = () => {
    const svgEl = document.getElementById('customer-attendance-qr-svg');
    if (!svgEl) {
      toast.error('QR कोड तयार नाही.');
      return;
    }
    try {
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(svgEl);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const size = 512;
        const padding = 36;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size + 64;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, padding, padding, size - padding * 2, size - padding * 2);
        ctx.fillStyle = '#1E293B';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(customer.name || 'MessMate Customer', canvas.width / 2, size + 16);
        ctx.fillStyle = '#475569';
        ctx.font = '16px monospace';
        ctx.fillText(customer.customerCode || '', canvas.width / 2, size + 42);
        URL.revokeObjectURL(url);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `${customer.customerCode || 'messmate'}-attendance-qr.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success('QR कोड डाउनलोड झाला');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast.error('QR कोड डाउनलोड करता आला नाही.');
      };
      img.src = url;
    } catch {
      toast.error('QR कोड डाउनलोड करता आला नाही.');
    }
  };

  if (loading && !data) {
    return (
      <div className="max-w-5xl mx-auto p-4 space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard({ force: true })} />
        <DashboardSkeleton variant="customer" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-5xl mx-auto p-4 space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard({ force: true })} />
        <ErrorState
          description={error}
          onRetry={() => fetchDashboard({ force: true })}
        />
      </div>
    );
  }

  const customerInitial = (customer.name || 'ग').trim().charAt(0).toUpperCase();
  const plan = data?.plan || {};
  const billingMode = balance.billingMode || plan.billingMode || 'PAY_PER_MEAL';
  const isMonthlyPlan = billingMode === 'MONTHLY_SUBSCRIPTION';
  const totalMealsAllTime =
    monthCalendar.allTimeMealsCount ?? monthCalendar.eatenCount ?? monthTotalMeals;
  const availableBalanceRaw = balance.availableBalance ?? balance.payPerMeal?.availableBalance ?? null;
  const planTotalAmountRaw = plan.amount ?? balance.totalSubscriptionAmount ?? null;
  const planPaidAmountRaw = balance.totalPaid ?? null;
  const planPendingAmountRaw = balance.remainingAmount ?? balance.pendingBalance ?? null;
  const availableBalance = Number(availableBalanceRaw ?? 0);
  const totalApprovedDeposits = Number(
    balance.payPerMeal?.totalApprovedDeposits ?? balance.totalPaid ?? 0
  );
  const totalMealCharges = Number(
    balance.payPerMeal?.totalMealCharges ?? monthTotalAmount
  );
  const planTotalAmount = Number(planTotalAmountRaw ?? 0);
  const planPaidAmount = Number(planPaidAmountRaw ?? 0);
  const planPendingAmount = Number(planPendingAmountRaw ?? 0);
  const monthlyMealsCount = monthCalendar.eatenCount ?? monthTotalMeals;

  return (
    <div className="min-h-screen bg-[#F6F4EE] text-slate-800">
      {/* 1. MessMate Green Dashboard Header */}
      <header className="bg-[#1F5C3D] text-white shadow-sm sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/icon-192x192.png"
              alt={isMarathi ? 'बारामती मेसवाला लोगो' : 'Baramati Messwala Logo'}
              className="w-9 h-9 rounded-lg object-cover shrink-0 border border-[#FFC94A]/40"
            />
            <h1 className="text-sm sm:text-lg font-bold tracking-tight truncate">
              {isMarathi ? 'बारामती मेसवाला - माझे खाते' : 'Baramati Messwala - My Account'}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
            >
              {isMarathi ? 'EN' : 'मराठी'}
            </button>
            <span className="hidden sm:inline text-xs sm:text-sm font-semibold text-emerald-50 truncate max-w-[180px]">
              {customer.name || (isMarathi ? 'ग्राहक' : 'Customer')}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/15 hover:bg-red-600 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              aria-label={isMarathi ? 'बाहेर पडा' : 'Logout'}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isMarathi ? 'बाहेर पडा' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DashboardUpdatingTag isUpdating={isUpdating} />
        </div>
        <ColdStartBanner onManualRetry={() => fetchDashboard({ force: true })} />
        <CachedRefreshWarning
          message={refreshError}
          onRetry={() => fetchDashboard({ force: true, bypassCache: true })}
          retrying={isUpdating}
          isMarathi={isMarathi}
        />

        {/* 2. Customer Profile Card & Mode-Specific Summary */}
        <section className="bg-white rounded-2xl shadow-sm border border-[#EAE3D2] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#1F5C3D] text-white flex items-center justify-center text-lg sm:text-xl font-bold shrink-0">
              {customerInitial}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {customer.name || (isMarathi ? 'ग्राहक' : 'Customer')}
              </h2>
              <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-600 mt-0.5">
                <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{customer.phone || '—'}</span>
              </div>
            </div>
          </div>

          {isMonthlyPlan ? (
            <div className="rounded-xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#1F5C3D] uppercase">
                    {isMarathi ? 'मासिक सबस्क्रिप्शन प्लॅन' : 'Monthly Subscription'}
                  </div>
                  <div className="text-base font-extrabold text-[#123F30]">
                    {plan.name || (isMarathi ? 'मासिक प्लॅन' : 'Monthly Plan')}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-white text-[#1F5C3D] border border-[#CCE6D8]">
                  {translateStatusLabel(plan.status, isMarathi ? 'mr' : 'en')}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-emerald-50 rounded-lg p-2.5 border border-emerald-200">
                  <div className="text-emerald-800 font-semibold">
                    {isMarathi ? 'उपलब्ध टिफिन रक्कम' : 'Remaining Tiffin Amount'}
                  </div>
                  <div className="font-extrabold text-emerald-950 text-sm mt-0.5">{formatCurrencyOrUnavailable(availableBalanceRaw)}</div>
                  <div className="text-[11px] text-emerald-700 font-medium">
                    {isMarathi
                      ? `${totalMealsAllTime} टिफिन × ₹${balance.payPerMeal?.perMealRate ?? 60} वजा`
                      : `${totalMealsAllTime} tiffins × ₹${balance.payPerMeal?.perMealRate ?? 60} deducted`}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-[#EAE3D2]">
                  <div className="text-slate-500 font-semibold">{isMarathi ? 'सुरू दिनांक' : 'Start Date'}</div>
                  <div className="font-bold text-slate-900 mt-0.5">{plan.startDate ? formatDateDDMMYYYY(plan.startDate) : '—'}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-[#EAE3D2]">
                  <div className="text-slate-500 font-semibold">{isMarathi ? 'अंतिम दिनांक' : 'Expiry Date'}</div>
                  <div className="font-bold text-slate-900 mt-0.5">{plan.endDate ? formatDateDDMMYYYY(plan.endDate) : '—'}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-[#EAE3D2]">
                  <div className="text-slate-500 font-semibold">{isMarathi ? 'एकूण प्लॅन रक्कम' : 'Total Plan Amount'}</div>
                  <div className="font-extrabold text-slate-900 mt-0.5">{formatCurrencyOrUnavailable(planTotalAmountRaw)}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-[#EAE3D2]">
                  <div className="text-slate-500 font-semibold">{isMarathi ? 'भरलेली रक्कम' : 'Amount Paid'}</div>
                  <div className="font-extrabold text-emerald-700 mt-0.5">{formatCurrencyOrUnavailable(planPaidAmountRaw)}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-[#EAE3D2]">
                  <div className="text-slate-500 font-semibold">{isMarathi ? 'बाकी रक्कम' : 'Pending Amount'}</div>
                  <div className="font-extrabold text-amber-700 mt-0.5">{formatCurrencyOrUnavailable(planPendingAmountRaw)}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 sm:p-3.5">
                <div className="text-xs font-semibold text-emerald-800">
                  {isMarathi ? 'उपलब्ध टिफिन रक्कम' : 'Remaining Tiffin Amount'}
                </div>
                <div className="text-xl sm:text-2xl font-extrabold text-emerald-950 mt-1">
                  {formatINR(availableBalance)}
                </div>
                <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                  {isMarathi
                    ? `₹${balance.payPerMeal?.perMealRate ?? 60} प्रति हजेरी वजा`
                    : `−₹${balance.payPerMeal?.perMealRate ?? 60} per scan`}
                </div>
              </div>

              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 sm:p-3.5">
                <div className="text-xs font-semibold text-blue-800">
                  {isMarathi ? 'मंजूर जमा रक्कम' : 'Approved Deposits'}
                </div>
                <div className="text-xl sm:text-2xl font-extrabold text-blue-950 mt-1">
                  {formatINR(totalApprovedDeposits)}
                </div>
              </div>

              <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 sm:p-3.5">
                <div className="text-xs font-semibold text-purple-800">
                  {isMarathi ? 'एकूण जेवण खर्च' : 'Total Meal Charges'}
                </div>
                <div className="text-xl sm:text-2xl font-extrabold text-purple-950 mt-1">
                  {formatINR(totalMealCharges)}
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 sm:p-3.5">
                <div className="text-xs font-semibold text-amber-800">
                  {isMarathi ? 'एकूण जेवणे (या महिन्यात)' : 'Total Meals (Month)'}
                </div>
                <div className="text-xl sm:text-2xl font-extrabold text-amber-950 mt-1">
                  {totalMealsAllTime} ({monthlyMealsCount})
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 3. NEW FEATURE: Attendance QR Code Section */}
        <section className="bg-white rounded-2xl shadow-sm border border-[#EAE3D2] p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-3">
            <QrCode className="w-5 h-5 text-[#1F5C3D] shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {isMarathi ? 'माझा हजेरी QR कोड' : 'My Attendance QR Code'}
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs shrink-0">
              {qrValue ? (
                <QRCodeSVG
                  id="customer-attendance-qr-svg"
                  value={qrValue}
                  size={156}
                  level="M"
                  includeMargin={true}
                />
              ) : (
                <div className="w-[156px] h-[156px] flex items-center justify-center bg-slate-50 text-xs text-slate-500 rounded-lg">
                  {isMarathi ? 'QR उपलब्ध नाही' : 'QR unavailable'}
                </div>
              )}
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2.5">
              <div>
                <div className="text-base font-bold text-slate-900">
                  {customer.name || (isMarathi ? 'ग्राहक' : 'Customer')}
                </div>
                <div className="text-xs font-semibold text-slate-600">
                  Customer ID: <span className="font-mono text-slate-800">{customer.customerCode || '—'}</span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-700 font-medium">
                {isMarathi
                  ? 'हजेरी लावण्यासाठी हा QR कोड स्टाफला दाखवा.'
                  : 'Show this QR code to mess staff to mark attendance.'}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  disabled={!qrValue}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F5C3D] hover:bg-[#16452D] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isMarathi ? 'QR कोड डाउनलोड करा' : 'Download QR Code'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  disabled={!qrValue}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs sm:text-sm font-semibold border border-slate-300 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4 shrink-0" />
                  <span>{isMarathi ? 'QR कोड मोठा करा' : 'Enlarge QR Code'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Attendance & Advance History Tabs */}
        <section className="bg-white rounded-2xl shadow-sm border border-[#EAE3D2] overflow-hidden">
          <div className="flex border-b border-[#EAE3D2] bg-[#FAF6ED]/60">
            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className={`flex-1 min-h-[44px] py-3 px-4 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'attendance'
                  ? 'border-[#1F5C3D] text-[#1F5C3D] bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span>{isMarathi ? 'दैनिक हजेरी' : 'Daily Attendance'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('advance')}
              className={`flex-1 min-h-[44px] py-3 px-4 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'advance'
                  ? 'border-[#1F5C3D] text-[#1F5C3D] bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span>{isMarathi ? 'जमा / ॲडव्हान्स इतिहास' : 'Advance History'}</span>
            </button>
          </div>

          {activeTab === 'attendance' ? (
            <div className="p-4 sm:p-5 space-y-4">
              {/* 5. Month & Year Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {isMarathi ? 'हजेरी तपशील' : 'Attendance Details'}
                </h3>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={isMarathi ? 'महिना निवडा' : 'Select month'}
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1F5C3D]"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {isMarathi ? m.mr : m.en}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={isMarathi ? 'वर्ष निवडा' : 'Select year'}
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1F5C3D]"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 6. Attendance History Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <th className="py-2.5 px-3 font-bold">{isMarathi ? 'तारीख' : 'Date'}</th>
                      <th className="py-2.5 px-3 font-bold text-center">{isMarathi ? '🌅 सकाळ' : '🌅 Morning'}</th>
                      <th className="py-2.5 px-3 font-bold text-center">{isMarathi ? '🌃 संध्याकाळ' : '🌃 Evening'}</th>
                      {!isMonthlyPlan && (
                        <>
                          <th className="py-2.5 px-3 font-bold text-right">{isMarathi ? 'दर (₹)' : 'Rate (₹)'}</th>
                          <th className="py-2.5 px-3 font-bold text-right">{isMarathi ? 'रक्कम (₹)' : 'Amount (₹)'}</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {attendanceRows.length === 0 ? (
                      <tr>
                        <td colSpan={isMonthlyPlan ? 3 : 5} className="py-6 text-center text-slate-500 font-medium">
                          {isMarathi ? 'या महिन्यासाठी हजेरी नोंदी उपलब्ध नाहीत.' : 'No attendance records available for this month.'}
                        </td>
                      </tr>
                    ) : (
                      attendanceRows.map((row) => (
                        <tr key={row.date} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                            {row.formattedDate}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {row.morningPresent ? (
                              <span
                                className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700"
                                title="उपस्थित"
                              >
                                <Check className="w-4 h-4" />
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-100 text-red-600"
                                title="अनुपस्थित"
                              >
                                <X className="w-4 h-4" />
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {row.eveningPresent ? (
                              <span
                                className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700"
                                title="उपस्थित"
                              >
                                <Check className="w-4 h-4" />
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-100 text-red-600"
                                title="अनुपस्थित"
                              >
                                <X className="w-4 h-4" />
                              </span>
                            )}
                          </td>
                          {!isMonthlyPlan && (
                            <>
                              <td className="py-2.5 px-3 text-right text-slate-700 font-medium">
                                {formatINR(row.rate)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                {formatINR(row.amount)}
                              </td>
                            </>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                  {attendanceRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#F0F6F2] border-t-2 border-[#CCE6D8] font-bold text-[#123F30]">
                        <td className="py-2.5 px-3" colSpan={isMonthlyPlan ? 3 : 2}>
                          {isMarathi ? 'एकूण जेवणे' : 'Total Meals'}: {monthTotalMeals}
                        </td>
                        {!isMonthlyPlan && (
                          <>
                            <td className="py-2.5 px-3 text-right" colSpan={2}>
                              {isMarathi ? 'एकूण रक्कम' : 'Total Amount'}:
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {formatINR(monthTotalAmount)}
                            </td>
                          </>
                        )}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          ) : (
            /* 8. Advance History Tab */
            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {isMarathi ? 'जमा / ॲडव्हान्स इतिहास' : 'Deposit & Advance History'}
                </h3>
                <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-bold text-emerald-800">
                  {isMarathi ? 'एकूण जमा (मंजूर):' : 'Total Verified:'} {formatINR(totalVerifiedAdvance)}
                </div>
              </div>

              {loadingPayments ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  {isMarathi ? 'पेमेंट माहिती लोड होत आहे...' : 'Loading payment history...'}
                </div>
              ) : payments.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  {isMarathi ? 'अद्याप कोणतीही पेमेंट नोंद उपलब्ध नाही.' : 'No payment records found yet.'}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="py-2.5 px-3 font-bold">{isMarathi ? 'तारीख' : 'Date'}</th>
                        <th className="py-2.5 px-3 font-bold">{isMarathi ? 'तपशील' : 'Details'}</th>
                        <th className="py-2.5 px-3 font-bold text-right">{isMarathi ? 'रक्कम (₹)' : 'Amount (₹)'}</th>
                        <th className="py-2.5 px-3 font-bold text-center">{isMarathi ? 'स्थिती' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {payments.map((p) => {
                        const badge = getPaymentStatusBadge(p.status, isMarathi);
                        const descParts = [
                          p.paymentNumber,
                          p.paymentMethod,
                          p.notes,
                        ].filter(Boolean);
                        return (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                              {formatDateDDMMYYYY(p.createdAt)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              {descParts.join(' • ') || (isMarathi ? 'मेस पेमेंट' : 'Mess Payment')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                              {formatINR(p.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-emerald-50 border-t-2 border-emerald-200 font-bold text-emerald-950">
                        <td className="py-2.5 px-3" colSpan={2}>
                          {isMarathi ? 'एकूण मंजूर ॲडव्हान्स / जमा' : 'Total Verified Advance / Paid'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {formatINR(totalVerifiedAdvance)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Enlarged QR Modal */}
      {qrModalOpen && qrValue && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isMarathi ? 'मोठा हजेरी QR कोड' : 'Enlarged Attendance QR Code'}
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">
                {isMarathi ? 'माझा हजेरी QR कोड' : 'My Attendance QR Code'}
              </h4>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                aria-label={isMarathi ? 'बंद करा' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="inline-block bg-white p-3 rounded-xl border border-slate-200">
              <QRCodeSVG value={qrValue} size={240} level="M" includeMargin={true} />
            </div>

            <div>
              <div className="text-base font-bold text-slate-900">
                {customer.name || (isMarathi ? 'ग्राहक' : 'Customer')}
              </div>
              <div className="text-xs font-mono text-slate-600">
                {customer.customerCode || ''}
              </div>
              <p className="text-xs text-slate-600 mt-1">
                {isMarathi
                  ? 'हजेरी लावण्यासाठी हा QR कोड स्टाफला दाखवा.'
                  : 'Show this QR code to mess staff to mark attendance.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#1F5C3D] hover:bg-[#16452D] text-white text-sm font-semibold cursor-pointer"
            >
              {isMarathi ? 'बंद करा' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
