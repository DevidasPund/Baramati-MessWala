import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  Download,
  Maximize2,
  X,
  UtensilsCrossed,
  CalendarCheck,
  Receipt,
  ChevronLeft,
  ChevronRight,
  Star,
  CheckCircle2,
  Clock,
  ShieldCheck,
  User,
  SkipForward,
  PlusCircle,
  WifiOff,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  ColdStartBanner,
} from '../../components/common/StatePrimitives';
import { PullToRefresh, LastUpdatedBar } from '../../components/common/PullToRefresh';

const QR_CACHE_KEY = 'messmate_cached_customer_qr';
const RATED_DAY_KEY = 'messmate_customer_rated_day';

const getISTNowInfo = () => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  const todayStr = `${map.year}-${String(map.month).padStart(2, '0')}-${String(map.day).padStart(2, '0')}`;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    todayStr,
  };
};

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const formatMenuItems = (items) => {
  if (!items) return [];
  if (Array.isArray(items)) return items.filter(Boolean);
  if (typeof items === 'string') {
    return items
      .split(/[,|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

export const CustomerDashboardPage = () => {
  const { user } = useAuth();
  const { t, isMarathi } = useLanguage();
  const istNow = getISTNowInfo();

  const [selectedMonth, setSelectedMonth] = useState(istNow.month);
  const [selectedYear, setSelectedYear] = useState(istNow.year);

  const [data, setData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const requestInFlightRef = useRef(false);

  // Modals & Interactive States
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedDayDetail, setSelectedDayDetail] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [extraMealType, setExtraMealType] = useState('DINNER');
  const [extraNote, setExtraNote] = useState('');

  // Meal Rating state (shown only after taking a meal today, hidden/completed once rated)
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratedToday, setRatedToday] = useState(() => {
    try {
      return localStorage.getItem(RATED_DAY_KEY) === istNow.todayStr;
    } catch {
      return false;
    }
  });

  // Cache QR token offline whenever available
  useEffect(() => {
    if (user?.customer?.qrToken) {
      try {
        localStorage.setItem(
          QR_CACHE_KEY,
          JSON.stringify({
            name: user.customer.name,
            customerCode: user.customer.customerCode,
            qrToken: user.customer.qrToken,
            cachedAt: Date.now(),
          })
        );
      } catch {
        // ignore quota errors
      }
    }
  }, [user?.customer]);

  const fetchDashboard = useCallback(
    async (month = selectedMonth, year = selectedYear, isManualRefresh = false) => {
      if (requestInFlightRef.current) return;
      requestInFlightRef.current = true;

      if (isManualRefresh) {
        setRefreshing(true);
      } else if (!data) {
        setLoading(true);
      }
      setError(null);

      try {
        const [dashRes, invRes, payRes] = await Promise.all([
          api.get(`/customer/dashboard?month=${month}&year=${year}`),
          api.get('/invoices').catch(() => null),
          api.get('/payments').catch(() => null),
        ]);
        const payload = dashRes?.data?.data || dashRes?.data || null;
        setData(payload);
        if (invRes?.data?.invoices) setInvoices(invRes.data.invoices);
        if (payRes?.data?.payments) setPayments(payRes.data.payments);
        setLastUpdated(new Date());
      } catch (err) {
        setError(err?.message || t('common.errorDesc'));
      } finally {
        setLoading(false);
        setRefreshing(false);
        requestInFlightRef.current = false;
      }
    },
    [selectedMonth, selectedYear, data, t]
  );

  useEffect(() => {
    fetchDashboard(selectedMonth, selectedYear, false);
  }, [selectedMonth, selectedYear]);

  const handleMonthChange = (delta) => {
    let m = selectedMonth + delta;
    let y = selectedYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setSelectedMonth(m);
    setSelectedYear(y);
  };

  const handleDayClick = async (dayObj) => {
    const dayNum = dayObj.dayNumber || dayObj.day;
    const dateStr =
      dayObj.date ||
      `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;

    setSelectedDayDetail({
      day: dayNum,
      date: dateStr,
      status: dayObj.status,
      loading: true,
      mealsServedList: Array.isArray(dayObj.mealsServed) ? dayObj.mealsServed : [],
    });

    try {
      const res = await api.get(`/customer/day/${dateStr}`);
      const detail = res?.data?.data || res?.data;
      if (detail) {
        setSelectedDayDetail((prev) => ({
          ...prev,
          loading: false,
          formattedDate: detail.formattedDate,
          status: detail.status || prev.status,
          charge: detail.charge,
          mealsServedList: detail.mealsServed || prev.mealsServedList,
          menus: detail.menus || [],
        }));
      }
    } catch {
      setSelectedDayDetail((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const handleSkipMeal = async (mealType = 'DINNER') => {
    const isCutoffPassed =
      mealType === 'LUNCH' ? data?.cutoff?.lunchCutoffPassed : data?.cutoff?.dinnerCutoffPassed;
    if (isCutoffPassed) {
      const cutoffTime =
        mealType === 'LUNCH' ? data?.cutoff?.lunchCutoff || '10:00' : data?.cutoff?.dinnerCutoff || '17:00';
      toast.error(
        isMarathi
          ? `कटऑफ वेळ (${cutoffTime} IST) संपली आहे.`
          : `Cutoff time (${cutoffTime} IST) has passed.`
      );
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.post('/customer/skip', {
        mealType,
        reason: 'Skipped from customer dashboard',
      });
      toast.success(
        res?.data?.message ||
          (isMarathi ? 'डबा वगळण्याची नोंद झाली.' : 'Meal skip recorded.')
      );
      fetchDashboard(selectedMonth, selectedYear, true);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'डबा वगळता आला नाही.' : 'Failed to skip meal.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleRequestExtra = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await api.post('/customer/extra', {
        mealType: extraMealType,
        note: extraNote.trim() || undefined,
      });
      toast.success(isMarathi ? 'अतिरिक्त जेवणाची विनंती पाठवली!' : 'Extra meal request sent!');
      setExtraModalOpen(false);
      setExtraNote('');
      fetchDashboard(selectedMonth, selectedYear, true);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'विनंती पाठवता आली नाही.' : 'Request failed.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownloadQrPng = () => {
    const svg = document.getElementById('customer-dashboard-qr-svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width || 300;
      canvas.height = img.height || 300;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `${customerCode}_QR.png`;
      link.href = pngUrl;
      link.click();
      toast.success(t('customer.qr.savedSuccess'));
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  const handleSubmitMealRating = async (e) => {
    e.preventDefault();
    setSubmittingRating(true);
    try {
      await api.post('/customer/feedback', {
        rating: ratingValue,
        comments: ratingComment.trim() || undefined,
        mealType: istNow.hour >= 15 ? 'DINNER' : 'LUNCH',
      });
      try {
        localStorage.setItem(RATED_DAY_KEY, istNow.todayStr);
      } catch {
        // ignore storage errors
      }
      setRatedToday(true);
      setRatingComment('');
      toast.success(t('customer.rating.submitted'));
    } catch {
      toast.error(isMarathi ? 'रेटिंग पाठवता आले नाही.' : 'Could not submit rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  // Derived data from real backend responses
  const customerName = data?.customer?.name || user?.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer');
  const customerCode = data?.customer?.customerCode || user?.customer?.customerCode || 'BMW-MEMBER';
  const planName = data?.plan?.name || t('customer.hero.noPlan');
  const daysLeft = data?.plan?.daysLeft ?? null;
  const planEndDate = data?.plan?.endDate
    ? new Date(data.plan.endDate).toLocaleDateString(isMarathi ? 'mr-IN' : 'en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  let cachedQr = null;
  try {
    cachedQr = JSON.parse(localStorage.getItem(QR_CACHE_KEY) || 'null');
  } catch {
    cachedQr = null;
  }
  const qrToken = user?.customer?.qrToken || cachedQr?.qrToken || '';
  const isOfflineCachedQr = !user?.customer?.qrToken && Boolean(cachedQr?.qrToken);

  const pendingBill = Number(data?.balance?.pendingBalance ?? 0);
  const advanceBalance = Number(user?.customer?.advanceBalance ?? data?.balance?.advanceBalance ?? 0);
  const depositDisplay = advanceBalance > 0 ? advanceBalance : Number(data?.balance?.paidThisMonth ?? 0);
  const mealsThisMonth = Number(data?.monthCalendar?.eatenCount ?? 0);

  const todayLunch = data?.todayMeals?.lunch || {};
  const todayDinner = data?.todayMeals?.dinner || {};
  const todayLunchTaken = Boolean(todayLunch.delivered);
  const todayDinnerTaken = Boolean(todayDinner.delivered);
  const hasTakenMealToday = todayLunchTaken || todayDinnerTaken;

  const isDinnerWindow = istNow.hour >= 15;
  const nextMealTimeText = isDinnerWindow
    ? isMarathi
      ? '७:३० संध्याकाळी (रात्रीचे जेवण)'
      : '7:30 PM (Dinner)'
    : isMarathi
    ? '१२:०० दुपारी (दुपारचे जेवण)'
    : '12:00 PM (Lunch)';

  const calendarDays = data?.monthCalendar?.days || [];
  const presentCount = calendarDays.filter((d) => d.status === 'ATE').length;
  const absentCount = calendarDays.filter((d) => d.status === 'SKIPPED' || d.status === 'ABSENT').length;
  const holidayCount = calendarDays.filter((d) => d.status === 'HOLIDAY' || d.status === 'NO_MEAL').length;

  const lunchItems = formatMenuItems(todayLunch.menuItems || todayLunch.items);
  const dinnerItems = formatMenuItems(todayDinner.menuItems || todayDinner.items);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard(selectedMonth, selectedYear, true)} />
        <DashboardSkeleton variant="customer" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard(selectedMonth, selectedYear, true)} />
        <ErrorState
          description={error}
          onRetry={() => fetchDashboard(selectedMonth, selectedYear, true)}
          retrying={refreshing}
        />
      </div>
    );
  }

  return (
    <PullToRefresh onRefresh={() => fetchDashboard(selectedMonth, selectedYear, true)} refreshing={refreshing}>
      <div className="space-y-5">
        <ColdStartBanner onManualRetry={() => fetchDashboard(selectedMonth, selectedYear, true)} />

        {/* Last Updated + Manual Refresh */}
        <LastUpdatedBar
          lastUpdated={lastUpdated}
          onRefresh={() => fetchDashboard(selectedMonth, selectedYear, true)}
          refreshing={refreshing}
        />

        {/* 1. Forest-Green Hero Card */}
        <section className="rounded-2xl bg-gradient-to-br from-[#205D48] to-[#123F30] text-white p-5 sm:p-6 shadow-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold text-[#FAF6ED]">
                <Clock className="w-3.5 h-3.5 text-[#FFC94A]" />
                <span>
                  {t('customer.hero.nextMealTime')}: {nextMealTimeText}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {isMarathi ? `नमस्कार, ${customerName}` : `Welcome, ${customerName}`}
              </h1>

              {/* Today's Meal Status Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                    todayLunchTaken
                      ? 'bg-[#21865B] text-white'
                      : 'bg-white/15 text-[#FAF6ED] border border-white/20'
                  }`}
                >
                  <span>{t('customer.hero.todayLunch')}:</span>
                  <span>
                    {todayLunchTaken ? t('customer.hero.mealTaken') : t('customer.hero.mealNotTaken')}
                  </span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                    todayDinnerTaken
                      ? 'bg-[#21865B] text-white'
                      : 'bg-white/15 text-[#FAF6ED] border border-white/20'
                  }`}
                >
                  <span>{t('customer.hero.todayDinner')}:</span>
                  <span>
                    {todayDinnerTaken ? t('customer.hero.mealTaken') : t('customer.hero.mealNotTaken')}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#FFC94A] hover:bg-[#f5bc38] text-[#123F30] font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>{t('customer.hero.showQr')}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => handleSkipMeal(isDinnerWindow ? 'DINNER' : 'LUNCH')}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'डबा वगळा' : 'Skip Meal'}</span>
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setExtraModalOpen(true)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'अतिरिक्त' : 'Extra'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Profile Card */}
        <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF6ED] border border-[#205D48]/20 text-[#205D48] flex items-center justify-center font-extrabold text-lg shrink-0">
              {customerName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#24352D] truncate">{customerName}</h2>
                <span className="px-2 py-0.5 rounded-lg bg-[#F4F6F1] text-[#205D48] text-[11px] font-mono font-bold">
                  {customerCode}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#758179] mt-0.5">
                {t('customer.hero.activePlan')}: <span className="text-[#24352D]">{planName}</span>
                {planEndDate ? ` • ${planEndDate}` : ''}
                {daysLeft !== null ? ` (${daysLeft}d)` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/customer/profile"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F6F1] hover:bg-[#FAF6ED] text-[#24352D] text-xs font-bold inline-flex items-center gap-1.5 border border-stone-200/80"
            >
              <User className="w-3.5 h-3.5 text-[#205D48]" />
              <span>{t('customer.nav.profile')}</span>
            </Link>
            <Link
              to="/customer/security"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FAF6ED] hover:bg-[#F4F6F1] text-[#205D48] text-xs font-bold inline-flex items-center gap-1.5 border border-[#205D48]/20"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t('customer.nav.security')}</span>
            </Link>
          </div>
        </section>

        {/* 3. Three Summary Tiles */}
        <section aria-label="Account summary" className="mobile-cards-scroll-compact md:grid md:grid-cols-3 md:gap-3">
          <Link
            to="/customer/bills"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs hover:border-[#205D48]/40 transition-colors flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-bold text-[#758179]">{t('customer.summary.pendingBill')}</span>
            <span
              className={`text-xl font-extrabold ${
                pendingBill > 0 ? 'text-[#D94A43]' : 'text-[#21865B]'
              }`}
            >
              {formatCurrency(pendingBill)}
            </span>
          </Link>

          <Link
            to="/customer/bills"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs hover:border-[#205D48]/40 transition-colors flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-bold text-[#758179]">{t('customer.summary.depositBalance')}</span>
            <span className="text-xl font-extrabold text-[#205D48]">
              {formatCurrency(depositDisplay)}
            </span>
          </Link>

          <Link
            to="/customer/attendance"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs hover:border-[#205D48]/40 transition-colors flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-bold text-[#758179]">{t('customer.summary.mealsThisMonth')}</span>
            <span className="text-xl font-extrabold text-[#24352D]">
              {mealsThisMonth} <span className="text-xs font-bold text-[#758179]">{t('customer.summary.mealsUnit')}</span>
            </span>
          </Link>
        </section>

        {/* 4. QR Pass directly below Summary Tiles */}
        <section className="rounded-2xl bg-white border border-stone-200/80 p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-2 flex-1">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#205D48] bg-[#FAF6ED] px-3 py-1 rounded-full border border-[#205D48]/15">
                <QrCode className="w-3.5 h-3.5" />
                <span>{t('customer.qr.title')}</span>
                {isOfflineCachedQr && (
                  <span className="inline-flex items-center gap-1 text-[#E8A33A]">
                    <WifiOff className="w-3 h-3" /> {t('customer.qr.cachedOffline')}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-extrabold text-[#24352D]">{customerCode}</h2>
              <p className="text-xs sm:text-sm text-[#758179] max-w-md">{t('customer.qr.subtitle')}</p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                  <span>{t('customer.qr.fullscreen')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQrPng}
                  disabled={!qrToken}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF6ED] hover:bg-[#F4F6F1] text-[#24352D] border border-stone-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-[#205D48]" />
                  <span>{t('customer.qr.downloadPng')}</span>
                </button>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-stone-200 shrink-0">
              {qrToken ? (
                <QRCodeSVG
                  id="customer-dashboard-qr-svg"
                  value={qrToken}
                  size={136}
                  bgColor="#FFFFFF"
                  fgColor="#123F30"
                  level="M"
                />
              ) : (
                <div className="w-[136px] h-[136px] flex items-center justify-center text-xs text-[#758179] text-center p-2">
                  {t('common.noData')}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 5. Three Primary Customer Sections Quick Hub */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            to="/customer/attendance"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 hover:border-[#205D48]/50 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-extrabold text-[#24352D]">{t('customer.sections.attendanceTitle')}</p>
              <p className="text-xs text-[#758179] mt-0.5">
                {t('customer.calendar.presentDays', { count: presentCount })}
              </p>
            </div>
            <CalendarCheck className="w-5 h-5 text-[#205D48] shrink-0" />
          </Link>

          <Link
            to="/customer/bills"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 hover:border-[#205D48]/50 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-extrabold text-[#24352D]">{t('customer.sections.paymentsTitle')}</p>
              <p className="text-xs text-[#758179] mt-0.5">
                {invoices.length > 0
                  ? `${invoices.length} ${isMarathi ? 'पावत्या' : 'Invoices'} • ${payments.length} ${
                      isMarathi ? 'पेमेंट्स' : 'Payments'
                    }`
                  : formatCurrency(depositDisplay)}
              </p>
            </div>
            <Receipt className="w-5 h-5 text-[#205D48] shrink-0" />
          </Link>

          <Link
            to="/customer/my-qr"
            className="rounded-2xl bg-white border border-stone-200/80 p-4 hover:border-[#205D48]/50 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-extrabold text-[#24352D]">{t('customer.sections.qrTitle')}</p>
              <p className="text-xs text-[#758179] mt-0.5">{customerCode}</p>
            </div>
            <QrCode className="w-5 h-5 text-[#205D48] shrink-0" />
          </Link>
        </section>

        {/* 6. Monthly Attendance Calendar */}
        <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#24352D]">{t('customer.calendar.title')}</h2>
              <p className="text-xs text-[#758179]">
                {data?.monthCalendar?.monthName || `${selectedMonth}/${selectedYear}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleMonthChange(-1)}
                aria-label="Previous month"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] hover:bg-[#FAF6ED] text-[#24352D] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleMonthChange(1)}
                aria-label="Next month"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] hover:bg-[#FAF6ED] text-[#24352D] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Color-coded Day Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarDays.map((dayObj) => {
              const dayNum = dayObj.dayNumber || dayObj.day;
              const status = dayObj.status;
              let tileClasses = 'bg-[#F4F6F1] text-[#758179] border-stone-200';
              if (status === 'ATE') {
                tileClasses = 'bg-[#21865B]/15 text-[#21865B] border-[#21865B]/40 font-extrabold';
              } else if (status === 'SKIPPED' || status === 'ABSENT') {
                tileClasses = 'bg-[#D94A43]/15 text-[#D94A43] border-[#D94A43]/40 font-extrabold';
              } else if (status === 'HOLIDAY' || status === 'NO_MEAL') {
                tileClasses = 'bg-stone-100 text-stone-500 border-stone-200';
              }
              return (
                <button
                  key={dayObj.date || dayNum}
                  type="button"
                  onClick={() => handleDayClick(dayObj)}
                  className={`min-h-[40px] rounded-xl border text-xs flex items-center justify-center transition-colors cursor-pointer ${tileClasses} ${
                    dayObj.isToday ? 'ring-2 ring-[#205D48]' : ''
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          {/* Summary Legend */}
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-[#21865B]">
              <span className="w-3 h-3 rounded-full bg-[#21865B]" />
              {t('customer.calendar.present')}: {presentCount}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#D94A43]">
              <span className="w-3 h-3 rounded-full bg-[#D94A43]" />
              {t('customer.calendar.absent')}: {absentCount}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#758179]">
              <span className="w-3 h-3 rounded-full bg-stone-400" />
              {t('customer.calendar.holiday')}: {holidayCount}
            </span>
          </div>
        </section>

        {/* 7. Daily Menu (Separate Lunch & Dinner Cards) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#24352D]">{t('customer.menu.title')}</h2>
            <Link to="/customer/menu" className="text-xs font-bold text-[#205D48] hover:underline">
              {t('common.viewAll')}
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Lunch Card */}
            <div className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#205D48] inline-flex items-center gap-1.5">
                  <UtensilsCrossed className="w-4 h-4" />
                  {t('customer.menu.lunch')}
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    todayLunchTaken
                      ? 'bg-[#21865B]/15 text-[#21865B]'
                      : 'bg-[#FAF6ED] text-[#758179]'
                  }`}
                >
                  {todayLunchTaken ? t('customer.hero.mealTaken') : t('customer.hero.mealNotTaken')}
                </span>
              </div>
              {lunchItems.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {lunchItems.map((item, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-[#24352D] text-xs font-semibold border border-stone-200/70"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={UtensilsCrossed}
                  title={t('customer.menu.notPublished')}
                  description={t('customer.menu.addMenuHint')}
                  className="p-4"
                />
              )}
            </div>

            {/* Dinner Card */}
            <div className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#205D48] inline-flex items-center gap-1.5">
                  <UtensilsCrossed className="w-4 h-4" />
                  {t('customer.menu.dinner')}
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    todayDinnerTaken
                      ? 'bg-[#21865B]/15 text-[#21865B]'
                      : 'bg-[#FAF6ED] text-[#758179]'
                  }`}
                >
                  {todayDinnerTaken ? t('customer.hero.mealTaken') : t('customer.hero.mealNotTaken')}
                </span>
              </div>
              {dinnerItems.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {dinnerItems.map((item, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-[#24352D] text-xs font-semibold border border-stone-200/70"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={UtensilsCrossed}
                  title={t('customer.menu.notPublished')}
                  description={t('customer.menu.addMenuHint')}
                  className="p-4"
                />
              )}
            </div>
          </div>
        </section>

        {/* 8. Meal Rating — shown ONLY after taking a meal today, and hidden/marked complete after rating */}
        {hasTakenMealToday && !ratedToday && (
          <section className="rounded-2xl bg-[#FAF6ED] border border-[#205D48]/25 p-5 space-y-3">
            <div>
              <h2 className="text-base font-extrabold text-[#24352D]">{t('customer.rating.title')}</h2>
              <p className="text-xs text-[#758179] mt-0.5">{t('customer.rating.subtitle')}</p>
            </div>
            <form onSubmit={handleSubmitMealRating} className="space-y-3">
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingValue(star)}
                    aria-label={`${star} stars`}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-stone-200 flex items-center justify-center cursor-pointer"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= ratingValue
                          ? 'text-[#E8A33A] fill-[#E8A33A]'
                          : 'text-stone-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder={t('customer.rating.commentPlaceholder')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-sm text-[#24352D] focus:outline-none focus:border-[#205D48] min-h-[44px]"
              />
              <button
                type="submit"
                disabled={submittingRating}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submittingRating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t('customer.rating.submit')}</span>
              </button>
            </form>
          </section>
        )}

        {/* Fullscreen QR Modal */}
        {qrModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4 relative shadow-2xl">
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label={t('common.close')}
                className="absolute top-3 right-3 min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] text-[#24352D] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="space-y-1 pt-2">
                <h3 className="text-lg font-extrabold text-[#24352D]">{customerName}</h3>
                <p className="text-xs font-mono font-bold text-[#205D48]">{customerCode}</p>
              </div>
              <div className="p-4 rounded-2xl bg-[#FAF6ED] inline-block border border-stone-200">
                {qrToken ? (
                  <QRCodeSVG value={qrToken} size={220} bgColor="#FFFFFF" fgColor="#123F30" level="M" />
                ) : (
                  <p className="text-xs text-[#758179]">{t('common.noData')}</p>
                )}
              </div>
              <p className="text-xs text-[#758179]">{t('customer.qr.subtitle')}</p>
            </div>
          </div>
        )}

        {/* Day Detail Modal */}
        {selectedDayDetail && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-3 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[#24352D]">
                  {selectedDayDetail.formattedDate || selectedDayDetail.date}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedDayDetail(null)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs font-bold text-[#205D48]">
                {selectedDayDetail.status || t('common.noData')}
              </p>
              {selectedDayDetail.mealsServedList?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedDayDetail.mealsServedList.map((m, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-xs font-bold text-[#24352D]"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Extra Meal Request Modal */}
        {extraModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleRequestExtra}
              className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[#24352D]">
                  {isMarathi ? 'अतिरिक्त जेवण विनंती' : 'Request Extra Meal'}
                </h3>
                <button
                  type="button"
                  onClick={() => setExtraModalOpen(false)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {['LUNCH', 'DINNER'].map((mt) => (
                  <button
                    key={mt}
                    type="button"
                    onClick={() => setExtraMealType(mt)}
                    className={`min-h-[44px] rounded-xl text-xs font-bold border cursor-pointer ${
                      extraMealType === mt
                        ? 'bg-[#205D48] text-white border-[#205D48]'
                        : 'bg-[#F4F6F1] text-[#24352D] border-stone-200'
                    }`}
                  >
                    {mt === 'LUNCH' ? t('customer.menu.lunch') : t('customer.menu.dinner')}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder={isMarathi ? 'नोंद (ऐच्छिक)...' : 'Optional note...'}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F4F6F1] border border-stone-200 text-sm min-h-[44px]"
              />
              <button
                type="submit"
                disabled={actionLoading}
                className="w-full min-h-[44px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isMarathi ? 'विनंती पाठवा' : 'Submit Request'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
};
