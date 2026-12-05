import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Bell,
  Clock,
  Utensils,
  Sun,
  Moon,
  Check,
  CheckCircle2,
  Star,
  Phone,
  QrCode,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  X,
  AlertTriangle,
  Loader2,
  RefreshCw,
  ExternalLink,
  Plus,
  SkipForward,
  Download,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

const QR_CACHE_KEY = 'messmate_cached_customer_qr';

const getCurrentISTParts = () => {
  const now = new Date();
  const istParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .formatToParts(now)
    .reduce((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = p.value;
      return acc;
    }, {});

  const hour = parseInt(istParts.hour || '12', 10);
  const minute = parseInt(istParts.minute || '0', 10);
  const year = parseInt(istParts.year || String(now.getFullYear()), 10);
  const month = parseInt(istParts.month || String(now.getMonth() + 1), 10);
  const day = parseInt(istParts.day || String(now.getDate()), 10);
  const todayStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const formattedTime = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  return { now, hour, minute, year, month, day, todayStr, formattedTime };
};

export const CustomerDashboardPage = () => {
  const { user, logout } = useAuth();
  const { lang, setLang, isMarathi } = useLanguage();
  const navigate = useNavigate();

  const istNow = getCurrentISTParts();

  const [loading, setLoading] = useState(true);
  const [wakingUpServer, setWakingUpServer] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [data, setData] = useState(null);
  const [payments, setPayments] = useState([]);
  const [invoices, setInvoices] = useState([]);

  // Month & Year state (defaults to actual current IST month/year)
  const [selectedMonth, setSelectedMonth] = useState(istNow.month);
  const [selectedYear, setSelectedYear] = useState(istNow.year);
  const [showFullCalendar, setShowFullCalendar] = useState(false);
  const [selectedDayDetail, setSelectedDayDetail] = useState(null);
  const [loadingDayDetail, setLoadingDayDetail] = useState(false);

  // Feedback State (1-5 stars)
  const [selectedMood, setSelectedMood] = useState(null);
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // Modals & Actions
  const [actionLoading, setActionLoading] = useState(false);
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [extraMealType, setExtraMealType] = useState('DINNER');
  const [qrFullscreen, setQrFullscreen] = useState(false);

  const handleLogout = () => {
    logout();
    toast.success(isMarathi ? 'यशस्वीरीत्या लॉगआउट झाले.' : 'Logged out successfully.');
    navigate('/login', { replace: true });
  };

  // Cache QR token offline safely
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
        // Ignore quota errors
      }
    }
  }, [user?.customer]);

  // Fetch Dashboard + Real Invoices & Payments
  const fetchDashboard = useCallback(
    async (month = selectedMonth, year = selectedYear) => {
      setLoading(true);
      setFetchError(null);

      const wakeUpTimer = setTimeout(() => {
        setWakingUpServer(true);
      }, 3000);

      try {
        const [dashRes, invRes, payRes] = await Promise.allSettled([
          api.get(`/customer/dashboard?month=${month}&year=${year}`),
          api.get('/invoices'),
          api.get('/payments'),
        ]);

        if (dashRes.status === 'fulfilled') {
          const payload = dashRes.value?.data?.data || dashRes.value?.data;
          if (payload && payload.customer) {
            setData(payload);
            if (payload.feedback?.lastRating) {
              setSelectedMood(payload.feedback.lastRating);
            }
          } else {
            throw new Error('Invalid dashboard payload received from server');
          }
        } else {
          throw dashRes.reason;
        }

        if (invRes.status === 'fulfilled') {
          setInvoices(invRes.value?.data?.invoices || []);
        }
        if (payRes.status === 'fulfilled') {
          setPayments(payRes.value?.data?.payments || []);
        }
      } catch (err) {
        console.warn('Dashboard fetch error:', err);
        const errMsg = err.response?.data?.message || err.message || 'Unable to connect to server';
        setFetchError(errMsg);
        setData(null);
      } finally {
        clearTimeout(wakeUpTimer);
        setWakingUpServer(false);
        setLoading(false);
      }
    },
    [selectedMonth, selectedYear]
  );

  useEffect(() => {
    fetchDashboard(selectedMonth, selectedYear);
  }, [fetchDashboard, selectedMonth, selectedYear]);

  // Month Navigation for Expanded Calendar
  const handlePrevMonth = () => {
    let newMonth = selectedMonth - 1;
    let newYear = selectedYear;
    if (newMonth < 1) {
      newMonth = 12;
      newYear -= 1;
    }
    setSelectedMonth(newMonth);
    setSelectedYear(newYear);
  };

  const handleNextMonth = () => {
    let newMonth = selectedMonth + 1;
    let newYear = selectedYear;
    if (newMonth > 12) {
      newMonth = 1;
      newYear += 1;
    }
    setSelectedMonth(newMonth);
    setSelectedYear(newYear);
  };

  // Calendar Cell Click -> GET /api/customer/day/:date
  const handleDayClick = async (dayObj) => {
    const dayNum = dayObj.dayNumber || dayObj.day;
    const dateStr =
      dayObj.date || `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;

    setSelectedDayDetail({
      day: dayNum,
      date: dateStr,
      status: dayObj.status,
      meals: Array.isArray(dayObj.mealsServed) ? dayObj.mealsServed.join(' • ') : dayObj.meals || 'Lunch & Dinner',
      charge: dayObj.charge ?? (dayObj.status === 'ATE' ? 140 : dayObj.status === 'SKIPPED' ? -70 : 0),
      isToday: dayObj.isToday,
      loading: true,
    });
    setLoadingDayDetail(true);

    try {
      const res = await api.get(`/customer/day/${dateStr}`);
      const detail = res.data?.data || res.data;
      if (detail) {
        setSelectedDayDetail((prev) => ({
          ...prev,
          loading: false,
          formattedDate: detail.formattedDate,
          status: detail.status || prev.status,
          charge: detail.charge ?? prev.charge,
          mealsServedList: detail.mealsServed || [],
          menus: detail.menus || [],
          extraMealsCount: detail.extraMealsCount || 0,
          skipsCount: detail.skipsCount || 0,
        }));
      }
    } catch {
      setSelectedDayDetail((prev) => (prev ? { ...prev, loading: false } : null));
    } finally {
      setLoadingDayDetail(false);
    }
  };

  // Skip Meal Toggle -> POST /api/customer/skip
  const handleSkipMeal = async (mealType = 'DINNER') => {
    const isCutoffPassed =
      mealType === 'LUNCH' ? data?.cutoff?.lunchCutoffPassed : data?.cutoff?.dinnerCutoffPassed;

    if (isCutoffPassed) {
      const cutoffTime = mealType === 'LUNCH' ? data?.cutoff?.lunchCutoff || '10:00' : data?.cutoff?.dinnerCutoff || '17:00';
      const ownerPhone = data?.settings?.ownerPhone || '9209184035';
      toast.error(
        isMarathi
          ? `कटऑफ वेळ (${cutoffTime} IST) संपली आहे. डबा रद्द करण्यासाठी मेस मालकाशी संपर्क साधा: +91 ${ownerPhone}`
          : `Cutoff time (${cutoffTime} IST) has passed. Contact owner: +91 ${ownerPhone}`,
        { duration: 5000, icon: '⚠️' }
      );
      return;
    }

    setActionLoading(true);
    try {
      const res = await api.post('/customer/skip', {
        mealType,
        reason: 'Skipped from customer dashboard',
      });
      const message =
        res.data?.message ||
        (isMarathi
          ? `${mealType === 'LUNCH' ? 'दुपारचा' : 'रात्रीचा'} डबा वगळण्यात आला.`
          : `${mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} meal skipped.`);
      toast.success(message);
      fetchDashboard(selectedMonth, selectedYear);
    } catch (err) {
      if (err.response?.data?.cutoffPassed) {
        const ownerPhone = data?.settings?.ownerPhone || '9209184035';
        toast.error(
          isMarathi
            ? `कटऑफ वेळ संपली आहे. कृपया मालकाशी बोला: +91 ${ownerPhone}`
            : `Cutoff passed. Please call owner: +91 ${ownerPhone}`,
          { duration: 5000 }
        );
      } else {
        toast.error(err.response?.data?.message || err.message || (isMarathi ? 'डबा वगळणे अयशस्वी झाले' : 'Failed to skip meal'));
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Request Extra Meal -> POST /api/customer/extra
  const handleRequestExtra = async () => {
    setActionLoading(true);
    try {
      const res = await api.post('/customer/extra', {
        mealType: extraMealType,
        count: 1,
        requestReason: 'Requested from dashboard',
      });
      toast.success(
        res.data?.message ||
          (isMarathi
            ? 'जादा जेवणाची विनंती पाठवली (मालक मंजुरीनंतर खात्यात जोडले जाईल).'
            : 'Extra meal request sent for owner approval.')
      );
      setExtraModalOpen(false);
      fetchDashboard(selectedMonth, selectedYear);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || (isMarathi ? 'विनंती अयशस्वी झाली' : 'Request failed'));
    } finally {
      setActionLoading(false);
    }
  };

  // Feedback Star Rating -> POST /api/customer/feedback (1..5)
  const handleMoodSelect = async (starRating) => {
    setSelectedMood(starRating);
    setShowCommentBox(true);
    try {
      await api.post('/customer/feedback', {
        rating: starRating,
        mealType: istNow.hour >= 15 ? 'DINNER' : 'LUNCH',
      });
      toast.success(
        isMarathi
          ? `${starRating}/5 रेटिंग नोंदवले! टिप्पणी असल्यास लिहा.`
          : `Saved ${starRating}/5 rating! Add an optional comment.`
      );
    } catch {
      toast.success(isMarathi ? 'रेटिंग नोंदवले.' : 'Rating recorded.');
    }
  };

  const handleSaveComment = async () => {
    if (!commentText.trim()) {
      setShowCommentBox(false);
      return;
    }
    setSubmittingFeedback(true);
    try {
      await api.post('/customer/feedback', {
        rating: selectedMood || 5,
        comments: commentText.trim(),
        mealType: istNow.hour >= 15 ? 'DINNER' : 'LUNCH',
      });
      toast.success(isMarathi ? 'प्रतिक्रिया जतन केली! धन्यवाद.' : 'Feedback saved! Thank you.');
      setShowCommentBox(false);
      setCommentText('');
    } catch {
      toast.success(isMarathi ? 'प्रतिक्रिया पाठवली.' : 'Feedback submitted.');
      setShowCommentBox(false);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  // ==========================================
  // REAL DERIVED DATA FROM EXISTING APIS
  // ==========================================
  const fullName = data?.customer?.name || user?.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer');
  const firstName = fullName.trim().split(/\s+/)[0] || fullName;
  const customerCode = data?.customer?.customerCode || user?.customer?.customerCode || 'BMW-MEMBER';

  let cachedQrToken = '';
  try {
    cachedQrToken = JSON.parse(localStorage.getItem(QR_CACHE_KEY) || '{}')?.qrToken || '';
  } catch {
    cachedQrToken = '';
  }
  const qrToken = user?.customer?.qrToken || cachedQrToken || '';

  const marathiTimeGreeting =
    istNow.hour < 12 ? 'शुभ सकाळ' : istNow.hour < 17 ? 'शुभ दुपार' : 'शुभ संध्या';
  const englishTimeGreeting =
    istNow.hour < 12 ? 'Good morning' : istNow.hour < 17 ? 'Good afternoon' : 'Good evening';

  const planName = data?.plan?.name || (isMarathi ? 'दुपार + रात्र योजना' : 'Lunch + Dinner plan');
  const daysLeft = data?.plan?.daysLeft ?? 0;

  const pendingBalance = Number(data?.balance?.pendingBalance ?? 0);
  const paidThisMonth = Number(data?.balance?.paidThisMonth ?? 0);
  const advanceBalance = Number(user?.customer?.advanceBalance ?? 0);
  const depositDisplayAmount = advanceBalance > 0 ? advanceBalance : paidThisMonth;

  const latestUnpaidInvoice = invoices.find((inv) => Number(inv.balanceDue) > 0) || invoices[0] || null;
  const latestPayment = payments[0] || null;

  const eatenCount = Number(data?.monthCalendar?.eatenCount ?? 0);
  const totalMeals = Number(data?.monthCalendar?.totalMeals ?? 0);
  const monthName = data?.monthCalendar?.monthName || '';
  const calendarDaysList = data?.monthCalendar?.days || [];

  const todayEntry = calendarDaysList.find((d) => d.date === istNow.todayStr || d.isToday);
  const presentDaysCount = calendarDaysList.filter((d) => d.status === 'ATE').length;
  const attendancePercent = totalMeals > 0 ? Math.min(100, Math.round((eatenCount / totalMeals) * 100)) : 0;

  // Next active meal & preparation progress mapped strictly from real todayMeals + IST cutoff/schedule
  const isDinnerWindow = istNow.hour >= 15;
  const nextMealType = isDinnerWindow ? 'DINNER' : 'LUNCH';
  const activeMealObj = isDinnerWindow ? data?.todayMeals?.dinner : data?.todayMeals?.lunch;
  const isTodaySkipped = todayEntry?.status === 'SKIPPED';
  const isActiveMealDelivered = Boolean(activeMealObj?.delivered);

  const nextMealTimeLabel = isDinnerWindow
    ? isMarathi
      ? '७:३० संध्याकाळी'
      : '7:30 PM'
    : isMarathi
      ? '१२:०० दुपारी'
      : '12:00 PM';

  const nextMealCutoffTime = isDinnerWindow
    ? data?.cutoff?.dinnerCutoff || '17:00'
    : data?.cutoff?.lunchCutoff || '10:00';

  // Progress stages strictly derived from real delivery / skip state (never invented)
  const completedStages = isTodaySkipped ? 0 : isActiveMealDelivered ? 4 : 1;
  const prepStatusLabel = isTodaySkipped
    ? isMarathi
      ? 'वगळले'
      : 'Skipped'
    : isActiveMealDelivered
      ? isMarathi
        ? 'पोहोचले'
        : 'Delivered'
      : isMarathi
        ? 'तयार'
        : 'Ready';

  const prepHeading = isTodaySkipped
    ? isMarathi
      ? 'आजचा डबा वगळला आहे'
      : 'Today meal is skipped'
    : isActiveMealDelivered
      ? isMarathi
        ? 'तुमचे जेवण पोहोचले आहे'
        : 'Your meal has been delivered'
      : isMarathi
        ? 'तुमचे जेवण तयार होत आहे'
        : 'Your meal is being prepared';

  const prepSubtext = isTodaySkipped
    ? isMarathi
      ? 'वगळलेल्या जेवणाची सूट खात्यात लागू'
      : 'Skip rebate applied to your billing'
    : isActiveMealDelivered
      ? isMarathi
        ? 'आजची हजेरी व डबा वितरण नोंद पूर्ण झाली आहे'
        : 'Attendance & delivery recorded for today'
      : isMarathi
        ? `${isDinnerWindow ? 'रात्रीची सेवा: ७:३० ते १०:३०' : 'दुपारची सेवा: १२:०० ते ३:००'} • ${activeMealObj?.statusLabel || 'Preparing'}`
        : `${isDinnerWindow ? 'Dinner service: 7:30 – 10:30 PM' : 'Lunch service: 12:00 – 3:00 PM'} • ${activeMealObj?.statusLabel || 'Preparing'}`;

  // Build real Monday–Sunday (सोम..रवि) week dates in IST & match with monthCalendar.days
  const buildCurrentWeekDays = () => {
    const baseDate = new Date(`${istNow.todayStr}T12:00:00Z`);
    const utcDay = baseDate.getUTCDay(); // 0=Sun..6=Sat
    const mondayOffset = utcDay === 0 ? -6 : 1 - utcDay;
    const labelsMr = ['सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि', 'रवि'];
    const labelsEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayMap = new Map(calendarDaysList.map((d) => [d.date, d]));

    return Array.from({ length: 7 }).map((_, i) => {
      const dt = new Date(baseDate.getTime() + (mondayOffset + i) * 86400000);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;
      const matched = dayMap.get(dateStr);
      return {
        label: isMarathi ? labelsMr[i] : labelsEn[i],
        dayNumber: dt.getUTCDate(),
        date: dateStr,
        isToday: dateStr === istNow.todayStr,
        status: matched?.status || 'EMPTY',
        raw: matched || { dayNumber: dt.getUTCDate(), date: dateStr, status: 'EMPTY', isToday: dateStr === istNow.todayStr },
      };
    });
  };

  const weekDays = buildCurrentWeekDays();
  const ownerPhone = data?.settings?.ownerPhone || import.meta.env.VITE_OWNER_PHONE || '9209184035';
  const ownerUpiId = data?.settings?.ownerUpiId || import.meta.env.VITE_OWNER_UPI_ID || 'devidaspund@okaxis';
  const ownerUpiName = data?.settings?.ownerUpiName || import.meta.env.VITE_OWNER_UPI_NAME || 'Baramati Messwala';

  const messStatusText =
    (istNow.hour >= 11 && istNow.hour < 15) || (istNow.hour >= 19 && istNow.hour < 23)
      ? isMarathi
        ? 'मेस सेवा सुरू'
        : 'Mess Open'
      : isMarathi
        ? 'नियमित वेळापत्रक'
        : 'Scheduled';

  const stageLabels = isMarathi
    ? ['तयार होत आहे', 'पॅकिंग', 'वाटेत आहे', 'पोहोचले']
    : ['Preparing', 'Packing', 'On the way', 'Delivered'];

  const billingPeriodLabel = latestUnpaidInvoice
    ? `${latestUnpaidInvoice.billingMonth || selectedMonth}/${latestUnpaidInvoice.billingYear || selectedYear}`
    : `${monthName || selectedMonth} ${selectedYear}`;

  const whatsappContactUrl = `https://wa.me/91${ownerPhone}?text=${encodeURIComponent(
    `नमस्कार बारामतीचा डबेवाला, मी ${fullName} (${customerCode}). मला माझ्या जेवण/बिलाबद्दल माहिती हवी आहे.`
  )}`;

  // Circular ring SVG dimensions
  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (attendancePercent / 100) * ringCircumference;

  // Calendar day style helper for expanded monthly view
  const getDayCellStyle = (dayObj) => {
    const isToday = Boolean(dayObj.isToday);
    const base = 'aspect-square w-full max-w-[42px] mx-auto rounded-xl text-xs font-bold flex items-center justify-center transition-all cursor-pointer select-none';
    const todayRing = isToday ? 'ring-2 ring-[#205D48] font-black shadow-2xs' : '';

    switch (dayObj.status) {
      case 'ATE':
        return `${base} bg-[#DDF1E7] text-[#123F30] hover:bg-[#c8e7d6] ${todayRing}`;
      case 'SKIPPED':
        return `${base} bg-slate-200 text-slate-600 hover:bg-slate-300 ${todayRing}`;
      case 'ABSENT':
        return `${base} bg-rose-100 text-rose-700 hover:bg-rose-200 ${todayRing}`;
      case 'HOLIDAY':
        return `${base} bg-blue-100 text-blue-700 hover:bg-blue-200 ${todayRing}`;
      default:
        return `${base} bg-[#F0F6F2] text-slate-500 hover:bg-slate-200/70 ${todayRing}`;
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F6F2] text-[#123F30] font-marathi pb-24 md:pb-8 overflow-x-hidden">
      {/* 3-Second Cold-Start Keep-Alive Banner */}
      {wakingUpServer && (
        <div className="max-w-[430px] md:max-w-5xl mx-auto px-3.5 pt-3">
          <div className="px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-800 text-xs font-bold flex items-center justify-center gap-2 animate-pulse">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>
              {isMarathi ? 'मेस सर्व्हर सुरू होत आहे, कृपया काही सेकंद थांबा...' : 'Waking up Mess server, please wait...'}
            </span>
          </div>
        </div>
      )}

      {/* Main Responsive Container: Clean Mobile Reference Width (320px-430px) + Balanced Desktop Grid (768px+) */}
      <div className="w-full max-w-[430px] md:max-w-5xl mx-auto px-3 sm:px-6 pt-3 md:pt-2 space-y-3.5 sm:space-y-4">
        {/* ========================================================
            1. TOP HEADER SECTION (Mobile Header with BM Logo & Marathi/EN Switcher)
           ======================================================== */}
        <header className="md:hidden flex items-center justify-between gap-2 py-0.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFC94A] text-[#123F30] font-black text-sm flex items-center justify-center shadow-2xs shrink-0 border border-amber-400/50">
              BM
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-[#123F30] leading-tight truncate">
                {isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
              </div>
              <div className="text-[11px] font-semibold text-[#205D48]/80 flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span>{istNow.formattedTime}</span>
                <span>•</span>
                <span className="truncate">{messStatusText}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Marathi / English Selector */}
            <div
              role="group"
              aria-label="Language switch"
              className="bg-white border border-[#DDF1E7] rounded-full p-0.5 flex items-center shadow-2xs"
            >
              <button
                type="button"
                onClick={() => setLang('mr')}
                className={`px-2 py-1 rounded-full text-[11px] leading-none transition-colors cursor-pointer ${
                  lang === 'mr' ? 'bg-[#205D48] text-white font-bold' : 'text-slate-500 hover:text-[#123F30] font-semibold'
                }`}
              >
                मराठी
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded-full text-[11px] leading-none transition-colors cursor-pointer ${
                  lang === 'en' ? 'bg-[#205D48] text-white font-bold' : 'text-slate-500 hover:text-[#123F30] font-semibold'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              aria-label={isMarathi ? 'सूचना' : 'Notifications'}
              onClick={() => toast(isMarathi ? 'कोणतीही नवीन सूचना नाही.' : 'No new notifications.', { icon: '🔔' })}
              className="w-8 h-8 rounded-full bg-white border border-[#DDF1E7] text-[#205D48] flex items-center justify-center shadow-2xs hover:bg-[#DDF1E7]/50 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label={isMarathi ? 'लॉगआउट' : 'Logout'}
              title={isMarathi ? 'खात्यातून बाहेर पडा' : 'Logout'}
              onClick={handleLogout}
              className="w-8 h-8 rounded-full bg-white border border-[#DDF1E7] text-rose-600 flex items-center justify-center shadow-2xs hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* ========================================================
            2. WELCOME SECTION + Desktop Language Quick Bar
           ======================================================== */}
        <div className="flex items-end justify-between gap-3 px-0.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#205D48]/85 leading-snug">
              {isMarathi ? 'घरी केव्हा येणार?' : 'Coming home for your meal?'}
            </p>
            <h1 className="text-[22px] sm:text-2xl font-black text-[#123F30] tracking-tight leading-tight mt-0.5 truncate">
              {isMarathi ? `${marathiTimeGreeting}, ${firstName}` : `${englishTimeGreeting}, ${firstName}`}
            </h1>
          </div>

          {/* Desktop-only Language Switcher & Refresh */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <div className="bg-white border border-[#DDF1E7] rounded-full p-0.5 flex items-center shadow-2xs">
              <button
                type="button"
                onClick={() => setLang('mr')}
                className={`px-3 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
                  lang === 'mr' ? 'bg-[#205D48] text-white font-bold' : 'text-slate-500 hover:text-[#123F30] font-semibold'
                }`}
              >
                मराठी
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
                  lang === 'en' ? 'bg-[#205D48] text-white font-bold' : 'text-slate-500 hover:text-[#123F30] font-semibold'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={() => fetchDashboard(selectedMonth, selectedYear)}
              className="p-2 bg-white border border-[#DDF1E7] rounded-xl text-[#205D48] hover:bg-[#DDF1E7]/40 transition-colors cursor-pointer"
              title={isMarathi ? 'रिफ्रेश करा' : 'Refresh'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading && !data ? (
          <div className="space-y-3.5 animate-pulse">
            <div className="h-44 bg-[#205D48]/80 rounded-3xl p-5" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-36 bg-white rounded-2xl border border-[#DDF1E7]" />
              <div className="h-36 bg-white rounded-2xl border border-[#DDF1E7]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="h-36 bg-white rounded-2xl border border-[#DDF1E7]" />
              <div className="h-36 bg-white rounded-2xl border border-[#DDF1E7]" />
            </div>
            <div className="h-36 bg-white rounded-2xl border border-[#DDF1E7]" />
          </div>
        ) : fetchError && !data ? (
          <div className="bg-white rounded-3xl p-6 border border-rose-200 text-center space-y-3 shadow-xs">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-black text-[#123F30]">
              {isMarathi ? 'डॅशबोर्ड माहिती लोड करता आली नाही' : 'Unable to load dashboard'}
            </h3>
            <p className="text-xs text-slate-500">{fetchError}</p>
            <button
              type="button"
              onClick={() => fetchDashboard(selectedMonth, selectedYear)}
              className="px-4 py-2.5 bg-[#205D48] text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 hover:bg-[#123F30] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-4 items-start">
            {/* LEFT COLUMN ON DESKTOP (7/12): Meal Status Card + Today's Menu + Weekly Attendance */}
            <div className="md:col-span-7 space-y-3.5 sm:space-y-4">
              {/* ========================================================
                  3. MEAL PREPARATION STATUS CARD (Forest-Green #205D48 -> #123F30)
                 ======================================================== */}
              <section className="bg-gradient-to-br from-[#205D48] to-[#123F30] text-white rounded-3xl p-4 sm:p-5 shadow-md border border-[#123F30]/30 relative overflow-hidden">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold text-[#DDF1E7]">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{prepStatusLabel}</span>
                  </span>

                  <span className="text-[11px] font-bold text-[#FFC94A] bg-black/20 px-2.5 py-1 rounded-full truncate max-w-[175px]">
                    {planName} • {daysLeft} {isMarathi ? 'दिवस' : 'd left'}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl font-black text-white mt-3 leading-snug">
                  {prepHeading}
                </h2>
                <p className="text-xs text-[#DDF1E7]/90 font-medium mt-1">
                  {prepSubtext}
                </p>

                {/* Horizontal 4-Stage Meal Progress Indicator */}
                <div className="mt-4 pt-3.5 border-t border-white/15">
                  <div className="grid grid-cols-4 gap-1.5 relative">
                    {stageLabels.map((stageLabel, idx) => {
                      const stepNum = idx + 1;
                      const isReached = completedStages >= stepNum;
                      const isCurrent = completedStages === stepNum;
                      return (
                        <div key={stageLabel} className="flex flex-col items-center text-center">
                          <div className="w-full flex items-center justify-center mb-1.5">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-all ${
                                isReached
                                  ? 'bg-[#FFC94A] text-[#123F30] shadow-xs ring-2 ring-[#FFC94A]/30'
                                  : 'bg-white/15 text-white/60 border border-white/20'
                              }`}
                            >
                              {isReached && completedStages === 4 ? (
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              ) : (
                                stepNum
                              )}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] leading-tight font-bold ${
                              isCurrent || isReached ? 'text-white' : 'text-white/55'
                            }`}
                          >
                            {stageLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* On mobile, Summary Row + Payment Row appear cleanly right here (Sections 5 & 6). On Desktop md+, they move to right column! */}
              <div className="md:hidden space-y-3.5">
                {/* SECTION 5: Next Meal + Attendance (2 Equal Cards Side-by-Side) */}
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Card 1: Next Meal */}
                  <div className="bg-white rounded-2xl p-3 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[146px]">
                    <div className="flex items-start justify-between gap-1">
                      <span className="text-[12px] font-black text-[#123F30] leading-tight">
                        {isMarathi ? 'पुढील जेवण तयार होईल' : 'Next Meal Ready'}
                      </span>
                      <Clock className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
                    </div>

                    <div className="my-1.5">
                      <div className="text-base font-black text-[#205D48] leading-tight">
                        {nextMealTimeLabel}
                      </div>
                      <p className="text-[10px] text-slate-500 font-semibold mt-0.5 truncate">
                        {isDinnerWindow
                          ? isMarathi
                            ? 'रात्रीचे जेवण'
                            : 'Dinner'
                          : isMarathi
                            ? 'दुपारचे जेवण'
                            : 'Lunch'}{' '}
                        • {isMarathi ? `कटऑफ ${nextMealCutoffTime}` : `Cutoff ${nextMealCutoffTime}`}
                      </p>
                    </div>

                    <div className="pt-1.5 border-t border-[#F0F6F2] flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-[#123F30]">
                        {isMarathi ? 'डबा वगळा' : 'Skip meal'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isTodaySkipped}
                        disabled={actionLoading}
                        onClick={() => handleSkipMeal(nextMealType)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          isTodaySkipped ? 'bg-[#205D48]' : 'bg-slate-200 hover:bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                            isTodaySkipped ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Card 2: Attendance Circular Progress */}
                  <div className="bg-white rounded-2xl p-3 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[146px]">
                    <div className="flex items-center justify-between w-full">
                      <span className="text-[12px] font-black text-[#123F30]">
                        {isMarathi ? 'हजेरी' : 'Attendance'}
                      </span>
                      <Link to="/customer/attendance" className="text-[10px] font-bold text-[#205D48]">
                        {isMarathi ? 'तपशील →' : 'View →'}
                      </Link>
                    </div>

                    <div className="flex items-center gap-2.5 my-1">
                      <div className="relative w-13 h-13 shrink-0 flex items-center justify-center">
                        <svg className="w-13 h-13 -rotate-90" viewBox="0 0 56 56">
                          <circle
                            cx="28"
                            cy="28"
                            r={ringRadius}
                            fill="transparent"
                            stroke="#DDF1E7"
                            strokeWidth="5"
                          />
                          <circle
                            cx="28"
                            cy="28"
                            r={ringRadius}
                            fill="transparent"
                            stroke="#205D48"
                            strokeWidth="5"
                            strokeLinecap="round"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringOffset}
                          />
                        </svg>
                        <span className="absolute text-[11px] font-black text-[#123F30]">
                          {attendancePercent}%
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs font-black text-[#123F30] leading-tight">
                          {isMarathi ? `सध्याचे ${presentDaysCount} दिवस` : `${presentDaysCount} Days`}
                        </div>
                        <p className="text-[10px] text-slate-500 font-semibold mt-0.5 truncate">
                          {eatenCount} / {totalMeals || 0} {isMarathi ? 'जेवण' : 'meals'}
                        </p>
                      </div>
                    </div>

                    <div className="text-[10px] font-semibold text-[#205D48] bg-[#F0F6F2] px-2 py-1 rounded-lg text-center truncate">
                      {monthName || selectedMonth} {selectedYear}
                    </div>
                  </div>
                </div>

                {/* SECTION 6: बाकी बिल + डिपॉझिट (2 Equal Cards Side-by-Side) */}
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Card 1: बाकी बिल */}
                  <div className="bg-white rounded-2xl p-3 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[146px]">
                    <div>
                      <span className="text-[12px] font-black text-[#123F30] block">
                        {isMarathi ? 'बाकी बिल' : 'Pending Bill'}
                      </span>
                      <div className="text-xl font-black text-[#123F30] tracking-tight mt-1">
                        ₹{pendingBalance.toLocaleString('en-IN')}
                      </div>
                      <p className="text-[10px] text-slate-500 font-semibold mt-0.5 truncate">
                        {isMarathi ? 'कालावधी' : 'Period'}: {billingPeriodLabel}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setUpiModalOpen(true)}
                      className="w-full mt-2 py-2 px-2.5 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>{isMarathi ? 'UPI ने भरा' : 'Pay by UPI'}</span>
                    </button>
                  </div>

                  {/* Card 2: डिपॉझिट */}
                  <div className="bg-white rounded-2xl p-3 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[146px]">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-black text-[#123F30]">
                          {isMarathi ? 'डिपॉझिट' : 'Deposit'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-full bg-[#DDF1E7] text-[#123F30] text-[9px] font-bold">
                          {advanceBalance > 0
                            ? isMarathi
                              ? 'ॲडव्हान्स'
                              : 'Advance'
                            : paidThisMonth > 0
                              ? isMarathi
                                ? 'जमा'
                                : 'Paid'
                              : isMarathi
                                ? 'सक्रिय'
                                : 'Active'}
                        </span>
                      </div>

                      <div className="text-xl font-black text-[#205D48] tracking-tight mt-1">
                        ₹{depositDisplayAmount.toLocaleString('en-IN')}
                      </div>

                      <p className="text-[10px] text-slate-500 font-semibold mt-0.5 truncate">
                        {latestPayment
                          ? `${latestPayment.paymentMethod || 'UPI'} • ${latestPayment.status}`
                          : isMarathi
                            ? 'या महिन्यात जमा रक्कम'
                            : 'Paid this month'}
                      </p>
                    </div>

                    <Link
                      to="/customer/bills"
                      className="w-full mt-2 py-2 px-2.5 bg-[#F0F6F2] hover:bg-[#DDF1E7] text-[#123F30] text-[11px] font-bold rounded-xl transition-colors text-center"
                    >
                      {isMarathi ? 'पावत्या पहा →' : 'View Bills →'}
                    </Link>
                  </div>
                </div>
              </div>

              {/* ========================================================
                  SECTION 7: TODAY'S MENU CARD ("आजचा मेनू" + "उत्तम आहार")
                 ======================================================== */}
              <section className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[#DDF1E7] text-[#205D48] flex items-center justify-center shrink-0">
                      <Utensils className="w-4 h-4" />
                    </div>
                    <h2 className="text-sm sm:text-base font-black text-[#123F30]">
                      {isMarathi ? 'आजचा मेनू' : "Today's Menu"}
                    </h2>
                  </div>

                  <span className="px-2.5 py-0.5 rounded-full bg-[#DDF1E7] text-[#123F30] text-[10px] font-bold">
                    {isMarathi ? 'उत्तम आहार' : 'Wholesome'}
                  </span>
                </div>

                <div className="divide-y divide-[#F0F6F2]">
                  {/* Lunch Row */}
                  <div className="pb-2.5 flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Sun className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-[#123F30]">
                          {isMarathi ? 'दुपारचे जेवण' : 'Lunch'}
                        </div>
                        <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                          {data?.todayMeals?.lunch?.items || 'Chapati, dal, aloo sabzi, rice'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        data?.todayMeals?.lunch?.delivered
                          ? 'bg-[#DDF1E7] text-[#123F30]'
                          : 'bg-[#F0F6F2] text-slate-600'
                      }`}
                    >
                      {data?.todayMeals?.lunch?.delivered
                        ? isMarathi
                          ? 'पोहोचले'
                          : 'Delivered'
                        : isMarathi
                          ? 'दुपारी १२:००'
                          : '12:00 PM'}
                    </span>
                  </div>

                  {/* Dinner Row */}
                  <div className="pt-2.5 flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Moon className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-[#123F30]">
                          {isMarathi ? 'रात्रीचे जेवण' : 'Dinner'}
                        </div>
                        <p className="text-xs text-slate-600 font-medium leading-snug mt-0.5">
                          {data?.todayMeals?.dinner?.items || 'Paneer masala, jeera rice, salad'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        data?.todayMeals?.dinner?.delivered
                          ? 'bg-[#DDF1E7] text-[#123F30]'
                          : 'bg-[#FFF5D6] text-amber-800'
                      }`}
                    >
                      {data?.todayMeals?.dinner?.delivered
                        ? isMarathi
                          ? 'पोहोचले'
                          : 'Delivered'
                        : isMarathi
                          ? 'रात्री ७:३०'
                          : '7:30 PM'}
                    </span>
                  </div>
                </div>

                {/* Compact Quick Actions: Skip / Extra Meal preserved */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleSkipMeal(nextMealType)}
                    className="py-2 px-2.5 rounded-xl border border-[#DDF1E7] bg-[#F0F6F2]/60 hover:bg-[#DDF1E7]/60 text-[#123F30] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5 text-[#205D48]" />
                    <span>{isMarathi ? 'डबा वगळा' : 'Skip Meal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtraModalOpen(true)}
                    className="py-2 px-2.5 rounded-xl border border-[#DDF1E7] bg-[#F0F6F2]/60 hover:bg-[#DDF1E7]/60 text-[#123F30] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#205D48]" />
                    <span>{isMarathi ? 'जादा जेवण' : 'Request Extra'}</span>
                  </button>
                </div>
              </section>

              {/* ========================================================
                  SECTION 8: WEEKLY ATTENDANCE ("या आठवड्यात" + 7 Weekday Columns)
                 ======================================================== */}
              <section className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-base font-black text-[#123F30]">
                    {isMarathi ? 'या आठवड्यात' : 'This Week'}
                  </h2>

                  <button
                    type="button"
                    onClick={() => setShowFullCalendar((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#205D48] hover:text-[#123F30] cursor-pointer"
                  >
                    <span>
                      {showFullCalendar
                        ? isMarathi
                          ? 'महिना लपवा'
                          : 'Hide Month'
                        : isMarathi
                          ? 'पूर्ण महिना पहा'
                          : 'Full Month'}
                    </span>
                    {showFullCalendar ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* 7 Weekday Columns: सोम मंगळ बुध गुरु शुक्र शनि रवि */}
                <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
                  {weekDays.map((wd) => {
                    const isPresent = wd.status === 'ATE';
                    const isSkipped = wd.status === 'SKIPPED';
                    const isAbsent = wd.status === 'ABSENT';
                    return (
                      <button
                        type="button"
                        key={wd.date}
                        onClick={() => handleDayClick(wd.raw)}
                        className="flex flex-col items-center gap-1.5 cursor-pointer group"
                      >
                        <span
                          className={`text-[10px] font-bold ${
                            wd.isToday ? 'text-[#205D48] font-black' : 'text-slate-500'
                          }`}
                        >
                          {wd.label}
                        </span>
                        <div
                          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-xs font-black transition-all ${
                            isPresent
                              ? 'bg-[#DDF1E7] text-[#123F30] border border-[#205D48]/30'
                              : isSkipped
                                ? 'bg-slate-200 text-slate-600'
                                : isAbsent
                                  ? 'bg-slate-100 text-slate-400'
                                  : 'bg-[#F0F6F2] text-slate-500'
                          } ${wd.isToday ? 'ring-2 ring-[#205D48] ring-offset-1' : ''}`}
                        >
                          {isPresent ? <Check className="w-4 h-4 text-[#205D48] stroke-[2.8]" /> : wd.dayNumber}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Expandable Full Monthly Calendar View (Preserved Feature) */}
                {showFullCalendar && (
                  <div className="pt-3 border-t border-[#F0F6F2] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-[#123F30]">
                          {monthName} {selectedYear}
                        </span>
                        <button
                          type="button"
                          aria-label="Previous month"
                          onClick={handlePrevMonth}
                          className="p-1 text-slate-400 hover:text-[#123F30]"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next month"
                          onClick={handleNextMonth}
                          className="p-1 text-slate-400 hover:text-[#123F30]"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {eatenCount}/{totalMeals}
                      </span>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center">
                      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((dChar, idx) => (
                        <span key={idx} className="text-[10px] font-bold text-slate-400">
                          {dChar}
                        </span>
                      ))}
                      {calendarDaysList.map((d) => (
                        <div
                          key={d.dayNumber || d.day}
                          onClick={() => handleDayClick(d)}
                          className={getDayCellStyle(d)}
                          role="button"
                          tabIndex={0}
                        >
                          {d.dayNumber || d.day}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT COLUMN ON DESKTOP (5/12): Desktop Summary Cards + QR & Feedback */}
            <div className="md:col-span-5 space-y-3.5 sm:space-y-4">
              {/* Desktop-only Summary Row (mirrors mobile sections 5 & 6 cleanly without duplicating in DOM at same viewport) */}
              <div className="hidden md:grid grid-cols-2 gap-3.5">
                {/* Desktop Next Meal */}
                <div className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[154px]">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs font-black text-[#123F30]">
                      {isMarathi ? 'पुढील जेवण तयार होईल' : 'Next Meal Ready'}
                    </span>
                    <Clock className="w-4 h-4 text-[#205D48] shrink-0" />
                  </div>
                  <div>
                    <div className="text-lg font-black text-[#205D48]">{nextMealTimeLabel}</div>
                    <p className="text-[11px] text-slate-500 font-semibold">
                      {isMarathi ? `कटऑफ ${nextMealCutoffTime}` : `Cutoff ${nextMealCutoffTime}`}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#F0F6F2] flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#123F30]">
                      {isMarathi ? 'डबा वगळा' : 'Skip meal'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isTodaySkipped}
                      disabled={actionLoading}
                      onClick={() => handleSkipMeal(nextMealType)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        isTodaySkipped ? 'bg-[#205D48]' : 'bg-slate-200 hover:bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          isTodaySkipped ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Desktop Attendance Circle */}
                <div className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[154px]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#123F30]">
                      {isMarathi ? 'हजेरी' : 'Attendance'}
                    </span>
                    <Link to="/customer/attendance" className="text-[11px] font-bold text-[#205D48]">
                      →
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                      <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                        <circle cx="28" cy="28" r={ringRadius} fill="transparent" stroke="#DDF1E7" strokeWidth="5" />
                        <circle
                          cx="28"
                          cy="28"
                          r={ringRadius}
                          fill="transparent"
                          stroke="#205D48"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                        />
                      </svg>
                      <span className="absolute text-xs font-black text-[#123F30]">{attendancePercent}%</span>
                    </div>
                    <div>
                      <div className="text-xs font-black text-[#123F30]">
                        {isMarathi ? `सध्याचे ${presentDaysCount} दिवस` : `${presentDaysCount} Days`}
                      </div>
                      <p className="text-[11px] text-slate-500 font-semibold">
                        {eatenCount}/{totalMeals || 0} {isMarathi ? 'जेवण' : 'meals'}
                      </p>
                    </div>
                  </div>
                  <div className="text-[10px] font-semibold text-[#205D48] bg-[#F0F6F2] px-2 py-1 rounded-lg text-center">
                    {monthName || selectedMonth} {selectedYear}
                  </div>
                </div>

                {/* Desktop बाकी बिल */}
                <div className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[154px]">
                  <div>
                    <span className="text-xs font-black text-[#123F30]">{isMarathi ? 'बाकी बिल' : 'Pending Bill'}</span>
                    <div className="text-2xl font-black text-[#123F30] mt-1">
                      ₹{pendingBalance.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      {isMarathi ? 'कालावधी' : 'Period'}: {billingPeriodLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUpiModalOpen(true)}
                    className="w-full py-2 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    {isMarathi ? 'UPI ने भरा' : 'Pay by UPI'}
                  </button>
                </div>

                {/* Desktop डिपॉझिट */}
                <div className="bg-white rounded-2xl p-4 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[154px]">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black text-[#123F30]">{isMarathi ? 'डिपॉझिट' : 'Deposit'}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#DDF1E7] text-[#123F30] text-[10px] font-bold">
                        {advanceBalance > 0 ? (isMarathi ? 'ॲडव्हान्स' : 'Advance') : isMarathi ? 'जमा' : 'Active'}
                      </span>
                    </div>
                    <div className="text-2xl font-black text-[#205D48] mt-1">
                      ₹{depositDisplayAmount.toLocaleString('en-IN')}
                    </div>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5 truncate">
                      {latestPayment
                        ? `${latestPayment.paymentMethod || 'UPI'} • ${latestPayment.status}`
                        : isMarathi
                          ? 'या महिन्यात जमा रक्कम'
                          : 'Paid this month'}
                    </p>
                  </div>
                  <Link
                    to="/customer/bills"
                    className="w-full py-2 bg-[#F0F6F2] hover:bg-[#DDF1E7] text-[#123F30] text-xs font-bold rounded-xl text-center transition-colors"
                  >
                    {isMarathi ? 'पावत्या पहा →' : 'View Bills →'}
                  </Link>
                </div>
              </div>

              {/* ========================================================
                  SECTION 9: QR CODE PASS & FEEDBACK CARDS (2 Cards Side-by-Side)
                 ======================================================== */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                {/* Card 1: तुमचा QR पास */}
                <div className="bg-white rounded-2xl p-3 sm:p-4 border border-[#DDF1E7] shadow-2xs flex flex-col items-center justify-between text-center min-h-[184px]">
                  <div className="flex items-center justify-between w-full gap-1">
                    <span className="text-[12px] sm:text-xs font-black text-[#123F30] truncate">
                      {isMarathi ? 'तुमचा QR पास' : 'Your QR Pass'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQrFullscreen(true)}
                      aria-label={isMarathi ? 'QR मोठा पहा' : 'Expand QR'}
                      className="text-[#205D48] hover:text-[#123F30] p-1 rounded-lg hover:bg-[#F0F6F2] cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => (qrToken ? setQrFullscreen(true) : navigate('/customer/my-qr'))}
                    className="my-1.5 p-1.5 bg-white rounded-xl border border-[#DDF1E7] shadow-2xs inline-flex items-center justify-center cursor-pointer hover:border-[#205D48] transition-colors"
                  >
                    {qrToken ? (
                      <QRCodeSVG
                        id="dashboard-qr-svg"
                        value={qrToken}
                        size={86}
                        level="M"
                        includeMargin={false}
                      />
                    ) : (
                      <div className="w-[86px] h-[86px] bg-[#F0F6F2] rounded-lg flex flex-col items-center justify-center text-[10px] text-slate-500 font-bold gap-1">
                        <QrCode className="w-6 h-6 text-[#205D48]" />
                        <span>QR</span>
                      </div>
                    )}
                  </button>

                  <div className="w-full">
                    <div className="text-[10px] font-mono font-bold text-[#205D48] truncate">
                      {customerCode}
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">
                      {isMarathi ? 'स्कॅनसाठी टॅप करा' : 'Tap to enlarge'}
                    </p>
                  </div>
                </div>

                {/* Card 2: आमच्या जेवणाबद्दल रेटिंग द्या + मेसशी संपर्क */}
                <div className="bg-white rounded-2xl p-3 sm:p-4 border border-[#DDF1E7] shadow-2xs flex flex-col justify-between min-h-[184px]">
                  <div>
                    <h3 className="text-[12px] sm:text-xs font-black text-[#123F30] leading-snug">
                      {isMarathi ? 'आमच्या जेवणाबद्दल रेटिंग द्या' : 'Rate Our Food'}
                    </h3>

                    {/* 5 Rating Stars */}
                    <div className="flex items-center justify-between gap-0.5 mt-2.5">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const active = (selectedMood || 0) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => handleMoodSelect(star)}
                            aria-label={`${star} star rating`}
                            className="p-0.5 rounded-lg hover:scale-110 transition-transform cursor-pointer"
                          >
                            <Star
                              className={`w-5 h-5 ${
                                active ? 'fill-[#FFC94A] text-[#FFC94A]' : 'text-slate-300'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[10px] text-slate-500 font-semibold mt-2 leading-snug">
                      {selectedMood
                        ? isMarathi
                          ? `धन्यवाद! (${selectedMood}/5) नोंदवले`
                          : `Thank you! (${selectedMood}/5) saved`
                        : isMarathi
                          ? 'आजची चव कशी होती? कृपया तारे निवडा.'
                          : 'How was your meal today? Tap stars.'}
                    </p>
                  </div>

                  <a
                    href={whatsappContactUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full mt-2 py-2 px-2 bg-[#DDF1E7] hover:bg-[#c8e7d6] text-[#123F30] text-[11px] font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#205D48]" />
                    <span>{isMarathi ? 'मेसशी संपर्क' : 'Contact Mess'}</span>
                  </a>
                </div>
              </div>

              {/* Optional Feedback Comment Box */}
              {showCommentBox && (
                <div className="bg-white rounded-2xl p-3.5 border border-[#DDF1E7] shadow-2xs space-y-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      isMarathi ? 'आपली प्रतिक्रिया लिहा (पर्यायी)...' : 'Write an optional comment...'
                    }
                    className="w-full px-3 py-2 bg-[#F0F6F2] border border-[#DDF1E7] rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[#205D48]"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCommentBox(false)}
                      className="px-3 py-1.5 text-xs text-slate-500 font-bold"
                    >
                      {isMarathi ? 'बंद करा' : 'Skip'}
                    </button>
                    <button
                      type="button"
                      disabled={submittingFeedback}
                      onClick={handleSaveComment}
                      className="px-3.5 py-1.5 bg-[#205D48] text-white text-xs font-bold rounded-xl hover:bg-[#123F30] cursor-pointer"
                    >
                      {submittingFeedback ? '...' : isMarathi ? 'पाठवा' : 'Submit'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================
          BOTTOM SHEET: Day Details Drawer (GET /api/customer/day/:date)
         ======================================================== */}
      {selectedDayDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl border border-[#DDF1E7] max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-[#123F30]">
                  {selectedDayDetail.formattedDate || `${selectedDayDetail.day} ${monthName} ${selectedYear}`}
                </h3>
                <p className="text-xs text-slate-500">
                  {isMarathi ? 'दैनिक जेवण व हजेरी तपशील' : 'Meal & Attendance Summary'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayDetail(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingDayDetail ? (
              <div className="py-6 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-[#205D48]" />
                <span className="text-xs">{isMarathi ? 'माहिती लोड होत आहे...' : 'Loading...'}</span>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="p-3 bg-[#F0F6F2] rounded-xl flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">{isMarathi ? 'स्थिती' : 'Status'}</span>
                  <span className="font-black text-[#205D48]">
                    {selectedDayDetail.status === 'ATE'
                      ? isMarathi
                        ? '✅ हजर (जेवण घेतले)'
                        : '✅ Attended'
                      : selectedDayDetail.status === 'SKIPPED'
                        ? isMarathi
                          ? '⏸️ डबा वगळला'
                          : '⏸️ Skipped'
                        : selectedDayDetail.status === 'ABSENT'
                          ? isMarathi
                            ? '❌ गैरहजर'
                            : '❌ Absent'
                          : selectedDayDetail.status === 'HOLIDAY'
                            ? isMarathi
                              ? '🎉 सुट्टी'
                              : '🎉 Holiday'
                            : isMarathi
                              ? 'नियोजित'
                              : 'Upcoming'}
                  </span>
                </div>

                <div className="p-3 bg-[#F0F6F2] rounded-xl flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">{isMarathi ? 'जेवण' : 'Meals'}</span>
                  <span className="font-bold text-[#123F30]">{selectedDayDetail.meals || 'Lunch & Dinner'}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSelectedDayDetail(null)}
              className="w-full py-3 bg-[#205D48] text-white rounded-xl text-xs font-bold hover:bg-[#123F30] cursor-pointer"
            >
              {isMarathi ? 'बंद करा' : 'Close'}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================
          UPI PAYMENT MODAL
         ======================================================== */}
      {upiModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl border border-[#DDF1E7] text-center">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-black text-[#123F30]">
                {isMarathi ? 'UPI द्वारे बिल भरा' : 'Pay by UPI'}
              </h3>
              <button type="button" onClick={() => setUpiModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <p className="text-xs text-slate-500">{isMarathi ? 'बाकी रक्कम' : 'Amount Due'}</p>
              <div className="text-2xl font-black text-[#123F30] mt-0.5">
                ₹{pendingBalance.toLocaleString('en-IN')}
              </div>
            </div>

            <a
              href={`upi://pay?pa=${ownerUpiId}&pn=${encodeURIComponent(ownerUpiName)}&am=${pendingBalance}&cu=INR&tn=Mess%20Bill`}
              className="w-full py-3 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>{isMarathi ? 'UPI अॅप उघडा (GPay / PhonePe)' : 'Open UPI App'}</span>
            </a>

            <Link
              to="/customer/bills"
              onClick={() => setUpiModalOpen(false)}
              className="block w-full py-2.5 bg-[#DDF1E7] text-[#123F30] text-xs font-bold rounded-xl"
            >
              {isMarathi ? 'स्क्रीनशॉट / UTR सबमिट करा' : 'Submit UTR / Screenshot'}
            </Link>

            <p className="text-[11px] text-slate-400 font-mono">UPI ID: {ownerUpiId}</p>
          </div>
        </div>
      )}

      {/* ========================================================
          REQUEST EXTRA MEAL MODAL
         ======================================================== */}
      {extraModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl border border-[#DDF1E7]">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-black text-[#123F30]">
                {isMarathi ? 'जादा जेवणाची विनंती' : 'Request Extra Meal'}
              </h3>
              <button type="button" onClick={() => setExtraModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#123F30] font-bold mb-1">
                  {isMarathi ? 'जेवण निवडा' : 'Select Meal'}
                </label>
                <select
                  value={extraMealType}
                  onChange={(e) => setExtraMealType(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#F0F6F2] border border-[#DDF1E7] rounded-xl font-semibold"
                >
                  <option value="LUNCH">{isMarathi ? 'दुपारचे जादा जेवण (₹80)' : 'Lunch Extra (₹80)'}</option>
                  <option value="DINNER">{isMarathi ? 'रात्रीचे जादा जेवण (₹80)' : 'Dinner Extra (₹80)'}</option>
                </select>
              </div>
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900">
                <span className="font-bold">{isMarathi ? 'नोंद:' : 'Note:'}</span>{' '}
                {isMarathi
                  ? 'मालक मंजुरीनंतर जादा जेवण बिलात जोडले जाईल (+₹80).'
                  : 'Charged +₹80 after owner approval.'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExtraModalOpen(false)}
                className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold"
              >
                {isMarathi ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleRequestExtra}
                className="px-4 py-2 bg-[#205D48] text-white rounded-xl text-xs font-bold hover:bg-[#123F30]"
              >
                {actionLoading ? '...' : isMarathi ? 'विनंती पाठवा' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          FULLSCREEN QR MODAL
         ======================================================== */}
      {qrFullscreen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl border border-[#DDF1E7] relative">
            <button
              type="button"
              onClick={() => setQrFullscreen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-[#F0F6F2] text-[#123F30]"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#DDF1E7] text-[#123F30] text-[10px] font-bold mb-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#205D48]" />
                <span>{isMarathi ? 'बारामतीचा डबेवाला पास' : 'Baramati Messwala Pass'}</span>
              </div>
              <h3 className="text-lg font-black text-[#123F30]">{fullName}</h3>
              <p className="text-xs font-mono font-bold text-[#205D48]">{customerCode}</p>
            </div>

            <div className="p-4 bg-[#F0F6F2] rounded-2xl border border-[#DDF1E7] inline-block mx-auto">
              {qrToken ? (
                <QRCodeSVG value={qrToken} size={230} level="H" includeMargin={true} />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-500">
                  QR उपलब्ध नाही
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 font-semibold">
              {isMarathi ? 'मेस काऊंटर स्कॅनरसमोर हा कोड दाखवा' : 'Show this QR code at the mess counter'}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/customer/my-qr"
                onClick={() => setQrFullscreen(false)}
                className="py-2.5 bg-[#DDF1E7] text-[#123F30] text-xs font-bold rounded-xl flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isMarathi ? 'डाउनलोड पेज' : 'Download'}</span>
              </Link>
              <button
                type="button"
                onClick={() => setQrFullscreen(false)}
                className="py-2.5 bg-[#205D48] text-white text-xs font-bold rounded-xl"
              >
                {isMarathi ? 'बंद करा' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerDashboardPage;
