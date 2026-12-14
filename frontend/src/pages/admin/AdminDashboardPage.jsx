import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  UtensilsCrossed,
  Users,
  Wallet,
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Search,
  CreditCard,
  X,
  Phone,
  ArrowUpRight,
  RefreshCw,
  QrCode,
  UserPlus,
  ShieldCheck,
  Sparkles,
  Database,
  Utensils,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrencyIN } from '../../components/admin/DashboardSections';
import {
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  ColdStartBanner,
} from '../../components/common/StatePrimitives';
import { PullToRefresh, formatLastUpdatedIST } from '../../components/common/PullToRefresh';
import { FloatingScanCta } from '../../components/common/FloatingScanCta';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

const getTodayISTStr = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getDateISTStr = (dateInput) =>
  new Date(dateInput).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const AdminDashboardPage = () => {
  const { user } = useAuth();
  const { t, isMarathi } = useLanguage();

  const [stats, setStats] = useState(null);
  const [rationData, setRationData] = useState(null);
  const [customersList, setCustomersList] = useState([]);
  const [subscriptionsList, setSubscriptionsList] = useState([]);
  const [paymentsList, setPaymentsList] = useState([]);
  const [mealRequestsList, setMealRequestsList] = useState([]);
  const [todayAttendanceIds, setTodayAttendanceIds] = useState(new Set());
  const [dailySummary, setDailySummary] = useState(null);
  const [backupStatus, setBackupStatus] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const requestInFlightRef = useRef(false);
  const hasStatsRef = useRef(false);

  // Customer List Filters
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerFilter, setCustomerFilter] = useState('ALL'); // ALL | OVERDUE | EXPIRING | ABSENT_TODAY

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);

  const loadDashboardData = useCallback(
    async (isManualRefresh = false) => {
      if (requestInFlightRef.current) return;
      requestInFlightRef.current = true;

      if (isManualRefresh) setRefreshing(true);
      else if (!hasStatsRef.current) setLoading(true);
      setError(null);

      try {
        const todayStr = getTodayISTStr();
        const [statsRes, rationRes, custRes, subRes, payRes, mealReqRes, attRes, summaryRes, backupRes] = await Promise.all([
          api.get('/admin/dashboard-stats', { params: { attendanceRange: '7d' } }),
          api.get('/admin/ration-planner').catch(() => null),
          api.get('/customers', { params: { page: 1, limit: 100 } }).catch(() => ({ data: { customers: [] } })),
          api.get('/subscriptions', { params: { page: 1, limit: 100 } }).catch(() => ({ data: { subscriptions: [] } })),
          api.get('/payments', { params: { page: 1, limit: 100 } }).catch(() => ({ data: { payments: [] } })),
          api.get('/extra-meals/requests', { params: { page: 1, limit: 20 } }).catch(() => ({ data: { requests: [] } })),
          api.get('/attendance', { params: { date: todayStr, limit: 200 } }).catch(() => ({ data: { records: [] } })),
          api.get('/admin/daily-summary').catch(() => null),
          api.get('/admin/backup-status').catch(() => null),
        ]);

        if (statsRes?.data) {
          setStats(statsRes.data);
          hasStatsRef.current = true;
        }
        if (rationRes?.data) setRationData(rationRes.data);
        if (summaryRes?.data) setDailySummary(summaryRes.data);
        if (backupRes?.data) setBackupStatus(backupRes.data);
        setCustomersList(custRes?.data?.customers || []);
        setSubscriptionsList(subRes?.data?.subscriptions || []);
        setPaymentsList(payRes?.data?.payments || []);
        setMealRequestsList(mealReqRes?.data?.requests || []);

        const attRecords = attRes?.data?.records || attRes?.data?.attendance || [];
        const presentSet = new Set();
        attRecords.forEach((r) => {
          const cid = r.customerId || r.customer?.id;
          if (cid) presentSet.add(cid);
        });
        setTodayAttendanceIds(presentSet);
        setLastUpdated(new Date());
      } catch (err) {
        setError(
          err?.message ||
            (isMarathi ? 'डॅशबोर्ड डेटा लोड करताना समस्या आली.' : 'Failed to load admin dashboard data.')
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        requestInFlightRef.current = false;
      }
    },
    [isMarathi]
  );

  useEffect(() => {
    loadDashboardData(false);
  }, [loadDashboardData]);

  const { isLive } = useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback((evt) => {
      if (evt?.event === 'ATTENDANCE_RECORDED' && evt.customerId) {
        setTodayAttendanceIds((prev) => {
          const next = new Set(prev);
          next.add(evt.customerId);
          return next;
        });
      }
      loadDashboardData(false);
    }, [loadDashboardData]),
    onPaymentEvent: useCallback(() => {
      loadDashboardData(false);
    }, [loadDashboardData]),
    onReconnect: useCallback(() => {
      loadDashboardData(false);
    }, [loadDashboardData]),
  });

  const kpis = stats?.kpis || {};
  const alerts = stats?.alerts || {};
  const outstandingList = useMemo(() => stats?.outstandingCustomers || [], [stats]);

  const balanceByCustomerId = useMemo(() => {
    const map = new Map();
    outstandingList.forEach((o) => {
      if (o.customerId) {
        map.set(o.customerId, (map.get(o.customerId) || 0) + Number(o.balanceDue || 0));
      }
    });
    return map;
  }, [outstandingList]);

  const expiringCustomerIds = useMemo(() => {
    const nowMs = Date.now();
    const in7DaysMs = nowMs + 7 * 86400000;
    const set = new Set();
    subscriptionsList.forEach((s) => {
      if (s.status === 'ACTIVE' && s.endDate) {
        const endMs = new Date(s.endDate).getTime();
        if (endMs >= nowMs && endMs <= in7DaysMs && s.customerId) {
          set.add(s.customerId);
        }
      }
    });
    return set;
  }, [subscriptionsList]);

  // Top 3 Urgent Prioritized Actions ("आज काय करायचे")
  const priorityActions = useMemo(() => {
    const items = [];
    const pendingApprovals = Number(alerts?.pendingApprovals?.count || 0);
    const pendingPaymentsCount = paymentsList.filter((p) => p.status === 'PENDING').length;
    const pendingDuesAmt = Number(kpis?.pendingPayments || 0);
    const expiringCount = Number(kpis?.expiringSubscriptions || 0);
    const pendingMealReqs = mealRequestsList.filter((r) => r.status === 'PENDING').length;
    const openComplaints = Number(stats?.activities?.pendingComplaints?.length || 0);

    if (pendingApprovals > 0) {
      items.push({
        id: 'approvals',
        severity: 'urgent',
        title: isMarathi
          ? `${pendingApprovals} नवीन ग्राहक मंजुरी प्रलंबित`
          : `${pendingApprovals} Pending Customer Approvals`,
        subtitle: isMarathi
          ? 'ग्राहकांचे खाते तपासून सक्रिय करा.'
          : 'Review and approve waiting customer registrations.',
        to: '/admin/customer-verification',
        cta: isMarathi ? 'तपासा' : 'Review',
      });
    }

    if (pendingPaymentsCount > 0) {
      items.push({
        id: 'verify-payments',
        severity: 'urgent',
        title: isMarathi
          ? `${pendingPaymentsCount} UPI पेमेंट पडताळणी बाकी`
          : `${pendingPaymentsCount} Payments Awaiting Verification`,
        subtitle: isMarathi
          ? 'ग्राहकांनी पाठवलेले पेमेंट तपासून मंजूर करा.'
          : 'Confirm UPI references and update customer balances.',
        to: '/admin/payment-management',
        cta: isMarathi ? 'पडताळा' : 'Verify',
      });
    }

    if (pendingDuesAmt > 0) {
      items.push({
        id: 'pending-dues',
        severity: 'attention',
        title: isMarathi
          ? `${formatCurrencyIN(pendingDuesAmt)} एकूण थकबाकी`
          : `${formatCurrencyIN(pendingDuesAmt)} Outstanding Dues`,
        subtitle: isMarathi
          ? `${outstandingList.length} ग्राहकांची बिले बाकी आहेत.`
          : `${outstandingList.length} customers have pending balances.`,
        to: '/admin/payment-management',
        cta: isMarathi ? 'वसूली' : 'Collect',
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
          ? 'नूतनीकरणासाठी ग्राहकांना कळवा.'
          : 'Remind customers to renew before expiry.',
        to: '/admin/subscriptions',
        cta: isMarathi ? 'पहा' : 'Renew',
      });
    }

    if (pendingMealReqs > 0) {
      items.push({
        id: 'meal-requests',
        severity: 'attention',
        title: isMarathi
          ? `${pendingMealReqs} अतिरिक्त / सुट्टी विनंत्या`
          : `${pendingMealReqs} Skip / Extra Meal Requests`,
        subtitle: isMarathi
          ? 'आजच्या स्वयंपाकापूर्वी विनंत्या तपासा.'
          : 'Approve or reject meal requests before service.',
        to: '/admin/extra-meals',
        cta: isMarathi ? 'पहा' : 'Open',
      });
    }

    if (openComplaints > 0) {
      items.push({
        id: 'complaints',
        severity: 'attention',
        title: isMarathi
          ? `${openComplaints} तक्रारी अनुत्तरित`
          : `${openComplaints} Unresolved Complaints`,
        subtitle: isMarathi
          ? 'ग्राहकांच्या तक्रारींचे निवारण करा.'
          : 'Respond to open customer feedback.',
        to: '/admin/feedback',
        cta: isMarathi ? 'तपासा' : 'Resolve',
      });
    }

    return items.slice(0, 3);
  }, [alerts, paymentsList, kpis, mealRequestsList, stats, outstandingList, isMarathi]);

  // Single Revenue Card numbers (Collected This Month & Pending)
  const monthlyRevenue = useMemo(() => {
    if (kpis?.monthlyRevenue !== undefined && kpis?.monthlyRevenue !== null) {
      return Number(kpis.monthlyRevenue);
    }
    const todayStr = getTodayISTStr();
    const monthPrefix = todayStr.slice(0, 7);
    return paymentsList
      .filter((p) => p.status === 'VERIFIED' && getDateISTStr(p.createdAt).startsWith(monthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  }, [kpis, paymentsList]);

  const totalPendingAmount = Number(kpis?.pendingPayments || 0);
  const pendingVerificationsCount = paymentsList.filter((p) => p.status === 'PENDING').length;
  const pendingApprovalsCount = Number(alerts?.pendingApprovals || 0);
  const totalRevenuePool = monthlyRevenue + totalPendingAmount;
  const collectionPercent = totalRevenuePool > 0 ? Math.min(100, Math.round((monthlyRevenue / totalRevenuePool) * 100)) : 100;

  // Filtered Customer List
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customersList
      .filter((c) => {
        if (customerFilter === 'OVERDUE') {
          const due = balanceByCustomerId.get(c.id) || Number(c.pendingAmount || 0);
          if (due <= 0) return false;
        } else if (customerFilter === 'EXPIRING') {
          if (!expiringCustomerIds.has(c.id)) return false;
        } else if (customerFilter === 'ABSENT_TODAY') {
          if (!['ACTIVE', 'APPROVED'].includes(c.status)) return false;
          if (todayAttendanceIds.has(c.id)) return false;
        }

        if (!q) return true;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.customerCode || '').toLowerCase().includes(q) ||
          (c.phone || '').includes(q)
        );
      })
      .slice(0, 12);
  }, [customersList, customerFilter, customerSearch, balanceByCustomerId, expiringCustomerIds, todayAttendanceIds]);

  const handleOpenPaymentModal = (cust) => {
    const due = balanceByCustomerId.get(cust.id) || Number(cust.pendingAmount || 0);
    setSelectedCustomer(cust);
    setPaymentAmount(due > 0 ? String(due) : '');
    setPaymentMethod('UPI');
    setPaymentRef('');
    setPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCustomer || !Number(paymentAmount)) return;
    setPaymentSubmitting(true);
    try {
      await api.post('/payments', {
        customerId: selectedCustomer.id,
        amount: Number(paymentAmount),
        paymentMethod,
        transactionId: paymentRef.trim() || `MANUAL-${Date.now()}`,
        status: 'VERIFIED',
      });
      toast.success(
        isMarathi ? 'पेमेंट यशस्वीरीत्या नोंदवले!' : 'Payment recorded successfully!'
      );
      setPaymentModalOpen(false);
      loadDashboardData(true);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'पेमेंट नोंदवता आले नाही.' : 'Failed to record payment.')
      );
    } finally {
      setPaymentSubmitting(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => loadDashboardData(true)} />
        <DashboardSkeleton variant="admin" />
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="space-y-4">
        <ColdStartBanner onManualRetry={() => loadDashboardData(true)} />
        <ErrorState
          description={error}
          onRetry={() => loadDashboardData(true)}
          retrying={refreshing}
        />
      </div>
    );
  }

  const todayStr = getTodayISTStr();
  const servedToday = Number(kpis.todayAttendance || 0);
  const expectedToday = rationData?.totalDayMeals != null ? Number(rationData.totalDayMeals) : null;
  const hasMealSplit = kpis.todayLunch !== undefined && kpis.todayDinner !== undefined;
  const pendingCustomersCount = Number(kpis.pendingCustomersCount ?? outstandingList.length ?? 0);
  const totalCustomersCount = kpis.totalCustomers != null ? Number(kpis.totalCustomers) : null;

  const kpiCards = [
    {
      label: t('admin.kpis.todayMealsServed'),
      value: String(servedToday),
      context:
        expectedToday !== null
          ? isMarathi
            ? `${expectedToday} पैकी ${servedToday}`
            : `${servedToday} of ${expectedToday} expected`
          : null,
      subContext: hasMealSplit
        ? isMarathi
          ? `दुपार: ${Number(kpis.todayLunch || 0)} • रात्र: ${Number(kpis.todayDinner || 0)}`
          : `Lunch: ${Number(kpis.todayLunch || 0)} • Dinner: ${Number(kpis.todayDinner || 0)}`
        : null,
      contextTone: 'text-[#758179]',
      icon: UtensilsCrossed,
      tone: 'bg-[#205D48] text-white',
      to: `/admin/attendance?date=${todayStr}`,
    },
    {
      label: t('admin.kpis.activeCustomers'),
      value: String(Number(kpis.activeCustomers || 0)),
      context:
        totalCustomersCount !== null
          ? isMarathi
            ? `एकूण ${totalCustomersCount} पैकी`
            : `of ${totalCustomersCount} total`
          : null,
      subContext: null,
      contextTone: 'text-[#758179]',
      icon: Users,
      tone: 'bg-[#FAF6ED] text-[#205D48]',
      to: '/admin/customers',
    },
    {
      label: t('admin.kpis.totalPendingAmount'),
      value: formatCurrencyIN(totalPendingAmount),
      context:
        pendingCustomersCount > 0
          ? isMarathi
            ? `${pendingCustomersCount} ग्राहकांकडून`
            : `from ${pendingCustomersCount} customers`
          : isMarathi
          ? 'थकबाकी नाही'
          : 'No pending dues',
      subContext: null,
      contextTone: pendingCustomersCount > 0 ? 'text-[#D94A43]' : 'text-[#21865B]',
      icon: Wallet,
      tone: totalPendingAmount > 0 ? 'bg-[#D94A43]/12 text-[#D94A43]' : 'bg-[#21865B]/12 text-[#21865B]',
      to: '/admin/customers?paymentStatus=UNPAID',
    },
    {
      label: t('admin.kpis.expiringSubscriptions'),
      value: String(Number(kpis.expiringSubscriptions || 0)),
      context: isMarathi ? 'पुढील ७ दिवसांत' : 'within 7 days',
      subContext: null,
      contextTone: Number(kpis.expiringSubscriptions || 0) > 0 ? 'text-[#9A630E]' : 'text-[#758179]',
      icon: CalendarClock,
      tone: 'bg-[#E8A33A]/15 text-[#9A630E]',
      to: '/admin/subscriptions?expiringSoon=true',
    },
  ];

  const filterTabs = [
    { id: 'ALL', label: t('admin.customers.filterAll') },
    { id: 'OVERDUE', label: t('admin.customers.filterOverdue') },
    { id: 'EXPIRING', label: t('admin.customers.filterExpiring') },
    { id: 'ABSENT_TODAY', label: t('admin.customers.filterAbsentToday') },
  ];

  return (
    <PullToRefresh onRefresh={() => loadDashboardData(true)} refreshing={refreshing}>
      <div className="space-y-4 sm:space-y-6 pb-24 lg:pb-8">
        <ColdStartBanner onManualRetry={() => loadDashboardData(true)} />

        {/* 1. Friendly Hero Header with Clear Actions */}
        <section className="rounded-3xl bg-gradient-to-br from-[#123F30] via-[#1B523F] to-[#205D48] text-white p-4 sm:p-6 shadow-md border border-[#205D48]/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[#FFC94A] text-[11px] font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isMarathi ? 'बारामती मेसवाला • दैनंदिन आढावा' : 'Baramati MessWala • Daily Overview'}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                {isMarathi
                  ? `नमस्कार, ${user?.name?.split(' ')[0] || 'मालक'}!`
                  : `Hello, ${user?.name?.split(' ')[0] || 'Admin'}!`}
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/85">
                {isMarathi
                  ? 'आजची जेवणे, पेमेंट आणि ग्राहकांची माहिती एकाच ठिकाणी पहा.'
                  : "Track today's meals, payments, and customers in one simple place."}
                {' · '}
                {t('common.lastUpdated', {
                  time: formatLastUpdatedIST(lastUpdated, isMarathi ? 'mr' : 'en'),
                })}
                {' · '}
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isLive ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'bg-amber-500/20 text-amber-200'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-300 animate-pulse' : 'bg-amber-300'}`} />
                  {isLive ? (isMarathi ? 'थेट सिंक' : 'Live') : (isMarathi ? 'कनेक्ट होत आहे' : 'Connecting')}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/admin/qr-scanner"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FFC94A] hover:bg-[#f7be34] text-[#123F30] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span>{isMarathi ? 'QR स्कॅन करा' : 'Scan QR'}</span>
              </Link>
              <Link
                to="/admin/customers"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isMarathi ? 'ग्राहक' : 'Customers'}</span>
              </Link>
              <button
                type="button"
                onClick={() => loadDashboardData(true)}
                disabled={refreshing}
                aria-label="Refresh dashboard"
                title={t('common.refresh')}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </section>

        {/* 2. Quick Actions Strip — Clear One-Tap Navigation */}
        <section aria-label="Quick actions" className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <Link
            to="/admin/qr-scanner"
            className="rounded-2xl bg-white border border-stone-200/90 hover:border-[#205D48] p-3.5 flex items-center gap-3 shadow-xs transition-all group"
          >
            <span className="w-10 h-10 rounded-xl bg-[#205D48]/10 text-[#205D48] flex items-center justify-center shrink-0 group-hover:bg-[#205D48] group-hover:text-white transition-colors">
              <QrCode className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#24352D] truncate">
                {isMarathi ? 'हजेरी स्कॅन' : 'Scan Attendance'}
              </p>
              <p className="text-[11px] text-[#758179] truncate">
                {isMarathi ? 'दुपार / रात्र जेवण' : 'Lunch / Dinner'}
              </p>
            </div>
          </Link>

          <Link
            to="/admin/payment-management"
            className="rounded-2xl bg-white border border-stone-200/90 hover:border-[#205D48] p-3.5 flex items-center gap-3 shadow-xs transition-all group relative"
          >
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-800 flex items-center justify-center shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <CreditCard className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#24352D] truncate">
                {isMarathi ? 'पेमेंट तपासा' : 'Verify Payments'}
              </p>
              <p className="text-[11px] text-[#758179] truncate">
                {pendingVerificationsCount > 0
                  ? isMarathi
                    ? `${pendingVerificationsCount} प्रलंबित`
                    : `${pendingVerificationsCount} pending`
                  : isMarathi
                  ? 'सर्व तपासलेले'
                  : 'All caught up'}
              </p>
            </div>
          </Link>

          <Link
            to="/admin/customer-verification"
            className="rounded-2xl bg-white border border-stone-200/90 hover:border-[#205D48] p-3.5 flex items-center gap-3 shadow-xs transition-all group"
          >
            <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[#205D48] flex items-center justify-center shrink-0 group-hover:bg-[#205D48] group-hover:text-white transition-colors">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#24352D] truncate">
                {isMarathi ? 'ग्राहक मंजुरी' : 'Approve Users'}
              </p>
              <p className="text-[11px] text-[#758179] truncate">
                {pendingApprovalsCount > 0
                  ? isMarathi
                    ? `${pendingApprovalsCount} नवीन अर्ज`
                    : `${pendingApprovalsCount} waiting`
                  : isMarathi
                  ? 'कोणताही अर्ज नाही'
                  : 'None waiting'}
              </p>
            </div>
          </Link>

          <Link
            to="/admin/menu"
            className="rounded-2xl bg-white border border-stone-200/90 hover:border-[#205D48] p-3.5 flex items-center gap-3 shadow-xs transition-all group"
          >
            <span className="w-10 h-10 rounded-xl bg-[#FAF6ED] text-[#9A630E] border border-[#EAE3D2] flex items-center justify-center shrink-0 group-hover:bg-[#E8A33A] group-hover:text-white transition-colors">
              <UtensilsCrossed className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#24352D] truncate">
                {isMarathi ? 'आजचा मेनू' : "Today's Menu"}
              </p>
              <p className="text-[11px] text-[#758179] truncate">
                {expectedToday !== null
                  ? isMarathi
                    ? `अपेक्षित: ${expectedToday} जेवणे`
                    : `Target: ${expectedToday} meals`
                  : isMarathi
                  ? 'मेनू अपडेट करा'
                  : 'Update daily items'}
              </p>
            </div>
          </Link>
        </section>

        {/* 3. Key Business Metrics (2x2 Mobile / 4-col Desktop) */}
        <section
          aria-label="Key business metrics"
          className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5"
        >
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                to={card.to}
                aria-label={`${card.label}: ${card.value}`}
                className="rounded-2xl bg-white border border-stone-200/80 p-3.5 sm:p-4 min-h-[104px] shadow-xs hover:border-[#205D48]/60 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#205D48] transition-all flex flex-col justify-between gap-2 group"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] sm:text-xs font-bold text-[#758179] leading-tight line-clamp-1">
                    {card.label}
                  </span>
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.tone}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-2xl sm:text-3xl font-extrabold text-[#24352D] tracking-tight leading-none">
                    {card.value}
                  </span>
                  <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-[#205D48] shrink-0 transition-colors" />
                </div>
                {(card.context || card.subContext) && (
                  <div className="space-y-0.5 pt-0.5">
                    {card.context && (
                      <p className={`text-[11px] font-bold leading-tight truncate ${card.contextTone}`}>
                        {card.context}
                      </p>
                    )}
                    {card.subContext && (
                      <p className="text-[11px] font-medium text-[#758179] leading-tight truncate">
                        {card.subContext}
                      </p>
                    )}
                  </div>
                )}
              </Link>
            );
          })}
        </section>

        {/* 4. "आज काय करायचे" (Priority Actions) + Monthly Collection Card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Today's Priorities (2 cols on desktop) */}
          <section className="lg:col-span-2 rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#24352D]">{t('admin.priorities.title')}</h2>
                <p className="text-xs text-[#758179]">{t('admin.priorities.subtitle')}</p>
              </div>
              <Link
                to="/admin/notifications"
                className="text-xs font-bold text-[#205D48] hover:underline inline-flex items-center gap-1"
              >
                <span>{t('common.viewAll')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {priorityActions.length > 0 ? (
              <div className="space-y-2.5">
                {priorityActions.map((item) => (
                  <Link
                    key={item.id}
                    to={item.to}
                    className="rounded-xl bg-[#FAF6ED]/80 hover:bg-[#FAF6ED] border border-stone-200/70 p-3.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          item.severity === 'urgent'
                            ? 'bg-[#D94A43]/15 text-[#D94A43]'
                            : 'bg-[#E8A33A]/20 text-[#9A630E]'
                        }`}
                      >
                        <AlertCircle className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#24352D] truncate">{item.title}</p>
                        <p className="text-xs text-[#758179] mt-0.5 line-clamp-1">{item.subtitle}</p>
                      </div>
                    </div>
                    <span className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#205D48] text-white text-xs font-bold shrink-0 inline-flex items-center gap-1">
                      <span>{item.cta}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CheckCircle2}
                title={t('admin.priorities.allClearTitle')}
                description={t('admin.priorities.allClearDesc')}
                className="p-5"
              />
            )}
          </section>

          {/* Monthly Cashflow Summary Card with Progress Bar */}
          <section className="rounded-2xl bg-gradient-to-br from-[#205D48] to-[#123F30] text-white p-5 shadow-md flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-[#FAF6ED]">{t('admin.revenue.title')}</span>
              <Link
                to="/admin/reports"
                className="text-xs font-bold text-[#FFC94A] hover:underline inline-flex items-center gap-1"
              >
                <span>{t('admin.revenue.viewDetails')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-white/10 border border-white/15 p-3.5">
                <p className="text-xs font-semibold text-[#FAF6ED]/80">
                  {t('admin.revenue.collectedThisMonth')}
                </p>
                <p className="text-2xl font-extrabold text-white mt-0.5">
                  {formatCurrencyIN(monthlyRevenue)}
                </p>
              </div>

              <div className="rounded-xl bg-white/10 border border-white/15 p-3.5">
                <p className="text-xs font-semibold text-[#FAF6ED]/80">
                  {t('admin.revenue.pendingAmount')}
                </p>
                <p className="text-2xl font-extrabold text-[#FFC94A] mt-0.5">
                  {formatCurrencyIN(totalPendingAmount)}
                </p>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-100/90">
                  <span>{isMarathi ? 'वसुली प्रमाण' : 'Collection Rate'}</span>
                  <span>{collectionPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FFC94A] transition-all duration-500"
                    style={{ width: `${collectionPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Today's Operations Summary & Backup Health */}
        {dailySummary && (
          <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#205D48]/10 text-[#205D48] flex items-center justify-center">
                  <Utensils className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#24352D]">
                    {isMarathi ? "आजचा दैनंदिन सारांश (Today's Summary)" : "Today's Summary"}
                  </h2>
                  <p className="text-[11px] text-[#758179] font-semibold">
                    {dailySummary.date} • {isMarathi ? 'रात्री ९:३० वाजता मालक सारांश' : 'Nightly 21:30 IST Digest'}
                  </p>
                </div>
              </div>

              {backupStatus && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] text-[11px] font-bold text-[#24352D]">
                  <Database className="w-3.5 h-3.5 text-[#205D48]" />
                  <span>
                    {isMarathi ? 'बॅकअप:' : 'Backup:'}{' '}
                    <strong className={backupStatus.lastResult === 'FAILED' ? 'text-rose-700' : 'text-emerald-700'}>
                      {backupStatus.lastResult}
                    </strong>
                    {backupStatus.lastSizeBytes > 0 && ` (${Math.max(1, Math.round(backupStatus.lastSizeBytes / 1024))} KB)`}
                    {` • ${backupStatus.validLocalFiles || 0}/${backupStatus.retentionLimit || 14}`}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{isMarathi ? 'दुपार / रात्र जेवण' : 'Lunch / Dinner'}</div>
                <div className="font-black text-sm text-[#24352D] mt-0.5">
                  L: {dailySummary.mealsToday?.lunch?.served}/{dailySummary.mealsToday?.lunch?.expected} • D: {dailySummary.mealsToday?.dinner?.served}/{dailySummary.mealsToday?.dinner?.expected}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{isMarathi ? 'आजची जमा (रोख / UPI)' : "Today's Collection"}</div>
                <div className="font-black text-sm text-[#205D48] mt-0.5">
                  {formatCurrencyIN(dailySummary.collectionsToday?.total || 0)}
                </div>
                <div className="text-[10px] text-[#758179] font-semibold">
                  Cash {formatCurrencyIN(dailySummary.collectionsToday?.cash || 0)} • UPI {formatCurrencyIN((dailySummary.collectionsToday?.upi || 0) + (dailySummary.collectionsToday?.bankTransferOrOnline || 0))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{isMarathi ? 'थकबाकीदार' : 'Outstanding Dues'}</div>
                <div className="font-black text-sm text-[#D94A43] mt-0.5">
                  {formatCurrencyIN(dailySummary.dues?.totalOutstanding || 0)}
                </div>
                <div className="text-[10px] text-[#758179] font-semibold">
                  {dailySummary.dues?.overdueCustomersCount || 0} {isMarathi ? 'थकबाकीदार ग्राहक' : 'overdue customers'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{isMarathi ? '३ दिवसांत संपणारे / नवीन' : 'Expiring ≤3d / New'}</div>
                <div className="font-black text-sm text-[#24352D] mt-0.5">
                  {dailySummary.subscriptions?.expiringWithin3Days || 0} {isMarathi ? 'संपणारे' : 'expiring'}
                </div>
                <div className="text-[10px] text-[#758179] font-semibold">
                  {dailySummary.registrations?.newToday || 0} {isMarathi ? 'नवीन' : 'new'} • {dailySummary.registrations?.pendingApprovalTotal || 0} {isMarathi ? 'मंजुरी बाकी' : 'pending'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{isMarathi ? 'उद्याचा अंदाज (स्वयंपाक)' : 'Tomorrow Cook Est.'}</div>
                <div className="font-black text-sm text-[#205D48] mt-0.5">
                  L: {dailySummary.tomorrowCooking?.lunchEstimated || 0} • D: {dailySummary.tomorrowCooking?.dinnerEstimated || 0}
                </div>
                <div className="text-[10px] text-[#758179] font-semibold">
                  Atta {dailySummary.tomorrowCooking?.ingredients?.attaKg || 0}kg • Rice {dailySummary.tomorrowCooking?.ingredients?.riceKg || 0}kg
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 3. Redesigned Customer List Section */}
        <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#24352D]">{t('admin.customers.title')}</h2>
            <Link
              to="/admin/customers"
              className="text-xs font-bold text-[#205D48] hover:underline inline-flex items-center gap-1"
            >
              <span>{t('common.viewAll')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Sticky Search + Filter Bar */}
          <div className="sticky top-16 z-20 bg-white pt-1 pb-2 space-y-2.5 border-b border-stone-100">
            <div className="relative">
              <Search className="w-4 h-4 text-[#758179] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder={t('common.searchPlaceholder')}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F4F6F1] border border-stone-200 text-sm text-[#24352D] focus:outline-none focus:border-[#205D48] min-h-[44px]"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {filterTabs.map((tab) => {
                const active = customerFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCustomerFilter(tab.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#205D48] text-white'
                        : 'bg-[#FAF6ED] text-[#24352D] hover:bg-[#F4F6F1] border border-stone-200/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customer Rows */}
          {filteredCustomers.length > 0 ? (
            <div className="divide-y divide-stone-100">
              {filteredCustomers.map((cust) => {
                const due = balanceByCustomerId.get(cust.id) || Number(cust.pendingAmount || 0);
                const initials = (cust.name || 'C')
                  .split(' ')
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')
                  .toUpperCase();
                return (
                  <div
                    key={cust.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#F0F6F2] text-[#205D48] font-extrabold text-xs flex items-center justify-center shrink-0 border border-[#CCE6D8]">
                        {initials}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/admin/customers/${cust.id}`}
                            className="text-sm font-extrabold text-[#24352D] hover:text-[#205D48] truncate"
                          >
                            {cust.name}
                          </Link>
                          <span className="px-2 py-0.5 rounded-lg bg-[#F4F6F1] text-[#205D48] text-[11px] font-mono font-bold">
                            {cust.customerCode}
                          </span>
                          {expiringCustomerIds.has(cust.id) && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#E8A33A]/15 text-[#9A630E] text-[10px] font-bold">
                              {t('admin.customers.filterExpiring')}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#758179]">
                          {cust.phone && (
                            <a
                              href={`tel:${cust.phone}`}
                              className="inline-flex items-center gap-1 hover:text-[#205D48]"
                            >
                              <Phone className="w-3 h-3" />
                              {cust.phone}
                            </a>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              due > 0
                                ? 'bg-[#D94A43]/10 text-[#D94A43]'
                                : 'bg-emerald-50 text-[#21865B]'
                            }`}
                          >
                            {due > 0
                              ? `${t('admin.customers.filterOverdue')}: ${formatCurrencyIN(due)}`
                              : isMarathi
                              ? 'बाकी नाही ✓'
                              : 'Paid ✓'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-13 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => handleOpenPaymentModal(cust)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>{t('admin.customers.recordPayment')}</span>
                      </button>
                      <Link
                        to={`/admin/customers/${cust.id}`}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#F4F6F1] hover:bg-stone-200/70 text-[#24352D] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <span>{t('common.details')}</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={Users}
              title={t('admin.customers.noMatching')}
              actionLabel={
                customerFilter !== 'ALL' || customerSearch ? t('admin.customers.clearFilters') : undefined
              }
              onAction={() => {
                setCustomerFilter('ALL');
                setCustomerSearch('');
              }}
            />
          )}
        </section>

        {/* Floating "Scan QR" CTA */}
        <FloatingScanCta to="/admin/qr-scanner" />

        {/* Record Payment Modal */}
        {paymentModalOpen && selectedCustomer && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handlePaymentSubmit}
              className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-[#24352D]">
                    {t('admin.customers.recordPayment')}
                  </h3>
                  <p className="text-xs text-[#758179]">{selectedCustomer.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F4F6F1] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#24352D] mb-1">
                  {isMarathi ? 'रक्कम (₹)' : 'Amount (₹)'}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F6F1] border border-stone-200 text-sm font-bold min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#24352D] mb-1">
                  {isMarathi ? 'पेमेंट पद्धत' : 'Method'}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F6F1] border border-stone-200 text-sm font-bold min-h-[44px]"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#24352D] mb-1">
                  {isMarathi ? 'संदर्भ क्रमांक (ऐच्छिक)' : 'Reference (Optional)'}
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="UTR / Receipt #"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F6F1] border border-stone-200 text-sm min-h-[44px]"
                />
              </div>

              <button
                type="submit"
                disabled={paymentSubmitting}
                className="w-full min-h-[44px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold cursor-pointer disabled:opacity-60"
              >
                {paymentSubmitting
                  ? isMarathi
                    ? 'जतन होत आहे...'
                    : 'Saving...'
                  : t('common.save')}
              </button>
            </form>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
};
