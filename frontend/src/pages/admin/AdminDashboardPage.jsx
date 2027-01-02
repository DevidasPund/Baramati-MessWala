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
  ChevronDown,
  ChevronUp,
  Search,
  CreditCard,
  X,
  Phone,
  ArrowUpRight,
  RefreshCw,
  QrCode,
  UserPlus,
  ShieldCheck,
  CalendarCheck,
  IndianRupee,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrencyIN } from '../../components/admin/DashboardSections';
import { OwnerRemindersSection } from '../../components/admin/OwnerRemindersSection';
import { AppInstallQrCard } from '../../components/admin/AppInstallQrCard';
import {
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  ColdStartBanner,
  DashboardUpdatingTag,
  CachedRefreshWarning,
} from '../../components/common/StatePrimitives';
import { readDashboardCache, writeDashboardCache } from '../../services/dashboardCache';
import {
  formatCurrencyOrUnavailable,
  formatCountOrUnavailable,
  computeCollectionRatePercent,
} from '../../utils/dashboardMetrics';
import { PullToRefresh, formatLastUpdatedIST } from '../../components/common/PullToRefresh';
import { FloatingScanCta } from '../../components/common/FloatingScanCta';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

const getTodayISTStr = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getDateISTStr = (dateInput) =>
  new Date(dateInput).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getISTHour = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === 'hour')?.value || 12);
};

const getActiveMealMetaIST = (isMarathi) => {
  const hour = getISTHour();
  if (hour >= 6 && hour < 11) {
    return {
      key: 'BREAKFAST',
      label: isMarathi ? 'नाश्ता' : 'Breakfast',
      timing: isMarathi ? 'सकाळी ७:३० – १०:००' : '7:30–10:00 AM',
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      key: 'LUNCH',
      label: isMarathi ? 'दुपारचे जेवण' : 'Lunch',
      timing: isMarathi ? 'दुपारी १२:०० – ३:००' : '12:00–3:00 PM',
    };
  }
  return {
    key: 'DINNER',
    label: isMarathi ? 'रात्रीचे जेवण' : 'Dinner',
    timing: isMarathi ? 'संध्याकाळी ७:३० – १०:३०' : '7:30–10:30 PM',
  };
};

const getGreetingIST = (isMarathi) => {
  const hour = getISTHour();
  if (hour >= 5 && hour < 12) return isMarathi ? 'सुप्रभात' : 'Good morning';
  if (hour >= 12 && hour < 17) return isMarathi ? 'शुभ दुपार' : 'Good afternoon';
  return isMarathi ? 'शुभ संध्याकाळ' : 'Good evening';
};

