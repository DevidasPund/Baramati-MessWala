import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Phone,
  MapPin,
  Edit3,
  X,
  BadgeCheck,
  UtensilsCrossed,
  QrCode,
  Receipt,
  Sparkles,
  Calendar,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateDDMMYYYY, formatDateLocale, getTodayISTInputValue } from '../../utils/date';
import { classifySubscriptionState } from '../../utils/subscriptionValidity';
import { getLocalizedPlanName, getStatusLabel } from '../../components/admin/DashboardSections';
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
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return {
    year: map.year,
    month: map.month,
    day: map.day,
  };
};

export const CustomerDashboardPage = () => {
  const { user } = useAuth();
  const { t, isMarathi } = useLanguage();
  const istNow = getISTNowInfo();

  const [selectedMonth, setSelectedMonth] = useState(istNow.month);
  const [selectedYear, setSelectedYear] = useState(istNow.year);

  const [data, setData] = useState(null);
  const [todayMenu, setTodayMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [selectedDayDetail, setSelectedDayDetail] = useState(null);
  const requestInFlightRef = useRef(false);
  const hasDataRef = useRef(false);

  const fetchDashboard = useCallback(
    async (month = selectedMonth, year = selectedYear, isManualRefresh = false) => {
      if (requestInFlightRef.current) return;
      requestInFlightRef.current = true;

      if (isManualRefresh) {
        setRefreshing(true);
      } else if (!hasDataRef.current) {
        setLoading(true);
      }
      setError(null);

      try {
        const [dashRes, menuRes] = await Promise.all([
          api.get(`/customer/dashboard?month=${month}&year=${year}`),
          api.get('/menu/today').catch(() => null),
        ]);
        const payload = dashRes?.data?.data || dashRes?.data || null;
        setData(payload);
        const menuList = menuRes?.data?.menus || menuRes?.data?.menu || [];
        setTodayMenu(Array.isArray(menuList) ? menuList : []);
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
    [selectedMonth, selectedYear, t]
  );

  useEffect(() => {
    fetchDashboard(selectedMonth, selectedYear, false);
  }, [selectedMonth, selectedYear, fetchDashboard]);

  useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback(() => {
      fetchDashboard(selectedMonth, selectedYear, false);
    }, [fetchDashboard, selectedMonth, selectedYear]),
    onReconnect: useCallback(() => {
      fetchDashboard(selectedMonth, selectedYear, false);
    }, [fetchDashboard, selectedMonth, selectedYear]),
  });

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
      formattedDate: formatDateDDMMYYYY(dateStr),
      status: dayObj.status,
      mealsServedList: Array.isArray(dayObj.mealsServed) ? dayObj.mealsServed : [],
    });

    try {
      const res = await api.get(`/customer/day/${dateStr}`);
      const detail = res?.data?.data || res?.data;
      if (detail) {
        setSelectedDayDetail((prev) => ({
          ...prev,
          formattedDate: formatDateDDMMYYYY(dateStr),
          status: detail.status || prev.status,
          mealsServedList: detail.mealsServed || prev.mealsServedList,
        }));
      }
    } catch {
      // Keep base day detail if request fails
    }
  };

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

  const customer = data?.customer || user?.customer || {};
  const customerName = customer?.name || (isMarathi ? 'ग्राहक' : 'Customer');
  const customerCode = customer?.customerCode || 'BMW-MEMBER';
  const customerPhone = customer?.phone || '';
  const customerAddress = customer?.address || '';
  const planName = data?.plan?.name ? getLocalizedPlanName(data.plan.name, isMarathi) : t('customer.hero.noPlan');
  const daysLeft = data?.plan?.daysLeft ?? null;
  const planStartDate = data?.plan?.startDate ? formatDateDDMMYYYY(data.plan.startDate) : null;
  const planEndDate = data?.plan?.endDate ? formatDateDDMMYYYY(data.plan.endDate) : null;
  const subscriptionObj = data?.subscription || data?.plan || null;
  const subscriptionState = subscriptionObj
    ? classifySubscriptionState(subscriptionObj, getTodayISTInputValue())
    : 'NONE';
  const upcomingSub = data?.upcomingSubscription || null;
  const todayISTLabel = formatDateLocale(getTodayISTInputValue(), isMarathi, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const calendarDays = data?.monthCalendar?.days || [];
  const presentCount = calendarDays.filter((d) => d.status === 'ATE').length;
  const absentCount = calendarDays.filter((d) => d.status === 'SKIPPED' || d.status === 'ABSENT').length;
  const holidayCount = calendarDays.filter((d) => d.status === 'HOLIDAY' || d.status === 'NO_MEAL').length;

  return (
    <PullToRefresh onRefresh={() => fetchDashboard(selectedMonth, selectedYear, true)} refreshing={refreshing}>
      <div className="space-y-4 sm:space-y-5">
        <ColdStartBanner onManualRetry={() => fetchDashboard(selectedMonth, selectedYear, true)} />

        <LastUpdatedBar
          lastUpdated={lastUpdated}
          onRefresh={() => fetchDashboard(selectedMonth, selectedYear, true)}
          refreshing={refreshing}
        />

        {/* CUSTOMER OVERVIEW & SUBSCRIPTION SUMMARY + QUICK ACTIONS */}
        <section className="rounded-2xl bg-[#205D48] text-white p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#FFC94A] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{todayISTLabel}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight truncate mt-0.5">
                {customerName}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="px-2 py-0.5 rounded-lg bg-[#123F30] text-[#FAF6ED] text-[11px] font-mono font-bold">
                  {customerCode}
                </span>
                {subscriptionState !== 'NONE' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFC94A] text-[#123F30] text-[10px] font-extrabold uppercase">
                    {getStatusLabel(subscriptionState, isMarathi)}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-[#123F30]/80 rounded-xl px-3.5 py-2.5 text-xs space-y-0.5 shrink-0">
              <div className="font-extrabold text-[#FAF6ED]">{planName}</div>
              {planStartDate && planEndDate && (
                <div className="text-[11px] text-[#FAF6ED]/80">
                  {planStartDate} – {planEndDate}
                  {daysLeft !== null && subscriptionState === 'ACTIVE'
                    ? isMarathi
                      ? ` • ${daysLeft} दिवस शिल्लक`
                      : ` • ${daysLeft}d left`
                    : ''}
                </div>
              )}
              {upcomingSub && (
                <div className="text-[11px] text-[#FFC94A] font-bold">
                  {isMarathi ? 'पुढील योजना:' : 'Upcoming:'}{' '}
                  {formatDateDDMMYYYY(upcomingSub.startDate)} – {formatDateDDMMYYYY(upcomingSub.endDate)}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Link
              to="/customer/my-qr"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6ED] hover:bg-white text-[#123F30] font-extrabold flex items-center justify-center gap-1.5 transition-colors"
            >
              <QrCode className="w-4 h-4 text-[#205D48]" />
              <span>{t('customer.nav.myQr')}</span>
            </Link>
            <Link
              to="/customer/bills"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#123F30] hover:bg-[#0D2E23] text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Receipt className="w-4 h-4 text-[#FFC94A]" />
              <span>{t('customer.nav.payments')}</span>
            </Link>
            <Link
              to="/customer/menu"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#123F30] hover:bg-[#0D2E23] text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <UtensilsCrossed className="w-4 h-4 text-[#FFC94A]" />
              <span>{isMarathi ? 'आजचा मेनू' : "Today's Menu"}</span>
            </Link>
            <Link
              to="/customer/subscription"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#123F30] hover:bg-[#0D2E23] text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#FFC94A]" />
              <span>{isMarathi ? 'सबस्क्रिप्शन' : 'Subscription'}</span>
            </Link>
          </div>
        </section>

        {/* TODAY'S MENU PREVIEW */}
        <section
          aria-label={isMarathi ? 'आजचा मेनू' : "Today's Menu"}
          className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-[#205D48]" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#24352D]">
                {isMarathi ? 'आजचा मेनू' : "Today's Food Menu"}
              </h2>
            </div>
            <Link to="/customer/menu" className="text-xs font-extrabold text-[#205D48] hover:underline">
              {t('common.viewAll')}
            </Link>
          </div>
          {todayMenu.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {todayMenu.slice(0, 3).map((m) => (
                <div key={m.id || m.mealType} className="rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] p-3 space-y-1">
                  <div className="font-extrabold text-[#205D48] uppercase text-[10px]">
                    {m.mealType === 'BREAKFAST'
                      ? isMarathi ? 'नाश्ता' : 'Breakfast'
                      : m.mealType === 'LUNCH'
                      ? isMarathi ? 'दुपारचे जेवण' : 'Lunch'
                      : isMarathi ? 'रात्रीचे जेवण' : 'Dinner'}
                  </div>
                  <div className="font-bold text-[#24352D]">{m.title || (Array.isArray(m.items) ? m.items.join(', ') : '')}</div>
                  {Array.isArray(m.items) && m.items.length > 0 && (
                    <div className="text-[11px] text-[#556159]">{m.items.join(', ')}</div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#556159] font-medium">
              {isMarathi ? 'आजचा मेनू अद्याप प्रकाशित केलेला नाही.' : 'Today’s menu has not been published yet.'}
            </p>
          )}
        </section>

        {/* SECTION A: MONTHLY ATTENDANCE */}
        <section
          aria-label={t('customer.home.monthlyAttendance')}
          className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#FAF6ED] text-[#205D48] flex items-center justify-center shrink-0">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-[#24352D] truncate">
                  {t('customer.home.monthlyAttendance')}
                </h1>
                <p className="text-xs font-semibold text-[#556159]">
                  {data?.monthCalendar?.monthName || `${selectedMonth}/${selectedYear}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleMonthChange(-1)}
                aria-label="Previous month"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] hover:bg-[#FAF6ED] text-[#24352D] flex items-center justify-center cursor-pointer border border-[#EAE3D2]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleMonthChange(1)}
                aria-label="Next month"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] hover:bg-[#FAF6ED] text-[#24352D] flex items-center justify-center cursor-pointer border border-[#EAE3D2]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Monthly Summary Pills */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#21865B]/10 border border-[#21865B]/25 p-2.5 text-center">
              <div className="text-lg font-extrabold text-[#1A6B48]">{presentCount}</div>
              <div className="text-xs font-bold text-[#1A6B48]">{t('customer.calendar.present')}</div>
            </div>
            <div className="rounded-xl bg-[#C2352E]/10 border border-[#C2352E]/25 p-2.5 text-center">
              <div className="text-lg font-extrabold text-[#B8322C]">{absentCount}</div>
              <div className="text-xs font-bold text-[#B8322C]">{t('customer.calendar.absent')}</div>
            </div>
            <div className="rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] p-2.5 text-center">
              <div className="text-lg font-extrabold text-[#556159]">{holidayCount}</div>
              <div className="text-xs font-bold text-[#556159]">{t('customer.calendar.holiday')}</div>
            </div>
          </div>

          {/* Dynamic Meal-Skip Cutoff Info Banner */}
          {(data?.cutoff?.lunchCutoff || data?.cutoff?.dinnerCutoff) && (
            <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs text-[#78350F] flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {isMarathi
                  ? `⏰ जेवण रद्द (Skip) अंतिम वेळ: दुपार ${data.cutoff.lunchCutoff || '10:00'} • रात्री ${data.cutoff.dinnerCutoff || '17:00'} पर्यंत`
                  : `⏰ Meal skip cutoff: Lunch by ${data.cutoff.lunchCutoff || '10:00'} • Dinner by ${data.cutoff.dinnerCutoff || '17:00'}`}
              </span>
              <Link to="/customer/attendance" className="font-extrabold text-[#92400E] hover:underline">
                {isMarathi ? 'तपशील पहा' : 'View Attendance'}
              </Link>
            </div>
          )}

          {/* Compact Mobile-Friendly Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarDays.map((dayObj) => {
              const dayNum = dayObj.dayNumber || dayObj.day;
              const status = dayObj.status;
              let tileClasses = 'bg-[#F4F6F1] text-[#556159] border-stone-200';
              if (status === 'ATE') {
                tileClasses = 'bg-[#21865B]/15 text-[#1A6B48] border-[#21865B]/40 font-extrabold';
              } else if (status === 'SKIPPED' || status === 'ABSENT') {
                tileClasses = 'bg-[#C2352E]/15 text-[#B8322C] border-[#C2352E]/40 font-extrabold';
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
        </section>

        {/* ONE-TAP MEAL SKIP & AUTOMATIC SUBSCRIPTION EXTENSION */}
        <OneTapMealSkipCard
          onUpdated={() => fetchDashboard(selectedMonth, selectedYear, false)}
        />

        {/* SECTION B: CUSTOMER PROFILE */}
        <section
          aria-label={t('customer.home.profileTitle')}
          className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center font-extrabold text-lg shrink-0">
                {customerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-[#24352D] truncate">
                  {customerName}
                </h2>
                <span className="inline-block mt-0.5 px-2.5 py-0.5 rounded-lg bg-[#FAF6ED] border border-[#EAE3D2] text-[#205D48] text-xs font-mono font-bold">
                  {customerCode}
                </span>
              </div>
            </div>

            <Link
              to="/customer/profile"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FAF6ED] hover:bg-[#205D48] hover:text-white text-[#205D48] border border-[#EAE3D2] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('customer.home.editProfile')}</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {customerPhone && (
              <div className="rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] p-3 flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#205D48] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#556159]">{t('customer.home.mobile')}</div>
                  <div className="font-bold text-[#24352D] font-mono">+91 {customerPhone}</div>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] p-3 flex items-center gap-2.5">
              <BadgeCheck className="w-4 h-4 text-[#205D48] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#556159]">{t('customer.home.plan')}</div>
                <div className="font-bold text-[#24352D] truncate">
                  {planName}
                  {planEndDate ? ` • ${planEndDate}` : ''}
                  {daysLeft !== null ? ` (${daysLeft}d)` : ''}
                </div>
              </div>
            </div>

            {customerAddress && (
              <div className="sm:col-span-2 rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] p-3 flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#556159]">{t('customer.home.address')}</div>
                  <div className="font-semibold text-[#24352D] break-words">{customerAddress}</div>
                </div>
              </div>
            )}
          </div>
        </section>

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
                  aria-label={t('common.close')}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs font-bold text-[#205D48]">
                {selectedDayDetail.status === 'ATE'
                  ? t('customer.calendar.present')
                  : selectedDayDetail.status === 'SKIPPED'
                  ? isMarathi
                    ? 'जेवण रद्द (Skipped)'
                    : 'Meal Skipped'
                  : selectedDayDetail.status === 'HOLIDAY' || selectedDayDetail.status === 'NO_MEAL'
                  ? t('customer.calendar.holiday')
                  : selectedDayDetail.status === 'EMPTY'
                  ? isMarathi
                    ? 'हजेरी नोंद नाही'
                    : 'No attendance recorded'
                  : getStatusLabel(selectedDayDetail.status, isMarathi)}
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
      </div>
    </PullToRefresh>
  );
};
