import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  CalendarCheck,
  ChevronRight,
  UtensilsCrossed,
  QrCode,
  PauseCircle,
  Star,
  AlertCircle,
  MessageCircle,
  Sparkles,
  Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateDDMMYYYY, formatDateLocale, getTodayISTInputValue } from '../../utils/date';
import { classifySubscriptionState } from '../../utils/subscriptionValidity';
import { getLocalizedPlanName, getStatusLabel, formatCurrencyIN } from '../../components/admin/DashboardSections';
import {
  DashboardSkeleton,
  ErrorState,
  ColdStartBanner,
} from '../../components/common/StatePrimitives';
import { PullToRefresh, LastUpdatedBar } from '../../components/common/PullToRefresh';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';
import { OneTapMealSkipCard } from '../../components/customer/OneTapMealSkipCard';

const getISTNowInfo = () => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
  };
};

const getCurrentMealKeyIST = (hour) => {
  if (hour >= 6 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 16) return 'LUNCH';
  return 'DINNER';
};

const addDaysIST = (dateStr, deltaDays) => {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export const CustomerDashboardPage = () => {
  const { user } = useAuth();
  const { t, isMarathi, toggleLang } = useLanguage();
  const istNow = getISTNowInfo();
  const currentMealKey = getCurrentMealKeyIST(istNow.hour);

  const [data, setData] = useState(null);
  const [qrPass, setQrPass] = useState(null);
  const [todayMenu, setTodayMenu] = useState([]);
  const [tomorrowMenu, setTomorrowMenu] = useState([]);
  const [showTomorrowMenu, setShowTomorrowMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [ownerPhone, setOwnerPhone] = useState(import.meta.env.VITE_OWNER_PHONE || '9209184035');
  const requestInFlightRef = useRef(false);
  const hasDataRef = useRef(false);
  const skipSectionRef = useRef(null);

  const fetchDashboard = useCallback(
    async (isManualRefresh = false) => {
      if (requestInFlightRef.current) return;
      requestInFlightRef.current = true;

      if (isManualRefresh) {
        setRefreshing(true);
      } else if (!hasDataRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const todayStr = getTodayISTInputValue();
        const tomorrowStr = addDaysIST(todayStr, 1);
        const [dashRes, qrRes, todayMenuRes, tomorrowMenuRes, settingsRes] = await Promise.all([
          api.get(`/customer/dashboard?month=${istNow.month}&year=${istNow.year}`),
          api.get('/customers/qr-pass').catch(() => null),
          api.get('/menu/today', { params: { date: todayStr } }).catch(() => null),
          api.get('/menu/today', { params: { date: tomorrowStr } }).catch(() => null),
          api.get('/settings/public').catch(() => null),
        ]);

        const payload = dashRes?.data?.data || dashRes?.data || null;
        setData(payload);

        if (qrRes?.data) {
          setQrPass(qrRes.data);
        }

        const tMenu = todayMenuRes?.data?.menus || todayMenuRes?.data?.menu || [];
        setTodayMenu(Array.isArray(tMenu) ? tMenu : []);

        const tmMenu = tomorrowMenuRes?.data?.menus || tomorrowMenuRes?.data?.menu || [];
        setTomorrowMenu(Array.isArray(tmMenu) ? tmMenu : []);

        const settingsPhone = settingsRes?.data?.settings?.phone;
        if (settingsPhone) {
          const clean = String(settingsPhone).replace(/\D/g, '').slice(-10);
          if (clean.length === 10) setOwnerPhone(clean);
        }

        hasDataRef.current = Boolean(payload);
        setLastUpdated(new Date());
      } catch (err) {
        setError(err?.message || t('common.errorDesc'));
      } finally {
        setLoading(false);
        setRefreshing(false);
        requestInFlightRef.current = false;
      }
    },
    [istNow.month, istNow.year, t]
  );

  useEffect(() => {
    fetchDashboard(false);
    const onFocus = () => fetchDashboard(false);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fetchDashboard]);

  useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback(() => {
      fetchDashboard(false);
    }, [fetchDashboard]),
    onReconnect: useCallback(() => {
      fetchDashboard(false);
    }, [fetchDashboard]),
  });

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard(true)} />
        <DashboardSkeleton variant="customer" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard(true)} />
        <ErrorState
          description={error}
          onRetry={() => fetchDashboard(true)}
          retrying={refreshing}
        />
      </div>
    );
  }

  const customer = data?.customer || user?.customer || {};
  const customerName = customer?.name || (isMarathi ? 'ग्राहक' : 'Customer');
  const firstName = customerName.split(' ')[0] || customerName;
  const customerCode = customer?.customerCode || 'BMW-MEMBER';
  const planName = data?.plan?.name ? getLocalizedPlanName(data.plan.name, isMarathi) : t('customer.hero.noPlan');
  const planEndDate = data?.plan?.endDate ? formatDateDDMMYYYY(data.plan.endDate) : null;
  const subscriptionObj = data?.subscription || data?.plan || null;
  const subscriptionState = subscriptionObj
    ? classifySubscriptionState(subscriptionObj, getTodayISTInputValue())
    : 'NONE';

  const qrTokenValue = qrPass?.signedQrToken || qrPass?.token || qrPass?.staticQrToken || customer?.qrToken || '';
  const balanceObj = data?.balance || {};
  const totalSubscriptionAmount = Number(balanceObj.totalSubscriptionAmount || 0);
  const totalPaid = Number(balanceObj.totalPaid ?? balanceObj.paidThisMonth ?? 0);
  const remainingAmount = Number(balanceObj.remainingAmount ?? balanceObj.pendingBalance ?? 0);
  const pendingPaymentAmount = Number(balanceObj.pendingPaymentAmount || 0);
  const paymentProgressPercent = Number(balanceObj.paymentProgressPercent || 0);
  const verificationStatus = balanceObj.verificationStatus || 'NONE';
  const lastPaymentDate = balanceObj.lastPaymentDate ? formatDateDDMMYYYY(balanceObj.lastPaymentDate) : null;
  const displayedMenus = showTomorrowMenu ? tomorrowMenu : todayMenu;
  const eatenCount = Number(data?.monthCalendar?.eatenCount || 0);

  const handleOpenWhatsApp = () => {
    const cleanPhone = String(ownerPhone || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      toast.error(
        isMarathi
          ? 'मेस व्यवस्थापकाचा WhatsApp क्रमांक सध्या उपलब्ध नाही.'
          : 'Mess owner WhatsApp contact is currently unavailable.'
      );
      return;
    }
    const text = isMarathi
      ? `नमस्कार, मी ${customerName} (${customerCode}). मला बारामती मेसवाला सेवेबाबत मदत हवी आहे.`
      : `Hello, I am ${customerName} (${customerCode}). I need assistance regarding my Baramati Messwala plan.`;
    window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleScrollToSkip = () => {
    skipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <PullToRefresh onRefresh={() => fetchDashboard(true)} refreshing={refreshing}>
      <div className="max-w-xl mx-auto space-y-4">
        <ColdStartBanner onManualRetry={() => fetchDashboard(true)} />

        {/* 1. Reference Header: Greeting, Customer Code & Language Pill */}
        <header className="flex items-start justify-between gap-3 pt-1">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-[#25352D] tracking-tight truncate">
              {isMarathi ? `नमस्कार, ${firstName} 👋` : `नमस्कार, ${firstName} 👋`}
            </h1>
            <p className="text-xs font-mono font-bold text-[#556159] mt-0.5">{customerCode}</p>
          </div>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={isMarathi ? 'Switch to English' : 'मराठीमध्ये बदला'}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white border border-[#EAE3D2] text-xs font-extrabold text-[#25352D] shadow-2xs hover:border-[#1F5C3D] transition-colors cursor-pointer shrink-0"
          >
            <span className={isMarathi ? 'text-[#1F5C3D]' : 'text-[#7A817B]'}>मराठी</span>
            <span className="mx-1 text-[#EAE3D2]">|</span>
            <span className={!isMarathi ? 'text-[#1F5C3D]' : 'text-[#7A817B]'}>EN</span>
          </button>
        </header>

        {/* 2. Subscription Pill Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/customer/subscription"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#E6F1EA] border border-[#1F5C3D]/15 text-xs font-extrabold text-[#1F5C3D] hover:bg-[#d8ebdf] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              {planName}
              {planEndDate ? ` · ${isMarathi ? 'समाप्ती' : 'Exp'} ${planEndDate}` : ''}
            </span>
          </Link>

          {subscriptionState !== 'NONE' && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                subscriptionState === 'ACTIVE'
                  ? 'bg-emerald-50 text-[#1F5C3D]'
                  : subscriptionState === 'PENDING' || subscriptionState === 'UPCOMING'
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              {getStatusLabel(subscriptionState, isMarathi)}
            </span>
          )}
        </div>

        {/* 3. Prominent Dark Green QR Attendance Card */}
        <section
          aria-label={isMarathi ? 'QR हजेरी कार्ड' : 'QR Attendance Card'}
          className="rounded-3xl bg-[#1F5C3D] text-white p-5 sm:p-6 shadow-md space-y-4 text-center"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-100/90 mx-auto">
              {isMarathi ? 'काउंटरवर हा QR दाखवा' : 'Show this QR at the counter'}
            </span>
            <Link
              to="/customer/my-qr"
              aria-label={isMarathi ? 'पूर्ण स्क्रीन QR उघडा' : 'Open full screen QR'}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors shrink-0"
            >
              <Maximize2 className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl p-4 inline-flex flex-col items-center justify-center shadow-sm mx-auto">
            {qrTokenValue ? (
              <QRCodeSVG
                value={qrTokenValue}
                size={168}
                level="M"
                includeMargin={false}
                fgColor="#123F30"
                bgColor="#FFFFFF"
              />
            ) : (
              <div className="w-[168px] h-[168px] flex flex-col items-center justify-center text-center text-xs text-[#556159] p-3">
                <QrCode className="w-8 h-8 text-[#1F5C3D] mb-2" />
                <span>
                  {isMarathi
                    ? 'QR पास उपलब्ध नाही. पूर्ण पास पहा.'
                    : 'QR pass unavailable. Tap expand.'}
                </span>
              </div>
            )}
          </div>

          <p className="text-[11px] text-emerald-100/85 font-medium">
            {isMarathi
              ? 'जेवणाच्या वेळी स्टाफ किंवा काउंटर स्कॅनरसमोर धरून हजेरी नोंदवा.'
              : 'Hold this QR in front of the counter scanner to mark your meal attendance.'}
          </p>

          {/* Breakfast | Lunch | Dinner meal pills (current eligible meal highlighted in golden yellow) */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {[
              { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast' },
              { id: 'LUNCH', label: isMarathi ? 'दुपार' : 'Lunch' },
              { id: 'DINNER', label: isMarathi ? 'रात्र' : 'Dinner' },
            ].map((meal) => {
              const isCurrent = currentMealKey === meal.id;
              return (
                <span
                  key={meal.id}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-colors ${
                    isCurrent
                      ? 'bg-[#F2B632] text-[#123F30] shadow-xs'
                      : 'bg-white/12 text-emerald-100'
                  }`}
                >
                  {meal.label}
                  {isCurrent ? (isMarathi ? ' · आता' : ' · now') : ''}
                </span>
              );
            })}
          </div>
        </section>

        {/* 4. Today's Menu Card (with Tomorrow toggle) */}
        <section
          aria-label={isMarathi ? 'आजचा मेनू' : "Today's menu"}
          className="rounded-3xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-[#25352D]">
                {showTomorrowMenu
                  ? isMarathi
                    ? 'उद्याचा मेनू'
                    : "Tomorrow's menu"
                  : isMarathi
                  ? 'आजचा मेनू'
                  : "Today's menu"}
              </h2>
              <p className="text-[11px] font-semibold text-[#556159]">
                {formatDateLocale(
                  showTomorrowMenu ? addDaysIST(getTodayISTInputValue(), 1) : getTodayISTInputValue(),
                  isMarathi,
                  { weekday: 'short', day: 'numeric', month: 'short' }
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowTomorrowMenu((prev) => !prev)}
              className="min-h-[38px] px-3 py-1 rounded-xl text-xs font-extrabold text-[#1F5C3D] hover:bg-[#F6F4EE] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>
                {showTomorrowMenu
                  ? isMarathi
                    ? 'आज >'
                    : 'Today >'
                  : isMarathi
                  ? 'उद्या >'
                  : 'Tomorrow >'}
              </span>
            </button>
          </div>

          {displayedMenus.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {displayedMenus.slice(0, 3).map((m) => (
                <div key={m.id || m.mealType} className="rounded-2xl bg-[#F6F4EE] border border-[#EAE3D2] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-extrabold text-[#1F5C3D] uppercase text-[10px]">
                      {m.mealType === 'BREAKFAST'
                        ? isMarathi
                          ? 'नाश्ता'
                          : 'Breakfast'
                        : m.mealType === 'LUNCH'
                        ? isMarathi
                          ? 'दुपारचे जेवण'
                          : 'Lunch'
                        : isMarathi
                        ? 'रात्रीचे जेवण'
                        : 'Dinner'}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      {isMarathi ? 'प्रकाशित' : 'Published'}
                    </span>
                  </div>
                  <div className="font-bold text-[#25352D]">
                    {m.title || (Array.isArray(m.items) ? m.items.join(', ') : '')}
                  </div>
                  {Array.isArray(m.items) && m.items.length > 0 && (
                    <div className="text-[11px] text-[#556159]">{m.items.join(', ')}</div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-4 text-center space-y-1">
              <p className="text-xs font-bold text-[#556159]">आजचा मेनू लवकरच जाहीर होईल</p>
              <p className="text-xs font-medium text-[#7A817B]">Menu will be published soon.</p>
            </div>
          )}
        </section>

        {/* 5. My Payments / माझे पेमेंट Summary Card */}
        <section
          aria-label={isMarathi ? 'माझे पेमेंट' : 'My Payments'}
          className="rounded-3xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-2xs space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-[#25352D]">
                {isMarathi ? 'माझे पेमेंट' : 'My Payments'}
              </h2>
              <p className="text-[11px] font-medium text-[#556159]">
                {lastPaymentDate
                  ? isMarathi
                    ? `शेवटचे पेमेंट: ${lastPaymentDate}`
                    : `Last payment: ${lastPaymentDate}`
                  : isMarathi
                  ? 'अद्याप कोणतेही पेमेंट नोंद नाही'
                  : 'No payments recorded yet'}
              </p>
            </div>

            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                verificationStatus === 'PENDING'
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : verificationStatus === 'VERIFIED'
                  ? 'bg-emerald-50 text-[#1F5C3D] border border-emerald-200'
                  : verificationStatus === 'REJECTED'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-[#F6F4EE] text-[#556159] border border-[#EAE3D2]'
              }`}
            >
              {verificationStatus === 'PENDING'
                ? isMarathi
                  ? 'मंजुरी प्रलंबित'
                  : 'Awaiting Verification'
                : verificationStatus === 'VERIFIED'
                ? isMarathi
                  ? 'पडताळणी पूर्ण'
                  : 'Verified'
                : verificationStatus === 'REJECTED'
                ? isMarathi
                  ? 'नाकारलेले'
                  : 'Rejected'
                : isMarathi
                ? 'नोंद नाही'
                : 'No Payments'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-[#F6F4EE] p-3">
              <div className="text-[10px] font-bold text-[#556159]">
                {isMarathi ? 'एकूण योजना' : 'Total Plan'}
              </div>
              <div className="text-sm sm:text-base font-black text-[#25352D] mt-0.5">
                {formatCurrencyIN(totalSubscriptionAmount)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#E6F1EA] p-3">
              <div className="text-[10px] font-bold text-[#1F5C3D]">
                {isMarathi ? 'भरलेली रक्कम' : 'Total Paid'}
              </div>
              <div className="text-sm sm:text-base font-black text-[#1F5C3D] mt-0.5">
                {formatCurrencyIN(totalPaid)}
              </div>
            </div>
            <div className={`rounded-2xl p-3 ${remainingAmount > 0 ? 'bg-[#FDF6E7]' : 'bg-[#F6F4EE]'}`}>
              <div className="text-[10px] font-bold text-[#556159]">
                {isMarathi ? 'बाकी रक्कम' : 'Remaining'}
              </div>
              <div className={`text-sm sm:text-base font-black mt-0.5 ${remainingAmount > 0 ? 'text-[#B8322C]' : 'text-[#1F5C3D]'}`}>
                {formatCurrencyIN(remainingAmount)}
              </div>
            </div>
          </div>

          {/* Payment Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#556159]">
              <span>{isMarathi ? 'पेमेंट प्रगती' : 'Payment progress'}</span>
              <span className="text-[#1F5C3D]">{paymentProgressPercent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#F6F4EE] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1F5C3D] transition-all duration-300"
                style={{ width: `${paymentProgressPercent}%` }}
              />
            </div>
          </div>

          {pendingPaymentAmount > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-900">
              {isMarathi
                ? `${formatCurrencyIN(pendingPaymentAmount)} पेमेंट मेस मालकाच्या मंजुरीच्या प्रतीक्षेत आहे.`
                : `${formatCurrencyIN(pendingPaymentAmount)} payment is awaiting admin verification.`}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#556159] font-medium">
              {remainingAmount > 0
                ? isMarathi
                  ? 'UPI ने पेमेंट करून स्क्रीनशॉट शेअर करा'
                  : 'Pay via UPI and share screenshot'
                : isMarathi
                ? 'तुमची सर्व बिले व पावत्या पहा'
                : 'View your bills and payment receipts'}
            </p>

            <Link
              to="/customer/bills"
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#F2B632] hover:bg-[#e5a825] text-[#123F30] text-xs sm:text-sm font-black shrink-0 inline-flex items-center justify-center shadow-xs transition-colors"
            >
              {remainingAmount > 0
                ? isMarathi
                  ? 'बाकी रक्कम भरा'
                  : 'Pay Now'
                : isMarathi
                ? 'पेमेंट इतिहास'
                : 'View Bills'}
            </Link>
          </div>
        </section>

        {/* 6. Four Compact Quick Actions */}
        <section aria-label={isMarathi ? 'त्वरित कृती' : 'Quick actions'} className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={handleScrollToSkip}
            className="min-h-[76px] rounded-2xl bg-white border border-[#EAE3D2] hover:border-[#1F5C3D] p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <PauseCircle className="w-5 h-5 text-[#25352D]" />
            <span className="text-[11px] font-extrabold text-[#25352D] text-center leading-tight">
              {isMarathi ? 'जेवण थांबवा' : 'Pause meals'}
            </span>
          </button>

          <Link
            to="/customer/feedback?tab=rate"
            className="min-h-[76px] rounded-2xl bg-white border border-[#EAE3D2] hover:border-[#1F5C3D] p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-colors"
          >
            <Star className="w-5 h-5 text-[#F2B632] fill-[#F2B632]" />
            <span className="text-[11px] font-extrabold text-[#25352D] text-center leading-tight">
              {isMarathi ? 'जेवण रेट करा' : 'Rate meal'}
            </span>
          </Link>

          <Link
            to="/customer/feedback?tab=complaint"
            className="min-h-[76px] rounded-2xl bg-white border border-[#EAE3D2] hover:border-[#1F5C3D] p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-colors"
          >
            <AlertCircle className="w-5 h-5 text-[#C2352E]" />
            <span className="text-[11px] font-extrabold text-[#25352D] text-center leading-tight">
              {isMarathi ? 'तक्रार' : 'Complaint'}
            </span>
          </Link>

          <button
            type="button"
            onClick={handleOpenWhatsApp}
            className="min-h-[76px] rounded-2xl bg-white border border-[#EAE3D2] hover:border-[#1F5C3D] p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <MessageCircle className="w-5 h-5 text-[#25D366]" />
            <span className="text-[11px] font-extrabold text-[#25352D] text-center leading-tight">
              WhatsApp
            </span>
          </button>
        </section>

        {/* 7. My Attendance Summary Link */}
        <Link
          to="/customer/attendance"
          className="rounded-2xl bg-white border border-[#EAE3D2] hover:border-[#1F5C3D] p-4 shadow-2xs flex items-center justify-between gap-3 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E6F1EA] text-[#1F5C3D] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-[#25352D]">
                {isMarathi ? 'माझी हजेरी व कॅलेंडर' : 'My Attendance & Calendar'}
              </div>
              <div className="text-xs text-[#556159] font-medium">
                {isMarathi
                  ? `या महिन्यात ${eatenCount} जेवणे नोंदवली`
                  : `${eatenCount} meals attended this month`}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#556159] shrink-0" />
        </Link>

        {/* 8. One-Tap Meal Skip & Extension (Target for "Pause meals" Quick Action) */}
        <div ref={skipSectionRef}>
          <OneTapMealSkipCard onUpdated={() => fetchDashboard(false)} />
        </div>

        <LastUpdatedBar
          lastUpdated={lastUpdated}
          onRefresh={() => fetchDashboard(true)}
          refreshing={refreshing}
        />
      </div>
    </PullToRefresh>
  );
};
