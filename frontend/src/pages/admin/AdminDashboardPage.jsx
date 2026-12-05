import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  UserPlus,
  QrCode,
  RefreshCw,
  CheckCircle2,
  X,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildWhatsAppUrl } from '../../utils/phone';
import {
  BusinessKpiCards,
  QuickActionsGrid,
  BusinessAttentionSection,
  RevenueAnalyticsSection,
  AttendanceAndMenuSection,
  CustomerOverviewSection,
  SubscriptionsAndActivitiesRow,
  OutstandingInvoicesSection,
  formatCurrencyIN,
} from '../../components/admin/DashboardSections';

const getTodayISTStr = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getDateISTStr = (dateInput) =>
  new Date(dateInput).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getISTHeaderDate = (isMarathi) => {
  const now = new Date();
  if (!isMarathi) {
    return now.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekdays = {
    Sun: 'रविवार',
    Mon: 'सोमवार',
    Tue: 'मंगळवार',
    Wed: 'बुधवार',
    Thu: 'गुरुवार',
    Fri: 'शुक्रवार',
    Sat: 'शनिवार',
  };
  const months = [
    'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
    'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर',
  ];
  const toDev = (v) => String(v).replace(/\d/g, (d) => '०१२३४५६७८९'[d]);
  return `${weekdays[map.weekday] || ''}, ${toDev(map.day)} ${months[Math.max(0, Number(map.month || 1) - 1)]} ${toDev(map.year)}`;
};

export const AdminDashboardPage = () => {
  const { user } = useAuth();
  const { isMarathi } = useLanguage();

  // Primary & operational dashboard states
  const [stats, setStats] = useState(null);
  const [menuData, setMenuData] = useState(null);
  const [customersList, setCustomersList] = useState([]);
  const [subscriptionsList, setSubscriptionsList] = useState([]);
  const [paymentsList, setPaymentsList] = useState([]);
  const [mealRequestsList, setMealRequestsList] = useState([]);
  const [feedbacksList, setFeedbacksList] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [attendanceRange, setAttendanceRange] = useState('7d');
  const [revenueFilter, setRevenueFilter] = useState('this_month');
  const todayIST = getTodayISTStr();
  const [customStart, setCustomStart] = useState(`${todayIST.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(todayIST);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerFilter, setCustomerFilter] = useState('ALL');

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState('');

  // Bulk Reminder Toast State
  const [reminderSending, setReminderSending] = useState(false);
  const [reminderToast, setReminderToast] = useState('');

  const loadDashboardData = useCallback(async (isManualRefresh = false, range = attendanceRange) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [
        statsRes,
        menuRes,
        custRes,
        subRes,
        payRes,
        mealReqRes,
        fbRes,
      ] = await Promise.all([
        api.get('/admin/dashboard-stats', { params: { attendanceRange: range } }),
        api.get('/menu/today').catch(() => ({ data: { menus: [] } })),
        api.get('/customers', { params: { page: 1, limit: 30 } }).catch(() => ({ data: { customers: [] } })),
        api.get('/subscriptions', { params: { page: 1, limit: 100 } }).catch(() => ({ data: { subscriptions: [] } })),
        api.get('/payments', { params: { page: 1, limit: 100 } }).catch(() => ({ data: { payments: [] } })),
        api.get('/extra-meals/requests', { params: { page: 1, limit: 20 } }).catch(() => ({ data: { requests: [] } })),
        api.get('/feedback/feedback', { params: { page: 1, limit: 10 } }).catch(() => ({ data: { feedbacks: [] } })),
      ]);

      if (statsRes?.data) setStats(statsRes.data);
      if (menuRes?.data) setMenuData(menuRes.data);
      setCustomersList(custRes?.data?.customers || []);
      setSubscriptionsList(subRes?.data?.subscriptions || []);
      setPaymentsList(payRes?.data?.payments || []);
      setMealRequestsList(mealReqRes?.data?.requests || []);
      setFeedbacksList(fbRes?.data?.feedbacks || []);
    } catch (err) {
      setError(
        err.message ||
          (isMarathi ? 'डॅशबोर्ड डेटा लोड करताना समस्या आली.' : 'Failed to load admin dashboard data.')
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [attendanceRange, isMarathi]);

  useEffect(() => {
    loadDashboardData(false, attendanceRange);
  }, [attendanceRange, loadDashboardData]);

  // Derived Today's Menu arrays
  const lunchItems = useMemo(() => {
    const m = menuData?.menus?.find((item) => item.mealType === 'LUNCH');
    return Array.isArray(m?.items) && m.items.length > 0 ? m.items : null;
  }, [menuData]);

  const dinnerItems = useMemo(() => {
    const m = menuData?.menus?.find((item) => item.mealType === 'DINNER');
    return Array.isArray(m?.items) && m.items.length > 0 ? m.items : null;
  }, [menuData]);

  const kpis = stats?.kpis;
  const alerts = stats?.alerts;
  const outstandingList = useMemo(() => stats?.outstandingCustomers || [], [stats]);
  const attendanceTrendData = stats?.charts?.dailyAttendanceTrend || [];
  const revenueTrendData = stats?.charts?.revenueTrend || [];

  // Map customerId -> total outstanding balance from live invoices
  const balanceByCustomerId = useMemo(() => {
    const map = new Map();
    outstandingList.forEach((o) => {
      if (o.customerId) {
        map.set(o.customerId, (map.get(o.customerId) || 0) + Number(o.balanceDue || 0));
      }
    });
    return map;
  }, [outstandingList]);

  // Filtered recent customers for Section 9
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customersList
      .filter((c) => {
        if (customerFilter === 'ACTIVE' && !['ACTIVE', 'APPROVED'].includes(c.status)) return false;
        if (customerFilter === 'PENDING_APPROVAL' && c.status !== 'PENDING_APPROVAL') return false;
        if (customerFilter === 'PAUSED' && c.status !== 'PAUSED') return false;
        if (!q) return true;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.customerCode || '').toLowerCase().includes(q) ||
          (c.phone || '').includes(q)
        );
      })
      .slice(0, 8);
  }, [customersList, customerSearch, customerFilter]);

  // Revenue Analytics filtering (This Week / This Month / Last Month / Custom)
  const { dailyRevenueData, collectedInRange, paymentDistribution } = useMemo(() => {
    const nowStr = getTodayISTStr();
    const [yrStr, moStr] = nowStr.split('-');
    const yr = Number(yrStr);
    const mo = Number(moStr);

    let startStr = `${yrStr}-${moStr}-01`;
    let endStr = nowStr;

    if (revenueFilter === 'this_week') {
      const weekAgo = new Date(Date.now() - 6 * 86400000);
      startStr = getDateISTStr(weekAgo);
      endStr = nowStr;
    } else if (revenueFilter === 'last_month') {
      const prevStart = new Date(yr, mo - 2, 1);
      const prevEnd = new Date(yr, mo - 1, 0);
      startStr = getDateISTStr(prevStart);
      endStr = getDateISTStr(prevEnd);
    } else if (revenueFilter === 'custom') {
      startStr = customStart || startStr;
      endStr = customEnd || endStr;
    }

    const verifiedInRange = paymentsList.filter((p) => {
      if (p.status !== 'VERIFIED') return false;
      const dStr = getDateISTStr(p.createdAt);
      return dStr >= startStr && dStr <= endStr;
    });

    const dailyMap = new Map();
    verifiedInRange.forEach((p) => {
      const dStr = getDateISTStr(p.createdAt);
      dailyMap.set(dStr, (dailyMap.get(dStr) || 0) + Number(p.amount || 0));
    });

    const sortedDays = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dStr, amount]) => {
        const [, m, d] = dStr.split('-');
        return { date: dStr, label: `${d}/${m}`, amount };
      });

    const rangeSum = verifiedInRange.reduce((s, p) => s + Number(p.amount || 0), 0);

    const statusBuckets = {
      VERIFIED: { count: 0, amount: 0 },
      PENDING: { count: 0, amount: 0 },
      REJECTED: { count: 0, amount: 0 },
    };
    paymentsList.forEach((p) => {
      const key = statusBuckets[p.status] ? p.status : 'PENDING';
      statusBuckets[key].count += 1;
      statusBuckets[key].amount += Number(p.amount || 0);
    });

    const dist = [
      {
        key: 'VERIFIED',
        label: isMarathi ? 'प्रमाणित (Verified)' : 'Verified',
        count: statusBuckets.VERIFIED.count,
        amount: statusBuckets.VERIFIED.amount,
        barColor: 'bg-[#205D48]',
      },
      {
        key: 'PENDING',
        label: isMarathi ? 'प्रलंबित (Pending)' : 'Pending',
        count: statusBuckets.PENDING.count,
        amount: statusBuckets.PENDING.amount,
        barColor: 'bg-[#FFC94A]',
      },
      {
        key: 'REJECTED',
        label: isMarathi ? 'नाकारलेले (Rejected)' : 'Rejected',
        count: statusBuckets.REJECTED.count,
        amount: statusBuckets.REJECTED.amount,
        barColor: 'bg-rose-500',
      },
    ];

    return {
      dailyRevenueData: sortedDays,
      collectedInRange: rangeSum,
      paymentDistribution: dist,
    };
  }, [paymentsList, revenueFilter, customStart, customEnd, isMarathi]);

  // Section 6: Build Business Attention Alerts strictly from real API counts
  const attentionAlertsList = useMemo(() => {
    const items = [];
    const pendingApprovals = Number(alerts?.pendingApprovals?.count || 0);
    const openComplaints = Number(stats?.activities?.pendingComplaints?.length || 0);
    const pendingPaymentVerifyCount = paymentsList.filter((p) => p.status === 'PENDING').length;
    const pendingDuesAmt = Number(kpis?.pendingPayments || 0);
    const expiringCount = Number(kpis?.expiringSubscriptions || 0);
    const pendingSkipOrExtra =
      Number(alerts?.pendingExtraMeals?.count || 0) +
      mealRequestsList.filter((r) => r.status === 'PENDING').length;

    const istHour = Number(
      new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false })
    );
    const activeCount = Number(kpis?.totalApprovedCustomers || 0);
    const todayAtt = Number(kpis?.todayAttendance ?? kpis?.todayTotalAttendance ?? 0);

    if (pendingApprovals > 0) {
      items.push({
        id: 'pending-approvals',
        severity: 'urgent',
        title: isMarathi
          ? `${pendingApprovals} नवीन ग्राहक पडताळणी प्रलंबित`
          : `${pendingApprovals} Pending Customer Approvals`,
        subtitle: isMarathi
          ? 'ग्राहकांना लॉगिन व QR हजेरीसाठी मंजुरी आवश्यक आहे.'
          : 'New registrations waiting for owner approval.',
        cta: isMarathi ? 'मंजुरी द्या' : 'Review',
        to: '/admin/customer-verification',
      });
    }

    if (pendingPaymentVerifyCount > 0) {
      items.push({
        id: 'pending-pay-verify',
        severity: 'urgent',
        title: isMarathi
          ? `${pendingPaymentVerifyCount} पेमेंट पडताळणी बाकी`
          : `${pendingPaymentVerifyCount} Payments Awaiting Verification`,
        subtitle: isMarathi
          ? 'ग्राहकांनी पाठवलेल्या UPI/रोख पावत्या तपासा.'
          : 'Customer payment submissions ready for approval.',
        cta: isMarathi ? 'पडताळणी करा' : 'Verify',
        to: '/admin/payment-management',
      });
    }

    if (openComplaints > 0) {
      items.push({
        id: 'open-complaints',
        severity: 'urgent',
        title: isMarathi
          ? `${openComplaints} तक्रारी / अभिप्राय अनुत्तरित`
          : `${openComplaints} Unresolved Complaints`,
        subtitle: isMarathi
          ? 'ग्राहकांच्या तक्रारींचे त्वरित निवारण करा.'
          : 'Open customer feedback requiring resolution.',
        cta: isMarathi ? 'तपासा' : 'Resolve',
        to: '/admin/feedback',
      });
    }

    if (pendingDuesAmt > 0) {
      items.push({
        id: 'pending-dues',
        severity: 'attention',
        title: isMarathi
          ? `${formatCurrencyIN(pendingDuesAmt)} थकबाकी बाकी`
          : `${formatCurrencyIN(pendingDuesAmt)} Outstanding Balance`,
        subtitle: isMarathi
          ? `${kpis?.pendingCustomersCount || outstandingList.length} ग्राहकांची बिले थकीत आहेत.`
          : `${kpis?.pendingCustomersCount || outstandingList.length} customers have unpaid dues.`,
        cta: isMarathi ? 'वसूली पहा' : 'Collect',
        to: '/admin/payment-management',
      });
    }

    if (expiringCount > 0) {
      items.push({
        id: 'expiring-subs',
        severity: 'attention',
        title: isMarathi
          ? `${expiringCount} सबस्क्रिप्शन ७ दिवसांत संपणार`
          : `${expiringCount} Subscriptions Expiring Soon`,
        subtitle: isMarathi
          ? 'ग्राहकांना प्लॅन नूतनीकरणाची आठवण द्या.'
          : 'Send renewal reminders to keep plans active.',
        cta: isMarathi ? 'सबस्क्रिप्शन' : 'Renewals',
        to: '/admin/subscriptions',
      });
    }

    if (pendingSkipOrExtra > 0) {
      items.push({
        id: 'meal-requests',
        severity: 'attention',
        title: isMarathi
          ? `${pendingSkipOrExtra} जेवण सुट्टी / अतिरिक्त विनंत्या`
          : `${pendingSkipOrExtra} Meal Skip / Extra Requests`,
        subtitle: isMarathi
          ? 'आजच्या स्वयंपाक संख्येपूर्वी विनंत्या मंजूर करा.'
          : 'Approve meal skip or extra meal bookings.',
        cta: isMarathi ? 'विनंत्या पहा' : 'Review',
        to: '/admin/extra-meals',
      });
    }

    if (activeCount > 0 && todayAtt === 0 && istHour >= 13) {
      items.push({
        id: 'attendance-gap',
        severity: 'attention',
        title: isMarathi
          ? 'आज अद्याप एकही QR हजेरी नोंदवली नाही'
          : 'No QR Attendance Scans Recorded Yet Today',
        subtitle: isMarathi
          ? `${activeCount} सक्रिय ग्राहक आहेत — QR स्कॅनर तपासा.`
          : `${activeCount} active customers — verify counter QR scans.`,
        cta: isMarathi ? 'QR स्कॅनर' : 'Open QR',
        to: '/admin/qr-scanner',
      });
    }

    return items;
  }, [alerts, stats, paymentsList, kpis, mealRequestsList, outstandingList, isMarathi]);

  // Section 10: Subscription Summary Counts + Recent Renewals
  const { subscriptionStats, recentRenewals } = useMemo(() => {
    const nowMs = Date.now();
    const in7DaysMs = nowMs + 7 * 86400000;
    let active = 0;
    let expiring = 0;
    let expired = 0;
    let paused = 0;

    subscriptionsList.forEach((s) => {
      if (s.status === 'ACTIVE') {
        active += 1;
        const endMs = new Date(s.endDate).getTime();
        if (endMs >= nowMs && endMs <= in7DaysMs) expiring += 1;
      } else if (s.status === 'PAUSED') {
        paused += 1;
      } else if (s.status === 'EXPIRED') {
        expired += 1;
      }
    });

    if (kpis?.expiringSubscriptions != null && expiring === 0 && kpis.expiringSubscriptions > 0) {
      expiring = kpis.expiringSubscriptions;
    }

    return {
      subscriptionStats: { active, expiring, expired, paused },
      recentRenewals: subscriptionsList.slice(0, 5),
    };
  }, [subscriptionsList, kpis]);

  // Section 11: Real Unified IST Activity Timeline
  const timelineEvents = useMemo(() => {
    const baseFeed = (stats?.activities?.feed || []).map((ev) => ({
      id: ev.id,
      type: ev.type,
      actor: ev.name || (isMarathi ? 'ग्राहक' : 'Customer'),
      title: ev.title,
      details: ev.details,
      timestamp: ev.timestamp,
    }));

    const subEvents = subscriptionsList.slice(0, 4).map((s) => ({
      id: `sub-${s.id}`,
      type: 'SUBSCRIPTION_RENEWED',
      actor: s.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer'),
      title: isMarathi ? 'सबस्क्रिप्शन सक्रिय / नूतनीकरण' : 'Subscription Activated / Renewed',
      details: s.plan?.name || '',
      timestamp: s.createdAt,
    }));

    const skipEvents = mealRequestsList.slice(0, 4).map((r) => ({
      id: `skip-${r.id}`,
      type: 'MEAL_SKIP',
      actor: r.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer'),
      title:
        r.requestType === 'MEAL_SKIP'
          ? isMarathi ? 'जेवण सुट्टी विनंती' : 'Meal Skip Request'
          : isMarathi ? 'सबस्क्रिप्शन पॉज विनंती' : 'Pause Request',
      details: `${r.mealType || ''} (${r.status})`,
      timestamp: r.createdAt,
    }));

    const fbEvents = feedbacksList.slice(0, 4).map((f) => ({
      id: `fb-${f.id}`,
      type: 'CUSTOMER_FEEDBACK',
      actor: f.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer'),
      title: isMarathi ? `ग्राहक अभिप्राय (${f.rating}★)` : `Customer Feedback (${f.rating}★)`,
      details: f.comment || '',
      timestamp: f.createdAt,
    }));

    return [...baseFeed, ...subEvents, ...skipEvents, ...fbEvents]
      .filter((e) => e.timestamp)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10);
  }, [stats, subscriptionsList, mealRequestsList, feedbacksList, isMarathi]);

  // Payment modal & WhatsApp handlers
  const handleOpenPaymentModal = (cust) => {
    setSelectedCustomer(cust);
    setPaymentAmount(cust.balanceDue?.toString() || '');
    setPaymentMethod('UPI');
    setPaymentRef('');
    setPaymentSuccessMsg('');
    setPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    setPaymentSubmitting(true);
    try {
      await api.post('/payments', {
        customerId: selectedCustomer.customerId,
        invoiceId: selectedCustomer.id,
        amount: Number(paymentAmount),
        paymentMethod,
        transactionId: paymentRef || `MANUAL-${Date.now()}`,
        status: 'VERIFIED',
      });
      setPaymentSuccessMsg(isMarathi ? 'पेमेंट यशस्वीरीत्या नोंदवले गेले!' : 'Payment recorded successfully!');
      setTimeout(() => {
        setPaymentModalOpen(false);
        loadDashboardData(true, attendanceRange);
      }, 1000);
    } catch (err) {
      alert(err.message || (isMarathi ? 'पेमेंट नोंदवताना त्रुटी आली.' : 'Failed to record payment.'));
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleSendReminderToAll = async () => {
    setReminderSending(true);
    try {
      await api
        .post('/notifications/announcements', {
          title: 'मेस बिल थकबाकी स्मरणपत्र',
          message: 'कृपया आपली थकीत मेस रक्कम लवकरात लवकर भरावी ही नम्र विनंती. - बारामती मेसवाला',
          targetGroup: 'ALL',
        })
        .catch(() => null);
      setReminderToast(
        isMarathi ? 'सर्व थकबाकी ग्राहकांना स्मरणपत्र पाठवले गेले!' : 'Payment reminders dispatched!'
      );
      setTimeout(() => setReminderToast(''), 4000);
    } finally {
      setReminderSending(false);
    }
  };

  const handleSendCustomerWhatsApp = (cust) => {
    const text = `नमस्कार ${cust.customerName || 'सभासद'} जी,\n\nबारामती मेसवाला तर्फे आपले चालू मेस बिल:\n👤 ग्राहक कोड: ${cust.customerCode || ''}\n🍲 मेस प्लॅन: ${cust.planName || 'नियमित मेस'}\n⚠️ बाकी रक्कम: ₹${Number(cust.balanceDue || 0).toLocaleString('en-IN')}\n\nकृपया आपले मेस बिल UPI किंवा काऊंटरवर जमा करावे.\nधन्यवाद!\n- बारामती मेसवाला`;
    const waUrl = buildWhatsAppUrl(cust.phone || '', text);
    if (!waUrl || waUrl === '#') {
      alert(isMarathi ? 'ग्राहकाचा वैध मोबाईल नंबर उपलब्ध नाही.' : 'Valid phone number unavailable.');
      return;
    }
    window.open(waUrl, '_blank');
  };

  // Loading Skeleton
  if (loading && !stats) {
    return (
      <div className="space-y-4 sm:space-y-6 font-sans">
        <div className="h-16 bg-white rounded-2xl border border-[#EAE3D2] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mobile-cards-scroll admin-kpi-carousel">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 sm:h-36 bg-white rounded-2xl border border-[#EAE3D2] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-[#EAE3D2] animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white rounded-2xl border border-[#EAE3D2] animate-pulse" />
      </div>
    );
  }

  // Error State with Retry
  if (error && !stats) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center p-8 bg-white rounded-2xl border border-[#EAE3D2] shadow-xs text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-extrabold text-[#123F30]">
          {isMarathi ? 'डॅशबोर्ड माहिती उपलब्ध नाही' : 'Dashboard Data Unavailable'}
        </h3>
        <p className="text-xs text-stone-500 max-w-md">{error}</p>
        <button
          type="button"
          onClick={() => loadDashboardData(true, attendanceRange)}
          className="px-5 py-2.5 bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer min-h-[44px]"
        >
          {isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-sans pb-2 sm:pb-6">
      {reminderToast && (
        <div className="fixed top-5 right-5 z-50 bg-[#205D48] text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 text-xs sm:text-sm font-bold border border-emerald-400/40">
          <CheckCircle2 className="w-5 h-5 text-[#FFC94A]" />
          <span>{reminderToast}</span>
        </div>
      )}

      {/* Section 3: Compact SaaS Welcome Banner */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black text-[#123F30] tracking-tight leading-tight">
              {isMarathi
                ? `नमस्कार, ${user?.name || 'ॲडमिन'}! 👋`
                : `Hello, ${user?.name || 'Admin'}! 👋`}
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#F0F6F2] text-[#205D48] border border-[#DDF1E7]">
              {isMarathi ? 'बारामती मेसवाला' : 'Baramati MessWala'}
            </span>
          </div>
          <p className="text-xs sm:text-sm font-bold text-[#205D48]">
            {isMarathi ? 'तुमच्या मेस व्यवसायाचा आजचा संपूर्ण आढावा' : "Today's complete overview of your mess business"}
          </p>
          <p className="text-[11px] font-semibold text-stone-500">
            {getISTHeaderDate(isMarathi)} (IST)
          </p>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => loadDashboardData(true, attendanceRange)}
            disabled={refreshing}
            className="shrink-0 p-2 sm:px-3 bg-[#FAF6ED] hover:bg-[#F5EFE6] text-[#123F30] rounded-xl border border-[#EAE3D2] transition-colors disabled:opacity-50 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 text-xs font-extrabold"
            title={isMarathi ? 'डेटा रिफ्रेश करा' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#205D48]' : ''}`} />
            <span className="hidden sm:inline">{isMarathi ? 'रिफ्रेश' : 'Refresh'}</span>
          </button>

          <Link
            to="/admin/customers?action=new"
            className="flex-1 lg:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-[#205D48] hover:bg-[#123F30] text-white text-[11px] min-[360px]:text-xs sm:text-sm font-extrabold rounded-xl shadow-xs transition-colors whitespace-nowrap min-h-[44px]"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>{isMarathi ? '+ नवीन ग्राहक' : '+ New Customer'}</span>
          </Link>

          <Link
            to="/admin/qr-scanner"
            className="flex-1 lg:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-[#FFC94A] hover:bg-[#f7bd33] text-[#123F30] text-[11px] min-[360px]:text-xs sm:text-sm font-extrabold rounded-xl shadow-2xs transition-colors whitespace-nowrap min-h-[44px]"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>{isMarathi ? 'QR स्कॅनर' : 'QR Scanner'}</span>
          </Link>
        </div>
      </div>

      {/* Section 4: 4 Business KPI Cards */}
      <BusinessKpiCards
        kpis={kpis}
        outstandingCount={outstandingList.length}
        isMarathi={isMarathi}
      />

      {/* Section 5: 6 Quick Actions */}
      <QuickActionsGrid isMarathi={isMarathi} />

      {/* Section 6: Business Attention ("आज लक्ष देण्याची गरज") */}
      <BusinessAttentionSection alertsList={attentionAlertsList} isMarathi={isMarathi} />

      {/* Section 7: Revenue Analytics */}
      <RevenueAnalyticsSection
        revenueFilter={revenueFilter}
        setRevenueFilter={setRevenueFilter}
        customStart={customStart}
        setCustomStart={setCustomStart}
        customEnd={customEnd}
        setCustomEnd={setCustomEnd}
        dailyRevenueData={dailyRevenueData}
        collectedInRange={collectedInRange}
        monthlyCollected={kpis?.monthlyCollection || kpis?.monthlyRevenue || 0}
        pendingAmount={kpis?.pendingPayments || 0}
        revenueTrendData={revenueTrendData}
        paymentDistribution={paymentDistribution}
        isMarathi={isMarathi}
      />

      {/* Section 8: Attendance Overview + Today's Menu */}
      <AttendanceAndMenuSection
        kpis={kpis}
        attendanceRange={attendanceRange}
        setAttendanceRange={setAttendanceRange}
        attendanceTrendData={attendanceTrendData}
        lunchItems={lunchItems}
        dinnerItems={dinnerItems}
        isMarathi={isMarathi}
      />

      {/* Section 9: Customer Overview (Search, Filter, Table/Cards) */}
      <CustomerOverviewSection
        customers={filteredCustomers}
        customerSearch={customerSearch}
        setCustomerSearch={setCustomerSearch}
        customerFilter={customerFilter}
        setCustomerFilter={setCustomerFilter}
        balanceByCustomerId={balanceByCustomerId}
        isMarathi={isMarathi}
      />

      {/* Sections 10 & 11: Subscription Overview + IST Activity Timeline */}
      <SubscriptionsAndActivitiesRow
        subscriptionStats={subscriptionStats}
        recentRenewals={recentRenewals}
        timelineEvents={timelineEvents}
        isMarathi={isMarathi}
      />

      {/* Preserved Outstanding Customer Actions Table & Quick Payment Recording */}
      <OutstandingInvoicesSection
        outstandingList={outstandingList}
        reminderSending={reminderSending}
        handleSendReminderToAll={handleSendReminderToAll}
        handleSendCustomerWhatsApp={handleSendCustomerWhatsApp}
        handleOpenPaymentModal={handleOpenPaymentModal}
        isMarathi={isMarathi}
      />

      {/* Record Payment Modal */}
      {paymentModalOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-[#EAE3D2] shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#F5EFE6]">
              <div>
                <h3 className="text-base font-extrabold text-[#123F30]">
                  {isMarathi ? 'पेमेंट नोंदणी (Record Payment)' : 'Record Payment'}
                </h3>
                <p className="text-xs text-stone-500 font-semibold">
                  {selectedCustomer.customerName} ({selectedCustomer.customerCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {paymentSuccessMsg ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle2 className="w-12 h-12 text-[#205D48] mx-auto" />
                <h4 className="font-extrabold text-[#205D48] text-sm">{paymentSuccessMsg}</h4>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] flex justify-between items-center text-xs">
                  <span className="text-stone-600 font-semibold">
                    {isMarathi ? 'एकूण थकीत रक्कम:' : 'Total Due:'}
                  </span>
                  <span className="text-[#9A3412] font-black text-sm">
                    {formatCurrencyIN(selectedCustomer.balanceDue)}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isMarathi ? 'जमा रक्कम (₹) *' : 'Amount Received (₹) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={selectedCustomer.balanceDue}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE3D2] focus:border-[#205D48] text-sm font-bold text-[#123F30] outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isMarathi ? 'पेमेंट पद्धत *' : 'Payment Method *'}
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE3D2] focus:border-[#205D48] text-xs font-semibold text-[#123F30] outline-hidden bg-white"
                  >
                    <option value="UPI">UPI (Google Pay / PhonePe / Paytm)</option>
                    <option value="CASH">{isMarathi ? 'रोख रक्कम (Cash)' : 'Cash'}</option>
                    <option value="BANK_TRANSFER">{isMarathi ? 'बँक ट्रान्सफर' : 'Bank Transfer'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isMarathi ? 'व्यवहार क्रमांक / संदर्भ (पर्यायी)' : 'Reference / UTR (Optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder={isMarathi ? 'उदा. UPI-12345678' : 'e.g. UPI-12345678'}
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE3D2] focus:border-[#205D48] text-xs text-[#123F30] outline-hidden"
                  />
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setPaymentModalOpen(false)}
                    className="flex-1 py-2.5 px-4 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-extrabold rounded-xl cursor-pointer min-h-[44px]"
                  >
                    {isMarathi ? 'रद्द करा' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={paymentSubmitting}
                    className="flex-1 py-2.5 px-4 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl shadow-xs disabled:opacity-50 cursor-pointer min-h-[44px]"
                  >
                    {paymentSubmitting
                      ? isMarathi ? 'नोंदवत आहे...' : 'Saving...'
                      : isMarathi ? 'पेमेंट जमा करा' : 'Record Payment'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
