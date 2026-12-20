import React, { useState, useEffect, useCallback } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { AttendanceSkeleton, EmptyState, ErrorState } from '../../components/common/StatePrimitives';
import { formatDateDDMMYYYY, formatDateLocale } from '../../utils/date';
import { getStatusLabel } from '../../components/admin/DashboardSections';

const getISTYearMonth = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return { year: map.year, month: map.month };
};

export const CustomerAttendancePage = () => {
  const { user } = useAuth();
  const { isMarathi } = useLanguage();
  const customer = user?.customer;
  const istNow = getISTYearMonth();

  const [selectedMonth, setSelectedMonth] = useState(istNow.month);
  const [selectedYear, setSelectedYear] = useState(istNow.year);
  const [dashboardData, setDashboardData] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDayDetail, setSelectedDayDetail] = useState(null);

  const fetchAttendanceData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, attRes] = await Promise.all([
        api.get(`/customer/dashboard?month=${selectedMonth}&year=${selectedYear}`),
        api.get('/attendance?limit=100'),
      ]);
      const payload = dashRes?.data?.data || dashRes?.data || null;
      setDashboardData(payload);

      const attList = attRes?.data?.records || attRes?.data?.attendance || [];
      setRecords(Array.isArray(attList) ? attList : []);
    } catch (err) {
      const msg = isMarathi ? 'हजेरी इतिहास लोड करण्यात अडचण आली' : 'Failed to load attendance history';
      setError(err?.message || msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear, isMarathi]);

  useEffect(() => {
    fetchAttendanceData();
  }, [fetchAttendanceData, customer?.id]);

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
      // Keep base day detail
    }
  };

  const monthLabel = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString(
    isMarathi ? 'mr-IN' : 'en-IN',
    { month: 'short', year: 'numeric' }
  );

  const calendarDays = dashboardData?.monthCalendar?.days || [];
  const includedMealsCount = Math.max(
    1,
    dashboardData?.plan?.includedMeals?.length ||
      dashboardData?.subscription?.plan?.includedMeals?.length ||
      2
  );

  // Calculate actual meals eaten, partial days, and skipped days from backend records
  const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const monthRecords = records.filter((r) => String(r.date || '').startsWith(monthPrefix));
  const mealsByDate = {};
  for (const r of monthRecords) {
    const dKey = String(r.date).slice(0, 10);
    if (!mealsByDate[dKey]) mealsByDate[dKey] = new Set();
    mealsByDate[dKey].add(r.mealType);
  }

  const mealsEaten = Number(
    dashboardData?.monthCalendar?.eatenCount ?? monthRecords.length
  );
  const partialDays = calendarDays.filter((d) => {
    const dKey = d.date ? String(d.date).slice(0, 10) : '';
    const servedCount = Array.isArray(d.mealsServed)
      ? d.mealsServed.length
      : mealsByDate[dKey]?.size || 0;
    return d.status === 'ATE' && servedCount > 0 && servedCount < includedMealsCount;
  }).length;
  const skippedDays = calendarDays.filter((d) => d.status === 'SKIPPED').length;

  // Monday-first leading offset for calendar grid
  const firstDayJs = new Date(selectedYear, selectedMonth - 1, 1).getDay(); // 0=Sun..6=Sat
  const mondayFirstOffset = (firstDayJs + 6) % 7;

  // Group recent attendance records by date
  const recentByDate = [];
  const seenDates = new Map();
  for (const r of records) {
    const dKey = String(r.date).slice(0, 10);
    if (!seenDates.has(dKey)) {
      const entry = { date: dKey, meals: [] };
      seenDates.set(dKey, entry);
      recentByDate.push(entry);
    }
    const entry = seenDates.get(dKey);
    if (!entry.meals.includes(r.mealType)) {
      entry.meals.push(r.mealType);
    }
    if (recentByDate.length >= 10) break;
  }

  const getMealLabel = (m) =>
    m === 'BREAKFAST'
      ? isMarathi
        ? 'नाश्ता'
        : 'Breakfast'
      : m === 'LUNCH'
      ? isMarathi
        ? 'दुपारचे जेवण'
        : 'Lunch'
      : isMarathi
      ? 'रात्रीचे जेवण'
      : 'Dinner';

  return (
    <div className="max-w-xl mx-auto space-y-4 font-sans">
      {/* 1. Header with < Dec 2026 > Month Selector */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-black text-[#25352D] tracking-tight">
          {isMarathi ? 'माझी हजेरी' : 'My Attendance'}
        </h1>

        <div className="inline-flex items-center gap-1 bg-white border border-[#EAE3D2] rounded-full px-1.5 py-1 shadow-2xs">
          <button
            type="button"
            onClick={() => handleMonthChange(-1)}
            aria-label={isMarathi ? 'मागील महिना' : 'Previous month'}
            className="w-8 h-8 rounded-full hover:bg-[#F6F4EE] text-[#25352D] flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-extrabold text-[#25352D] min-w-[76px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => handleMonthChange(1)}
            aria-label={isMarathi ? 'पुढील महिना' : 'Next month'}
            className="w-8 h-8 rounded-full hover:bg-[#F6F4EE] text-[#25352D] flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {loading ? (
        <AttendanceSkeleton />
      ) : error && !dashboardData ? (
        <ErrorState
          title={isMarathi ? 'हजेरी लोड होऊ शकली नाही' : 'Could not load attendance'}
          description={error}
          onRetry={fetchAttendanceData}
          retrying={loading}
        />
      ) : (
        <>
          {/* 2. Three Summary Cards (Meals eaten | Partial days | Skipped) */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white border border-[#EAE3D2] p-3.5 shadow-2xs">
              <div className="text-2xl font-black text-[#1F5C3D]">{mealsEaten}</div>
              <div className="text-[11px] font-bold text-[#556159] mt-0.5">
                {isMarathi ? 'जेवणे घेतली' : 'meals eaten'}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#EAE3D2] p-3.5 shadow-2xs">
              <div className="text-2xl font-black text-[#C97A00]">{partialDays}</div>
              <div className="text-[11px] font-bold text-[#556159] mt-0.5">
                {isMarathi ? 'अर्धवट दिवस' : 'partial days'}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#EAE3D2] p-3.5 shadow-2xs">
              <div className="text-2xl font-black text-[#25352D]">{skippedDays}</div>
              <div className="text-[11px] font-bold text-[#556159] mt-0.5">
                {isMarathi ? 'सुट्टी / रद्द' : 'skipped'}
              </div>
            </div>
          </div>

          {/* 3. Monthly Calendar Grid + Legend */}
          <section className="rounded-3xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-extrabold text-[#7A817B]">
              {(isMarathi ? ['सो', 'मं', 'बु', 'गु', 'शु', 'श', 'र'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map(
                (w, idx) => (
                  <div key={idx} className="py-1">
                    {w}
                  </div>
                )
              )}
            </div>

            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {Array.from({ length: mondayFirstOffset }).map((_, idx) => (
                <div key={`empty-${idx}`} aria-hidden="true" />
              ))}

              {calendarDays.map((dayObj) => {
                const dayNum = dayObj.dayNumber || dayObj.day;
                const dKey = dayObj.date ? String(dayObj.date).slice(0, 10) : '';
                const servedCount = Array.isArray(dayObj.mealsServed)
                  ? dayObj.mealsServed.length
                  : mealsByDate[dKey]?.size || 0;
                const status = dayObj.status;
                const isPartial = status === 'ATE' && servedCount > 0 && servedCount < includedMealsCount;

                let tileClass = 'bg-transparent text-[#556159] hover:bg-[#F6F4EE]';
                if (status === 'ATE' && isPartial) {
                  tileClass = 'bg-[#F2B632] text-[#123F30] font-extrabold';
                } else if (status === 'ATE') {
                  tileClass = 'bg-[#1F5C3D] text-white font-extrabold';
                } else if (status === 'SKIPPED') {
                  tileClass = 'bg-[#E5E2D9] text-[#556159] font-bold';
                }

                return (
                  <button
                    key={dayObj.date || dayNum}
                    type="button"
                    onClick={() => handleDayClick(dayObj)}
                    className={`min-h-[40px] rounded-xl text-xs flex items-center justify-center transition-colors cursor-pointer ${tileClass} ${
                      dayObj.isToday ? 'ring-2 ring-[#1F5C3D] ring-offset-1 font-black' : ''
                    }`}
                  >
                    {dayNum}
                  </button>
                );
              })}
            </div>

            {/* Calendar Legend */}
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#F3EFE6] text-[11px] font-bold text-[#556159]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1F5C3D]" />
                {isMarathi ? 'सर्व जेवणे' : 'All meals'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F2B632]" />
                {isMarathi ? 'अर्धवट' : 'Partial'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D6D3C9]" />
                {isMarathi ? 'रद्द / सुट्टी' : 'Skipped'}
              </span>
            </div>
          </section>

          {/* 4. Recent Attendance List */}
          <section className="space-y-2.5">
            <h2 className="text-base font-black text-[#25352D] px-1">
              {isMarathi ? 'अलीकडील हजेरी' : 'Recent'}
            </h2>

            {recentByDate.length > 0 ? (
              <div className="space-y-2.5">
                {recentByDate.map((entry) => {
                  const isFull = entry.meals.length >= includedMealsCount;
                  const formattedDate = formatDateLocale(entry.date, isMarathi, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  });
                  return (
                    <div
                      key={entry.date}
                      className="rounded-2xl bg-white border border-[#EAE3D2] p-4 shadow-2xs flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-[#25352D]">{formattedDate}</div>
                        <div className="text-xs text-[#556159] mt-0.5">
                          {entry.meals.map(getMealLabel).join(' · ')}
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold shrink-0 ${
                          isFull
                            ? 'bg-[#E6F1EA] text-[#1F5C3D]'
                            : 'bg-[#FDF6E7] text-[#9A5B00]'
                        }`}
                      >
                        {isFull ? (
                          <>
                            <span>{isMarathi ? 'पूर्ण' : entry.meals.length > 1 ? 'Both' : 'Present'}</span>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>{isMarathi ? 'अर्धवट' : 'Partial'}</span>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={CalendarCheck}
                title={isMarathi ? 'अद्याप कोणतीही हजेरी नोंद नाही.' : 'No attendance recorded yet.'}
                description={
                  isMarathi
                    ? 'काउंटरवर QR स्कॅन केल्यानंतर येथे तुमची हजेरी दिसेल.'
                    : 'Your scanned meals will appear here once recorded at the counter.'
                }
              />
            )}
          </section>
        </>
      )}

      {/* Day Detail Modal */}
      {selectedDayDetail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#25352D]">
                {selectedDayDetail.formattedDate || selectedDayDetail.date}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDayDetail(null)}
                aria-label={isMarathi ? 'बंद करा' : 'Close'}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F6F4EE] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-bold text-[#1F5C3D]">
              {selectedDayDetail.status === 'ATE'
                ? isMarathi
                  ? 'उपस्थित (Present)'
                  : 'Present'
                : selectedDayDetail.status === 'SKIPPED'
                ? isMarathi
                  ? 'जेवण रद्द (Skipped)'
                  : 'Meal Skipped'
                : selectedDayDetail.status === 'EMPTY'
                ? isMarathi
                  ? 'हजेरी नोंद नाही'
                  : 'No attendance recorded'
                : getStatusLabel(selectedDayDetail.status, isMarathi)}
            </p>
            {selectedDayDetail.mealsServedList?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedDayDetail.mealsServedList.map((m, i) => (
                  <span key={i} className="px-2.5 py-1 rounded-lg bg-[#F6F4EE] text-xs font-bold text-[#25352D]">
                    {getMealLabel(m)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