export const AdminDashboardPage = () => {
  const { user } = useAuth();
  const { t, isMarathi } = useLanguage();

  const initialCache = useMemo(
    () => readDashboardCache({ user, key: 'admin_dashboard' }),
    [user]
  );

  const [stats, setStats] = useState(() => initialCache?.data?.stats || null);
  const [customersList, setCustomersList] = useState(() => initialCache?.data?.customersList || []);
  const [subscriptionsList, setSubscriptionsList] = useState(() => initialCache?.data?.subscriptionsList || []);
  const [paymentsList, setPaymentsList] = useState(() => initialCache?.data?.paymentsList || []);
  const [mealRequestsList, setMealRequestsList] = useState(() => initialCache?.data?.mealRequestsList || []);
  const [todayAttendanceIds, setTodayAttendanceIds] = useState(
    () => new Set(initialCache?.data?.todayAttendanceIds || [])
  );

  const [loading, setLoading] = useState(() => !initialCache?.data?.stats);
  const [isUpdating, setIsUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(() =>
    initialCache?.savedAt ? new Date(initialCache.savedAt) : null
  );
  const requestInFlightRef = useRef(false);
  const hasStatsRef = useRef(Boolean(initialCache?.data?.stats));
  const isMarathiRef = useRef(isMarathi);
  isMarathiRef.current = isMarathi;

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
  const [showReminders, setShowReminders] = useState(false);
  const [showCustomerList, setShowCustomerList] = useState(false);

  const loadDashboardData = useCallback(
    async (isManualRefresh = false) => {
      if (requestInFlightRef.current) return;
      requestInFlightRef.current = true;

      if (isManualRefresh) setRefreshing(true);
      else if (hasStatsRef.current) setIsUpdating(true);
      else setLoading(true);
      setError(null);
      setRefreshError('');

      try {
        const todayStr = getTodayISTStr();
        const reqOpts = isManualRefresh ? { forceRefresh: true } : {};
        const [statsRes, custRes, subRes, payRes, mealReqRes, attRes] = await Promise.all([
          api.get('/admin/dashboard-stats', { ...reqOpts, params: { attendanceRange: '7d' } }),
          api.get('/customers', { ...reqOpts, params: { page: 1, limit: 100 } }).catch(() => ({ data: { customers: [] } })),
          api.get('/subscriptions', { ...reqOpts, params: { page: 1, limit: 100 } }).catch(() => ({ data: { subscriptions: [] } })),
          api.get('/payments', { ...reqOpts, params: { page: 1, limit: 100 } }).catch(() => ({ data: { payments: [] } })),
          api.get('/extra-meals/requests', { ...reqOpts, params: { page: 1, limit: 20 } }).catch(() => ({ data: { requests: [] } })),
          api.get('/attendance', { ...reqOpts, params: { date: todayStr, limit: 200 } }).catch(() => ({ data: { records: [] } })),
        ]);

        const nextStats = statsRes?.data || null;
        const nextCustomers = custRes?.data?.customers || [];
        const nextSubs = subRes?.data?.subscriptions || [];
        const nextPayments = payRes?.data?.payments || [];
        const nextMealReqs = mealReqRes?.data?.requests || [];

        if (nextStats) {
          setStats(nextStats);
          hasStatsRef.current = true;
        }
        setCustomersList(nextCustomers);
        setSubscriptionsList(nextSubs);
        setPaymentsList(nextPayments);
        setMealRequestsList(nextMealReqs);

        const attRecords = attRes?.data?.records || attRes?.data?.attendance || [];
        const presentSet = new Set();
        attRecords.forEach((r) => {
          const cid = r.customerId || r.customer?.id;
          if (cid) presentSet.add(cid);
        });
        setTodayAttendanceIds(presentSet);
        const nowDate = new Date();
        setLastUpdated(nowDate);
        if (nextStats) {
          writeDashboardCache({
            user,
            key: 'admin_dashboard',
            data: {
              stats: nextStats,
              customersList: nextCustomers,
              subscriptionsList: nextSubs,
              paymentsList: nextPayments,
              mealRequestsList: nextMealReqs,
              todayAttendanceIds: Array.from(presentSet),
            },
            now: nowDate.getTime(),
          });
        }
      } catch (err) {
        const errMsg =
          err?.message ||
          (isMarathiRef.current ? 'डॅशबोर्ड डेटा लोड करताना समस्या आली.' : 'Failed to load admin dashboard data.');
        if (hasStatsRef.current) {
          setRefreshError(errMsg);
        } else {
          setError(errMsg);
        }
      } finally {
        setLoading(false);
        setIsUpdating(false);
        setRefreshing(false);
        requestInFlightRef.current = false;
      }
    },
    [user]
  );

  const sseRefreshTimerRef = useRef(null);

  const scheduleSseRefresh = useCallback(() => {
    if (sseRefreshTimerRef.current) {
      clearTimeout(sseRefreshTimerRef.current);
    }
    sseRefreshTimerRef.current = setTimeout(() => {
      sseRefreshTimerRef.current = null;
      loadDashboardData(false);
    }, 1500);
  }, [loadDashboardData]);

  useEffect(() => {
    loadDashboardData(false);
    return () => {
      if (sseRefreshTimerRef.current) {
        clearTimeout(sseRefreshTimerRef.current);
      }
    };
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
      scheduleSseRefresh();
    }, [scheduleSseRefresh]),
    onPaymentEvent: useCallback(() => {
      scheduleSseRefresh();
    }, [scheduleSseRefresh]),
    onReconnect: useCallback(() => {
      scheduleSseRefresh();
    }, [scheduleSseRefresh]),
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

  // Single Revenue Card numbers (Collected This Month & Pending) — preserve missing vs genuine 0
  const monthlyRevenue = useMemo(() => {
    const apiVal = kpis?.monthlyCollection ?? kpis?.monthlyRevenue;
    if (apiVal !== undefined && apiVal !== null) {
      return Number(apiVal);
    }
    return null;
  }, [kpis]);

  const totalPendingAmount =
    kpis?.pendingPayments !== undefined && kpis?.pendingPayments !== null
      ? Number(kpis.pendingPayments)
      : null;
  const pendingVerificationsCount = paymentsList.filter((p) => p.status === 'PENDING').length;
  const pendingApprovalsCount = Number(alerts?.pendingApprovals || 0);
  const collectionPercent =
    kpis?.collectionRate !== undefined
      ? kpis.collectionRate
      : computeCollectionRatePercent(monthlyRevenue, totalPendingAmount);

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

  const chartData = useMemo(() => {
    const raw = stats?.charts?.dailyAttendanceTrend || [];
    return raw.map((d) => ({
      name: isMarathi ? d.marathiDay || d.day : d.day,
      meals: Number(d.total || 0),
    }));
  }, [stats, isMarathi]);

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
  const servedToday = kpis.todayAttendance;
  const todayRevenue = kpis.todayCollection ?? kpis.todayRevenue;
  const hasMealSplit = kpis.todayLunch !== undefined && kpis.todayDinner !== undefined;
  const totalCustomersCount = kpis.totalCustomers;
  const activeCustomersCount = kpis.activeCustomers;

  const summaryCards = [
    {
      label: isMarathi ? 'एकूण ग्राहक' : 'Total Customers',
      value: formatCountOrUnavailable(totalCustomersCount),
      sub: isMarathi ? 'नोंदणीकृत खाती' : 'Registered accounts',
      icon: Users,
      to: '/admin/customers',
    },
    {
      label: isMarathi ? 'सक्रिय ग्राहक' : 'Active Customers',
      value: formatCountOrUnavailable(activeCustomersCount),
      sub:
        Number(totalCustomersCount || 0) > 0
          ? isMarathi
            ? `${totalCustomersCount} पैकी वैध प्लॅन`
            : `of ${totalCustomersCount} with valid plan`
          : isMarathi
          ? 'वैध सबस्क्रिप्शन'
          : 'Valid subscription',
      icon: ShieldCheck,
      to: '/admin/customers?status=ACTIVE',
    },
    {
      label: isMarathi ? 'आजची जेवणे' : "Today's Meals",
      value: formatCountOrUnavailable(servedToday),
      sub: hasMealSplit
        ? isMarathi
          ? `दुपार: ${Number(kpis.todayLunch || 0)} • रात्र: ${Number(kpis.todayDinner || 0)}`
          : `Lunch: ${Number(kpis.todayLunch || 0)} • Dinner: ${Number(kpis.todayDinner || 0)}`
        : isMarathi
        ? 'आज नोंदवलेली हजेरी'
        : 'Marked today',
      icon: UtensilsCrossed,
      to: `/admin/attendance?date=${todayStr}`,
    },
    {
      label: isMarathi ? 'आजचे संकलन' : "Today's Collection",
      value: formatCurrencyOrUnavailable(todayRevenue),
      sub:
        Number(totalPendingAmount || 0) > 0
          ? isMarathi
            ? `थकबाकी: ${formatCurrencyOrUnavailable(totalPendingAmount)}`
            : `Pending: ${formatCurrencyOrUnavailable(totalPendingAmount)}`
          : totalPendingAmount === 0
          ? isMarathi
            ? 'सर्व पेमेंट पूर्ण'
            : 'All dues clear'
          : '—',
      icon: IndianRupee,
      to: '/admin/payment-management',
    },
  ];

  const quickActions = [
    {
      label: isMarathi ? 'ग्राहक जोडा' : 'Add Customer',
      icon: UserPlus,
      to: '/admin/customers',
    },
    {
      label: isMarathi ? 'हजेरी नोंदवा' : 'Mark Attendance',
      icon: CalendarCheck,
      to: '/admin/attendance',
    },
    {
      label: isMarathi ? 'सबस्क्रिप्शन' : 'Manage Subscriptions',
      icon: CalendarClock,
      to: '/admin/subscriptions',
    },
    {
      label: isMarathi ? 'पेमेंट पहा' : 'View Payments',
      icon: CreditCard,
      to: '/admin/payment-management',
    },
    {
      label: isMarathi ? 'मेनू व्यवस्थापन' : 'Manage Menu',
      icon: UtensilsCrossed,
      to: '/admin/menu',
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
      <div className="space-y-5 pb-16 lg:pb-10">
        <ColdStartBanner onManualRetry={() => loadDashboardData(true)} />
        <CachedRefreshWarning
          message={refreshError}
          onRetry={() => loadDashboardData(true)}
          retrying={refreshing}
          isMarathi={isMarathi}
        />

        {/* 1. Clean Page Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
              {getGreetingIST(isMarathi)}, {user?.name?.split(' ')[0] || (isMarathi ? 'मालक' : 'Admin')}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 mt-0.5 flex flex-wrap items-center gap-2">
              <span>{isMarathi ? 'बारामती मेसवाला • व्यवसाय आढावा' : 'Baramati Messwala • Business Overview'}</span>
              <span>·</span>
              <span>
                {t('common.lastUpdated', {
                  time: formatLastUpdatedIST(lastUpdated, isMarathi ? 'mr' : 'en'),
                })}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  isLive ? 'bg-[#F0F6F2] text-[#1F5C3D]' : 'bg-amber-50 text-amber-800'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-[#1F5C3D]' : 'bg-amber-500'}`} />
                {isLive ? (isMarathi ? 'लाइव्ह' : 'Live') : (isMarathi ? 'कनेक्ट होत आहे' : 'Connecting')}
              </span>
              <DashboardUpdatingTag isUpdating={isUpdating} />
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/admin/qr-scanner"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1F5C3D] hover:bg-[#17482f] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>{isMarathi ? 'QR हजेरी स्कॅन' : 'Scan QR'}</span>
            </Link>
            <button
              type="button"
              onClick={() => loadDashboardData(true)}
              disabled={refreshing}
              aria-label="Refresh dashboard"
              title={t('common.refresh')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white hover:bg-stone-50 border border-stone-200 text-stone-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* 2. Top 4 Summary Cards */}
        <section
          aria-label="Key business metrics"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
        >
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                to={card.to}
                aria-label={`${card.label}: ${card.value}`}
                className="rounded-2xl bg-white border border-stone-200/80 p-4 shadow-xs hover:border-[#1F5C3D]/50 hover:shadow-sm transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-600 leading-tight">
                    {card.label}
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-[#F0F6F2] text-[#1F5C3D] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-xl sm:text-3xl font-extrabold text-stone-900 tracking-tight leading-none tabular-nums truncate">
                    {card.value}
                  </div>
                  <p className="text-[11px] font-medium text-stone-500 mt-1.5 truncate">
                    {card.sub}
                  </p>
                </div>
              </Link>
            );
          })}
        </section>

        {/* 3. Compact Quick Actions */}
        <section aria-label="Quick actions" className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-stone-500 mr-1 hidden sm:inline">
              {isMarathi ? 'जलद कृती:' : 'Quick Actions:'}
            </span>
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.to + action.label}
                  to={action.to}
                  className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F6F4EE] hover:bg-[#F0F6F2] text-stone-800 hover:text-[#1F5C3D] border border-stone-200/70 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-[#1F5C3D] shrink-0" />
                  <span>{action.label}</span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 3b. Compact Monthly Tiffins & Dues Summary */}
        <section
          aria-label="Monthly tiffins and outstanding dues"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <Link
            to="/admin/attendance"
            className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3 shadow-xs flex items-center justify-between gap-2 hover:border-[#1F5C3D]/50 transition-colors"
          >
            <span className="text-xs font-semibold text-stone-600">
              {isMarathi ? 'या महिन्यातील एकूण डबे' : 'Tiffins Consumed (This Month)'}
            </span>
            <span className="text-lg font-extrabold text-[#1F5C3D] font-mono">
              {Number(kpis.currentMonthAttendance || 0)}
            </span>
          </Link>

          <Link
            to="/admin/customers?paymentStatus=UNPAID"
            className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3 shadow-xs flex items-center justify-between gap-2 hover:border-[#1F5C3D]/50 transition-colors"
          >
            <span className="text-xs font-semibold text-stone-600">
              {isMarathi ? 'एकूण ग्राहक थकबाकी' : 'Total Outstanding Balance'}
            </span>
            <span className="text-lg font-extrabold text-stone-900 font-mono">
              {formatCurrencyIN(totalPendingAmount)}
            </span>
          </Link>

          <Link
            to="/admin/customers?paymentStatus=UNPAID"
            className="rounded-2xl bg-white border border-stone-200/80 px-4 py-3 shadow-xs flex items-center justify-between gap-2 hover:border-[#1F5C3D]/50 transition-colors"
          >
            <span className="text-xs font-semibold text-stone-600">
              {isMarathi ? 'थकबाकी असलेले ग्राहक' : 'Customers with Pending Dues'}
            </span>
            <span className="text-lg font-extrabold text-stone-900 font-mono">
              {Number(kpis.pendingCustomersCount || 0)}
            </span>
          </Link>
        </section>

        {/* 4. Main Overview: 7-Day Meals Chart + Monthly Collection Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <section className="lg:col-span-2 rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#1F5C3D]" />
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-stone-900">
                    {isMarathi ? 'मागील ७ दिवसांची जेवणे' : 'Meals Served (Last 7 Days)'}
                  </h2>
                </div>
              </div>
              <Link
                to="/admin/reports"
                className="text-xs font-semibold text-[#1F5C3D] hover:underline inline-flex items-center gap-1"
              >
                <span>{isMarathi ? 'सविस्तर अहवाल' : 'Detailed Reports'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="h-52 w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7E5E4" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#57534E' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#57534E' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E7E5E4',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="meals"
                      name={isMarathi ? 'जेवणे' : 'Meals'}
                      fill="#1F5C3D"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-stone-500">
                  {isMarathi ? 'चार्टसाठी पुरेशी माहिती नाही.' : 'No attendance data for chart yet.'}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-stone-900">
                {t('admin.revenue.title')}
              </h2>
              <Link
                to="/admin/reports"
                className="text-xs font-semibold text-[#1F5C3D] hover:underline inline-flex items-center gap-1"
              >
                <span>{t('admin.revenue.viewDetails')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-[#F0F6F2] border border-[#DCECE2] p-3.5">
                <p className="text-xs font-medium text-stone-600">
                  {t('admin.revenue.collectedThisMonth')}
                </p>
                <p className="text-2xl font-extrabold text-[#1F5C3D] mt-0.5">
                  {formatCurrencyOrUnavailable(monthlyRevenue)}
                </p>
              </div>

              <div className="rounded-xl bg-[#F6F4EE] border border-stone-200/80 p-3.5">
                <p className="text-xs font-medium text-stone-600">
                  {t('admin.revenue.pendingAmount')}
                </p>
                <p className="text-2xl font-extrabold text-stone-900 mt-0.5">
                  {formatCurrencyOrUnavailable(totalPendingAmount)}
                </p>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                  <span>{isMarathi ? 'वसुली प्रमाण' : 'Collection Rate'}</span>
                  <span className="text-[#1F5C3D]">
                    {collectionPercent !== null ? `${collectionPercent}%` : '—'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1F5C3D]"
                    style={{ width: `${collectionPercent ?? 0}%` }}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* 5. Priority Actions */}
        <section className="rounded-2xl bg-white border border-stone-200/80 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-stone-900">
                {t('admin.priorities.title')}
              </h2>
              <p className="text-xs text-stone-500">{t('admin.priorities.subtitle')}</p>
            </div>
            <Link
              to="/admin/notifications"
              className="text-xs font-semibold text-[#1F5C3D] hover:underline inline-flex items-center gap-1"
            >
              <span>{t('common.viewAll')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {priorityActions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {priorityActions.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  className="rounded-xl bg-[#F6F4EE]/70 hover:bg-[#F0F6F2] border border-stone-200/70 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        item.severity === 'urgent'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      <AlertCircle className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-stone-900 truncate">{item.title}</p>
                      <p className="text-xs text-stone-500 mt-0.5 line-clamp-1">{item.subtitle}</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#1F5C3D] text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1">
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
              className="p-4"
            />
          )}
        </section>

        {/* 6. Collapsible Secondary Section: Daily WhatsApp Reminders */}
        <section className="rounded-2xl bg-white border border-stone-200/80 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowReminders((prev) => !prev)}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-stone-50/70 transition-colors cursor-pointer"
          >
            <div>
              <h2 className="text-sm sm:text-base font-bold text-stone-900">
                {isMarathi ? 'दैनिक WhatsApp स्मरणपत्र यादी' : 'Daily WhatsApp Reminders'}
              </h2>
              <p className="text-xs text-stone-500">
                {isMarathi
                  ? 'संपणारे प्लॅन व थकबाकी स्मरणपत्रे पहा'
                  : '3-day expiry and pending payment reminders'}
              </p>
            </div>
            {showReminders ? (
              <ChevronUp className="w-4 h-4 text-stone-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
            )}
          </button>
          {showReminders && (
            <div className="px-4 sm:px-5 pb-4 border-t border-stone-100">
              <OwnerRemindersSection compact limit={5} />
            </div>
          )}
        </section>

        {/* 7. Collapsible Secondary Section: Quick Customer Lookup & Payment */}
        <section className="rounded-2xl bg-white border border-stone-200/80 shadow-xs overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCustomerList((prev) => !prev)}
              className="flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <h2 className="text-sm sm:text-base font-bold text-stone-900">
                  {t('admin.customers.title')} ({filteredCustomers.length})
                </h2>
                <p className="text-xs text-stone-500">
                  {isMarathi
                    ? 'ग्राहक शोधा किंवा जलद पेमेंट नोंदवा'
                    : 'Search customers or record a quick payment'}
                </p>
              </div>
              {showCustomerList ? (
                <ChevronUp className="w-4 h-4 text-stone-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
              )}
            </button>
            <Link
              to="/admin/customers"
              className="text-xs font-semibold text-[#1F5C3D] hover:underline shrink-0 ml-3"
            >
              {t('common.viewAll')}
            </Link>
          </div>

          {showCustomerList && (
            <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-stone-100 space-y-3">
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder={t('common.searchPlaceholder')}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F6F4EE] border border-stone-200 text-sm text-stone-800 focus:outline-none focus:border-[#1F5C3D] min-h-[40px]"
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
                        className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1F5C3D] text-white'
                            : 'bg-[#F6F4EE] text-stone-700 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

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
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#F0F6F2] text-[#1F5C3D] font-bold text-xs flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/admin/customers/${cust.id}`}
                                className="text-sm font-bold text-stone-900 hover:text-[#1F5C3D] truncate"
                              >
                                {cust.name}
                              </Link>
                              <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 text-[11px] font-mono font-semibold">
                                {cust.customerCode}
                              </span>
                              {expiringCustomerIds.has(cust.id) && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-semibold">
                                  {t('admin.customers.filterExpiring')}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                              {cust.phone && (
                                <a
                                  href={`tel:${cust.phone}`}
                                  className="inline-flex items-center gap-1 hover:text-[#1F5C3D]"
                                >
                                  <Phone className="w-3 h-3" />
                                  {cust.phone}
                                </a>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  due > 0 ? 'bg-red-50 text-red-700' : 'bg-[#F0F6F2] text-[#1F5C3D]'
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

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenPaymentModal(cust)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#1F5C3D] hover:bg-[#17482f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{t('admin.customers.recordPayment')}</span>
                          </button>
                          <Link
                            to={`/admin/customers/${cust.id}`}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F6F4EE] hover:bg-stone-200/70 text-stone-800 text-xs font-semibold inline-flex items-center gap-1"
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
            </div>
          )}
        </section>

        {/* App Installation QR Code */}
        <AppInstallQrCard />

        {/* Floating "Scan QR" CTA (Mobile & Tablet only; Desktop uses hero/quick-action/sidebar links) */}
        <div className="lg:hidden">
          <FloatingScanCta to="/admin/qr-scanner" />
        </div>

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
                  <p className="text-xs text-[#556159]">{selectedCustomer.name}</p>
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
