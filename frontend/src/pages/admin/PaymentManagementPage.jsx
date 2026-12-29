import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  IndianRupee,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  CalendarDays,
  Search,
  Plus,
  RefreshCw,
  Download,
  Eye,
  Printer,
  FileText,
  Receipt,
  MessageCircle,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile, fetchProtectedScreenshotUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildWhatsAppUrl } from '../../utils/phone';
import { PaymentsSkeleton, ErrorState } from '../../components/common/StatePrimitives';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';
import {
  formatCurrencyIN,
  formatDateIST,
  formatTimeIST,
  getStatusBadgeStyle,
  getStatusLabel,
} from '../../components/admin/DashboardSections';
import {
  RecordPaymentModal,
  PaymentVerifyActionModal,
  PaymentReceiptModal,
  InvoicePreviewModal,
  resolveProofUrl,
} from '../../components/admin/PaymentModals';

const getTodayISTStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const getDateISTStr = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const calcDaysOverdueIST = (dueDateStr) => {
  if (!dueDateStr) return 0;
  const dueIST = getDateISTStr(dueDateStr);
  const todayIST = getTodayISTStr();
  const diffMs = new Date(`${todayIST}T00:00:00Z`).getTime() - new Date(`${dueIST}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
};

export const PaymentManagementPage = () => {
  const { user } = useAuth();
  const { isMarathi } = useLanguage();
  const canManagePayments = ['SUPER_ADMIN', 'ADMIN'].includes(user?.role);

  const [stats, setStats] = useState(null);
  const [payments, setPayments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [accessDeniedMessage, setAccessDeniedMessage] = useState('');
  const [exporting, setExporting] = useState(false);
  const isMarathiRef = useRef(isMarathi);
  isMarathiRef.current = isMarathi;
  const inFlightRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const sseRefreshTimerRef = useRef(null);

  // Navigation Tabs & Filters
  const [activeTab, setActiveTab] = useState('all'); // all | pending | verified | rejected | dues | invoices
  const [dateFilter, setDateFilter] = useState('all'); // all | today | this_week | this_month | custom
  const [customStart, setCustomStart] = useState(() => `${getTodayISTStr().slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(() => getTodayISTStr());
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Action Modals
  const [recordModal, setRecordModal] = useState({ open: false, prefill: null });
  const [verifyTarget, setVerifyTarget] = useState({ payment: null, mode: null });
  const [receiptPayment, setReceiptPayment] = useState(null);
  const [invoicePreview, setInvoicePreview] = useState(null);
  const [detailPayment, setDetailPayment] = useState(null);
  const [proofPreview, setProofPreview] = useState({ open: false, url: null, loading: false });

  const openProtectedProof = async (paymentId) => {
    setProofPreview({ open: true, url: null, loading: true, revoke: null });
    try {
      const { url, revoke } = await fetchProtectedScreenshotUrl(paymentId);
      setProofPreview({ open: true, url, loading: false, revoke });
    } catch (err) {
      setProofPreview({ open: false, url: null, loading: false, revoke: null });
      toast.error(err.message || (isMarathi ? 'स्क्रीनशॉट उघडता आला नाही.' : 'Failed to load screenshot.'));
    }
  };

  const closeProtectedProof = () => {
    proofPreview.revoke?.();
    setProofPreview({ open: false, url: null, loading: false, revoke: null });
  };

  const fetchData = useCallback(async (forceRefresh = false, { silent = false } = {}) => {
    if (inFlightRef.current && silent) return;
    inFlightRef.current = true;
    const mr = isMarathiRef.current;
    if (!silent) {
      setLoading(true);
      setLoadError('');
      setAccessDeniedMessage('');
    } else {
      setSyncing(true);
    }
    const reqConfig = forceRefresh ? { forceRefresh: true } : {};
    try {
      const [statsRes, payRes, invRes, custRes] = await Promise.allSettled([
        api.get('/payments/stats', reqConfig),
        api.get('/payments', { params: { page: 1, limit: 150 }, ...reqConfig }),
        api.get('/invoices', { params: { page: 1, limit: 150 }, ...reqConfig }),
        api.get('/customers', { params: { page: 1, limit: 100 }, ...reqConfig }),
      ]);

      const firstError = [statsRes, payRes, invRes].find((r) => r.status === 'rejected')?.reason;
      const isForbidden = [statsRes, payRes, invRes].some(
        (r) => r.status === 'rejected' && (r.reason?.status === 403 || r.reason?.response?.status === 403)
      );

      if (isForbidden) {
        const msg =
          firstError?.message ||
          (mr
            ? 'प्रवेश नाकारला: पेमेंट व्यवस्थापनासाठी फक्त मालक/ॲडमिन अधिकार आवश्यक आहेत.'
            : 'Access denied: Owner or Admin permissions are required to manage payments.');
        setAccessDeniedMessage(msg);
        return;
      }

      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setStats(statsRes.value.data);
      } else if (statsRes.status === 'rejected') {
        const msg =
          statsRes.reason?.message ||
          (mr ? 'पेमेंट माहिती लोड करताना त्रुटी आली.' : 'Failed to load payment statistics.');
        setLoadError(msg);
        if (!silent) toast.error(msg);
      }

      if (payRes.status === 'fulfilled') {
        setPayments(payRes.value?.data?.payments || []);
      } else if (statsRes.status === 'fulfilled') {
        const msg = payRes.reason?.message || (mr ? 'पेमेंट यादी लोड करताना त्रुटी आली.' : 'Failed to load payment records.');
        if (!silent) toast.error(msg);
      }

      if (invRes.status === 'fulfilled') {
        setInvoices(invRes.value?.data?.invoices || []);
      }
      if (custRes.status === 'fulfilled') {
        setCustomers(custRes.value?.data?.customers || []);
      }
      lastFetchedAtRef.current = Date.now();
      setLastSyncedAt(new Date());
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  const scheduleRealtimeSync = useCallback(() => {
    if (sseRefreshTimerRef.current) {
      clearTimeout(sseRefreshTimerRef.current);
    }
    sseRefreshTimerRef.current = setTimeout(() => {
      sseRefreshTimerRef.current = null;
      fetchData(true, { silent: true });
    }, 600);
  }, [fetchData]);

  useEffect(() => {
    fetchData();
    return () => {
      if (sseRefreshTimerRef.current) {
        clearTimeout(sseRefreshTimerRef.current);
      }
    };
  }, [fetchData]);

  const { realtimeStatus, isLive } = useAttendanceRealtime({
    enabled: true,
    onPaymentEvent: useCallback((evt) => {
      scheduleRealtimeSync();
      if (evt?.action === 'PAYMENT_SUBMITTED') {
        toast(
          isMarathiRef.current
            ? `नवीन UPI पेमेंट पडताळणीसाठी आले: ₹${Number(evt.amount || 0).toLocaleString('en-IN')}`
            : `New UPI payment awaiting verification: ₹${Number(evt.amount || 0).toLocaleString('en-IN')}`,
          { icon: '💳' }
        );
      }
    }, [scheduleRealtimeSync]),
    onReconnect: useCallback(() => {
      scheduleRealtimeSync();
    }, [scheduleRealtimeSync]),
  });

  // Refresh when returning to the browser tab after >15s (e.g. after checking UPI/WhatsApp app)
  useEffect(() => {
    const handleFocusSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchedAtRef.current > 15000) {
        fetchData(true, { silent: true });
      }
    };
    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);
    return () => {
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [fetchData]);

  // Polling fallback if SSE is unavailable
  useEffect(() => {
    if (isLive) return undefined;
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchData(true, { silent: true });
      }
    }, 30000);
    return () => clearInterval(id);
  }, [isLive, fetchData]);

  // Derived collections
  const pendingVerificationPayments = useMemo(
    () => payments.filter((p) => p.status === 'PENDING'),
    [payments]
  );
  const verifiedPayments = useMemo(
    () => payments.filter((p) => p.status === 'VERIFIED'),
    [payments]
  );
  const rejectedPayments = useMemo(
    () => payments.filter((p) => p.status === 'REJECTED'),
    [payments]
  );
  const outstandingInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== 'PAID' && Number(inv.balanceDue || 0) > 0),
    [invoices]
  );

  // Common filtered payments across tabs ('all', 'pending', 'verified', 'rejected')
  const filteredTransactions = useMemo(() => {
    const todayStr = getTodayISTStr();
    const weekAgoStr = getDateISTStr(Date.now() - 6 * 86400000);
    const monthStartStr = `${todayStr.slice(0, 7)}-01`;
    const q = searchTerm.trim().toLowerCase();

    return payments.filter((p) => {
      if (activeTab === 'pending' && p.status !== 'PENDING') return false;
      if (activeTab === 'verified' && p.status !== 'VERIFIED') return false;
      if (activeTab === 'rejected' && p.status !== 'REJECTED') return false;

      if (methodFilter !== 'ALL' && p.paymentMethod !== methodFilter) return false;

      const pDateStr = getDateISTStr(p.createdAt);
      if (dateFilter === 'today' && pDateStr !== todayStr) return false;
      if (dateFilter === 'this_week' && pDateStr < weekAgoStr) return false;
      if (dateFilter === 'this_month' && pDateStr < monthStartStr) return false;
      if (dateFilter === 'custom') {
        if (customStart && pDateStr < customStart) return false;
        if (customEnd && pDateStr > customEnd) return false;
      }

      if (!q) return true;
      return (
        (p.paymentNumber || '').toLowerCase().includes(q) ||
        (p.transactionRef || '').toLowerCase().includes(q) ||
        (p.customer?.name || '').toLowerCase().includes(q) ||
        (p.customer?.customerCode || '').toLowerCase().includes(q) ||
        (p.customer?.phone || '').includes(q) ||
        (p.invoice?.invoiceNumber || '').toLowerCase().includes(q)
      );
    });
  }, [payments, activeTab, methodFilter, dateFilter, customStart, customEnd, searchTerm]);

  const filteredDues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return outstandingInvoices.filter((inv) => {
      if (!q) return true;
      return (
        (inv.invoiceNumber || '').toLowerCase().includes(q) ||
        (inv.customer?.name || '').toLowerCase().includes(q) ||
        (inv.customer?.customerCode || '').toLowerCase().includes(q) ||
        (inv.customer?.phone || '').includes(q)
      );
    });
  }, [outstandingInvoices, searchTerm]);

  const filteredInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (!q) return true;
      return (
        (inv.invoiceNumber || '').toLowerCase().includes(q) ||
        (inv.customer?.name || '').toLowerCase().includes(q) ||
        (inv.customer?.customerCode || '').toLowerCase().includes(q) ||
        (inv.customer?.phone || '').includes(q)
      );
    });
  }, [invoices, searchTerm]);

  const handleExportPayments = async () => {
    setExporting(true);
    try {
      await downloadProtectedFile('/reports/export/excel?type=payments', 'MessMate_Payments.xlsx');
      toast.success(isMarathi ? 'पेमेंट अहवाल डाउनलोड झाला!' : 'Payments report downloaded!');
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'डाउनलोड अयशस्वी.' : 'Export failed.'));
    } finally {
      setExporting(false);
    }
  };

  const handleSendWhatsAppReminder = (inv) => {
    const text = `नमस्कार ${inv.customer?.name || 'सभासद'} जी,\n\nबारामती मेसवाला तर्फे आपले बाकी मेस बिल स्मरणपत्र:\n👤 ग्राहक कोड: ${inv.customer?.customerCode || ''}\n📄 इनव्हॉइस: ${inv.invoiceNumber}\n⚠️ बाकी रक्कम: ${formatCurrencyIN(inv.balanceDue)}\n\nकृपया आपले मेस बिल लवकरात लवकर UPI किंवा काऊंटरवर जमा करावे.\nधन्यवाद!\n- बारामती मेसवाला`;
    const waUrl = buildWhatsAppUrl(inv.customer?.phone || '', text);
    if (!waUrl || waUrl === '#') {
      toast.error(isMarathi ? 'वैध मोबाईल क्रमांक उपलब्ध नाही.' : 'Valid phone unavailable.');
      return;
    }
    window.open(waUrl, '_blank');
  };

  const kpiCards = stats
    ? [
        {
          label: isMarathi ? 'आजची जमा रक्कम' : "Today's Collection",
          value: formatCurrencyIN(stats.todayCollected),
          desc: isMarathi ? 'आज प्रमाणित रक्कम (IST)' : 'Verified today (IST)',
          icon: CheckCircle2,
          cardClass: 'bg-white border-[#EAE3D2] text-[#123F30]',
          iconClass: 'bg-[#F0F6F2] text-[#1F5C3D]',
        },
        {
          label: isMarathi ? 'पडताळणी प्रलंबित' : 'Pending Verification',
          value: formatCurrencyIN(stats.pendingVerificationAmount),
          desc: isMarathi
            ? `${stats.pendingVerificationsCount ?? pendingVerificationPayments.length} विनंत्या तपासणीसाठी`
            : `${stats.pendingVerificationsCount ?? pendingVerificationPayments.length} awaiting review`,
          icon: Clock,
          cardClass: 'bg-white border-[#EAE3D2] text-[#78350F]',
          iconClass: 'bg-amber-100 text-amber-800',
        },
        {
          label: isMarathi ? 'एकूण बाकी रक्कम' : 'Outstanding Balance',
          value: formatCurrencyIN(stats.pendingPaymentAmount),
          desc: isMarathi
            ? `${stats.unpaidCustomersCount ?? outstandingInvoices.length} ग्राहकांकडे बाकी`
            : `${stats.unpaidCustomersCount ?? outstandingInvoices.length} customers with dues`,
          icon: AlertCircle,
          cardClass: 'bg-white border-[#EAE3D2] text-[#9A3412]',
          iconClass: 'bg-orange-100 text-orange-800',
        },
        {
          label: isMarathi ? 'या महिन्याची जमा रक्कम' : "This Month's Collection",
          value: formatCurrencyIN(stats.totalMonthlyCollection),
          desc: isMarathi ? 'चालू IST महिन्यातील प्रमाणित कमाई' : 'Current IST month verified',
          icon: CalendarDays,
          cardClass: 'bg-white border-[#EAE3D2] text-[#123F30]',
          iconClass: 'bg-[#F0F6F2] text-[#1F5C3D]',
        },
      ]
    : [];

  const tabs = [
    { key: 'all', label: isMarathi ? 'सर्व पेमेंट्स' : 'All Payments', count: payments.length },
    { key: 'pending', label: isMarathi ? 'पडताळणी प्रलंबित' : 'Pending Verification', count: pendingVerificationPayments.length },
    { key: 'verified', label: isMarathi ? 'प्रमाणित' : 'Verified', count: verifiedPayments.length },
    { key: 'rejected', label: isMarathi ? 'नाकारलेले' : 'Rejected', count: rejectedPayments.length },
    { key: 'dues', label: isMarathi ? 'बाकी रक्कम' : 'Dues', count: outstandingInvoices.length },
    { key: 'invoices', label: isMarathi ? 'इनव्हॉइस' : 'Invoices', count: invoices.length },
  ];

  const realtimeBadge =
    realtimeStatus === 'live'
      ? {
          dot: 'bg-emerald-500 animate-pulse',
          pill: 'bg-emerald-50 text-[#1F5C3D] border-emerald-200',
          label: isMarathi ? 'लाइव्ह' : 'Live',
        }
      : realtimeStatus === 'reconnecting' || realtimeStatus === 'connecting'
      ? {
          dot: 'bg-amber-500 animate-pulse',
          pill: 'bg-amber-50 text-amber-800 border-amber-200',
          label: isMarathi ? 'पुन्हा जोडत आहे...' : 'Reconnecting',
        }
      : {
          dot: 'bg-stone-400',
          pill: 'bg-stone-100 text-stone-700 border-stone-200',
          label: isMarathi ? 'ऑफलाइन – ऑटो पोलिंग' : 'Offline – Auto Polling',
        };

  return (
    <div className="space-y-4 sm:space-y-5 font-sans">
      {/* Clean Header */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-[#123F30] tracking-tight">
              {isMarathi ? 'पेमेंट व्यवस्थापन' : 'Payment Management'}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${realtimeBadge.pill}`}
              title={
                realtimeStatus === 'live'
                  ? 'SSE Connected'
                  : 'Automatic 30s polling fallback active'
              }
            >
              <span className={`w-1.5 h-1.5 rounded-full ${realtimeBadge.dot}`} />
              <span>{realtimeBadge.label}</span>
            </span>
            {lastSyncedAt && (
              <span className="text-[11px] font-semibold text-stone-500">
                {isMarathi ? 'अपडेट:' : 'Synced:'} {formatTimeIST(lastSyncedAt, isMarathi)}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-stone-500 font-semibold mt-0.5">
            {isMarathi
              ? 'जमा रक्कम, प्रलंबित पेमेंट आणि ग्राहक बाकी एकाच ठिकाणी पहा.'
              : 'Track collections, pending payments and customer dues.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManagePayments && (
            <button
              type="button"
              onClick={() => setRecordModal({ open: true, prefill: null })}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#1F5C3D] hover:bg-[#16452D] text-white text-xs font-extrabold rounded-xl shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isMarathi ? 'पेमेंट नोंदवा' : 'Record Payment'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPayments}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] bg-[#FAF6ED] hover:bg-[#F5EFE6] text-[#123F30] border border-[#EAE3D2] text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-75"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? '...' : isMarathi ? 'Export Excel' : 'Export'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchData(true)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white hover:bg-[#F0F6F2] text-[#205D48] border border-[#EAE3D2] rounded-xl cursor-pointer"
            title={isMarathi ? 'रिफ्रेश' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loading || syncing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {accessDeniedMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-bold text-[#B8322C] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{accessDeniedMessage}</span>
        </div>
      )}

      {/* 4 Financial KPI Cards (Skeleton while loading, ErrorState on failure, never fake ₹0) */}
      {loading && !stats && !accessDeniedMessage ? (
        <div
          aria-busy="true"
          aria-label={isMarathi ? 'पेमेंट आकडेवारी लोड होत आहे' : 'Loading payment statistics'}
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0 max-w-full"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[#EAE3D2] bg-white p-3 sm:p-4 min-h-[104px] animate-pulse flex flex-col justify-between"
            >
              <div className="h-3 w-24 rounded bg-stone-200" />
              <div className="space-y-1.5 mt-3">
                <div className="h-6 w-20 rounded bg-stone-200" />
                <div className="h-2.5 w-28 rounded bg-stone-100" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError && !stats && !accessDeniedMessage ? (
        <ErrorState
          description={loadError}
          onRetry={() => fetchData(true)}
          retrying={loading}
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0 max-w-full">
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className={`min-w-0 max-w-full rounded-2xl border p-3 sm:p-4 shadow-xs flex flex-col justify-between min-h-[104px] ${kpi.cardClass}`}
              >
                <div className="flex items-start justify-between gap-1.5 min-w-0">
                  <span className="text-[11px] sm:text-xs font-extrabold leading-snug break-words min-w-0">{kpi.label}</span>
                  <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconClass}`}>
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div className="mt-2 min-w-0">
                  <div className="text-lg sm:text-2xl font-black tracking-tight break-words">{kpi.value}</div>
                  <div className="text-[10px] sm:text-[11px] font-semibold opacity-75 mt-0.5 truncate">{kpi.desc}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Section 9: 6 Navigation Tabs with right-edge scroll fade */}
      <div className="relative max-w-full">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pr-8 scrollbar-none">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-extrabold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#205D48] text-white border-[#205D48] shadow-xs'
                    : 'bg-white text-[#123F30] border-[#EAE3D2] hover:bg-[#FAF6ED]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F0F6F2] text-[#205D48]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 bottom-1 w-8 bg-gradient-to-l from-[#FAF6ED] to-transparent"
        />
      </div>

      {/* Section 10 Filters Row */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] p-3.5 sm:p-4 shadow-xs space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-stone-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isMarathi
                  ? 'ग्राहकाचे नाव, कोड, पावती क्र., UTR किंवा इनव्हॉइस शोधा...'
                  : 'Search customer, code, receipt #, UTR, or invoice...'
              }
              className="w-full pl-9 pr-3 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-semibold text-[#123F30] focus:border-[#205D48] outline-hidden"
            />
          </div>

          {['all', 'pending', 'verified', 'rejected'].includes(activeTab) && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FAF6ED] rounded-xl border border-[#EAE3D2]">
                {[
                  { key: 'all', label: isMarathi ? 'सर्व' : 'All' },
                  { key: 'today', label: isMarathi ? 'आज' : 'Today' },
                  { key: 'this_week', label: isMarathi ? 'हा आठवडा' : 'Week' },
                  { key: 'this_month', label: isMarathi ? 'हा महिना' : 'Month' },
                  { key: 'custom', label: isMarathi ? 'कस्टम' : 'Custom' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDateFilter(opt.key)}
                    className={`px-2.5 py-1.5 min-h-[34px] text-xs font-bold rounded-lg cursor-pointer ${
                      dateFilter === opt.key ? 'bg-[#205D48] text-white' : 'text-stone-600 hover:text-[#123F30]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED] text-xs font-bold text-[#123F30]"
              >
                <option value="ALL">{isMarathi ? 'सर्व पद्धती' : 'All Methods'}</option>
                <option value="CASH">{isMarathi ? 'रोख (Cash)' : 'Cash'}</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
          )}
        </div>

        {dateFilter === 'custom' && ['all', 'pending', 'verified', 'rejected'].includes(activeTab) && (
          <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-1.5 min-h-[36px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED] font-semibold"
            />
            <span className="text-stone-600 font-bold">–</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-1.5 min-h-[36px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED] font-semibold"
            />
          </div>
        )}
      </div>

      {/* TAB CONTENT 1–4: TRANSACTIONS & VERIFICATION */}
      {['all', 'pending', 'verified', 'rejected'].includes(activeTab) && (
        <div className="bg-white rounded-2xl border border-[#EAE3D2] shadow-xs overflow-hidden">
          {loading ? (
            <div className="p-4">
              <PaymentsSkeleton />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="text-sm font-bold text-[#123F30]">
                {activeTab === 'pending'
                  ? (isMarathi ? 'सध्या कोणतेही पेमेंट पडताळणीसाठी प्रलंबित नाही!' : 'No payments pending verification!')
                  : (isMarathi ? 'या फिल्टरनुसार कोणतेही व्यवहार आढळले नाहीत.' : 'No transactions match current filters.')}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Cards (< lg) */}
              <div className="lg:hidden p-3 space-y-3">
                {filteredTransactions.map((p) => {
                  const proofUrl = resolveProofUrl(p.screenshotUrl);
                  return (
                    <div key={p.id} className="p-3.5 rounded-2xl border border-[#EAE3D2] bg-[#FAF6ED]/50 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-[#123F30] truncate">{p.customer?.name}</div>
                          <div className="font-mono text-[11px] text-[#205D48] font-bold">
                            {p.paymentNumber} • {p.customer?.customerCode}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${getStatusBadgeStyle(p.status)}`}>
                          {getStatusLabel(p.status, isMarathi)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-white border border-[#EAE3D2]">
                        <div>
                          <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'रक्कम व पद्धत' : 'Amount & Method'}</div>
                          <div className="font-black text-sm text-[#205D48]">
                            {formatCurrencyIN(p.amount)} <span className="text-[11px] text-stone-500">({p.paymentMethod})</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'इनव्हॉइस / तारीख' : 'Invoice / Date'}</div>
                          <div className="font-bold text-[#123F30]">{p.invoice?.invoiceNumber || (isMarathi ? 'अगाऊ जमा' : 'Advance')}</div>
                          <div className="text-[10px] text-stone-500">{formatDateIST(p.createdAt, isMarathi)}</div>
                        </div>
                      </div>

                      {(p.transactionRef || p.notes) && (
                        <div className="text-[11px] text-stone-600 space-y-0.5">
                          {p.transactionRef && <div className="font-mono">UTR/Ref: <strong>{p.transactionRef}</strong></div>}
                          {p.notes && <div>{p.notes}</div>}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {proofUrl && (
                          <button
                            type="button"
                            onClick={() => openProtectedProof(p.id)}
                            className="px-3 py-2 min-h-[42px] bg-white border border-[#EAE3D2] text-[#123F30] font-extrabold rounded-xl cursor-pointer"
                          >
                            {isMarathi ? 'स्क्रीनशॉट पहा' : 'View Proof'}
                          </button>
                        )}
                        {p.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setVerifyTarget({ payment: p, mode: 'VERIFY' })}
                              className="flex-1 py-2 px-3 min-h-[44px] bg-[#205D48] text-white font-extrabold rounded-xl cursor-pointer"
                            >
                              {isMarathi ? 'प्रमाणित करा' : 'Verify Payment'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setVerifyTarget({ payment: p, mode: 'REJECT' })}
                              className="py-2 px-3 min-h-[44px] bg-rose-50 text-rose-700 border border-rose-200 font-extrabold rounded-xl cursor-pointer"
                            >
                              {isMarathi ? 'नाकारा' : 'Reject'}
                            </button>
                          </>
                        )}
                        {p.status === 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="flex-1 py-2 px-3 min-h-[44px] bg-[#F0F6F2] text-[#123F30] border border-[#CCE6D8] font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Receipt className="w-4 h-4 text-[#205D48]" />
                            <span>{isMarathi ? 'पावती पहा / PDF' : 'Receipt & PDF'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailPayment(p)}
                          className="py-2 px-3 min-h-[44px] bg-white text-[#123F30] border border-[#EAE3D2] font-extrabold rounded-xl cursor-pointer"
                        >
                          {isMarathi ? 'तपशील' : 'Details'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (lg+) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                    <tr>
                      <th className="py-3 px-4">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'रक्कम' : 'Amount'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'पद्धत' : 'Method'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'UTR / संदर्भ' : 'UTR / Reference'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'दिनांक (IST)' : 'Date'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'स्थिती' : 'Status'}</th>
                      <th className="py-3 px-4 text-right">{isMarathi ? 'कृती' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EFE6]">
                    {filteredTransactions.map((p) => {
                      const proofUrl = resolveProofUrl(p.screenshotUrl);
                      return (
                        <tr key={p.id} className="hover:bg-[#FAF6ED]/50 transition-colors">
                          <td className="py-3 px-4">
                            <Link to={`/admin/customers/${p.customerId}`} className="font-extrabold text-[#123F30] hover:text-[#1F5C3D]">
                              {p.customer?.name}
                            </Link>
                            <div className="text-[10px] font-mono text-stone-500">
                              {p.customer?.customerCode} · {p.paymentNumber}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-black text-[#1F5C3D]">{formatCurrencyIN(p.amount)}</td>
                          <td className="py-3 px-4 font-bold">{p.paymentMethod}</td>
                          <td className="py-3 px-4 font-mono text-stone-600">
                            <div>{p.transactionRef || '—'}</div>
                            {proofUrl && (
                              <button
                                type="button"
                                onClick={() => openProtectedProof(p.id)}
                                className="text-[10px] text-[#1F5C3D] font-bold hover:underline cursor-pointer"
                              >
                                {isMarathi ? 'स्क्रीनशॉट पहा' : 'View Proof'}
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-stone-600">{formatTimeIST(p.createdAt, isMarathi)}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(p.status)}`}>
                              {getStatusLabel(p.status, isMarathi)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {p.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setVerifyTarget({ payment: p, mode: 'VERIFY' })}
                                    className="px-2.5 py-1.5 bg-[#1F5C3D] hover:bg-[#16452D] text-white text-[11px] font-extrabold rounded-lg cursor-pointer"
                                  >
                                    {isMarathi ? 'प्रमाणित करा' : 'Verify'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setVerifyTarget({ payment: p, mode: 'REJECT' })}
                                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-extrabold rounded-lg cursor-pointer"
                                  >
                                    {isMarathi ? 'नाकारा' : 'Reject'}
                                  </button>
                                </>
                              )}
                              {p.status === 'VERIFIED' && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptPayment(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F0F6F2] hover:bg-[#DDF1E7] text-[#123F30] border border-[#CCE6D8] text-[11px] font-extrabold rounded-lg cursor-pointer"
                                >
                                  <Receipt className="w-3.5 h-3.5 text-[#1F5C3D]" />
                                  <span>{isMarathi ? 'पावती' : 'Receipt'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDetailPayment(p)}
                                className="px-2.5 py-1.5 bg-white hover:bg-stone-50 text-[#123F30] border border-[#EAE3D2] text-[11px] font-extrabold rounded-lg cursor-pointer"
                              >
                                {isMarathi ? 'तपशील' : 'Details'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: OUTSTANDING DUES (Section 13) */}
      {activeTab === 'dues' && (
        <div className="bg-white rounded-2xl border border-[#EAE3D2] shadow-xs overflow-hidden">
          {filteredDues.length === 0 ? (
            <div className="py-14 text-center space-y-2 px-4">
              <CheckCircle2 className="w-10 h-10 text-[#1F5C3D] mx-auto" />
              <p className="text-base font-extrabold text-[#1B2B22]">
                {isMarathi ? 'सर्व थकबाकी पूर्ण झाली आहे!' : 'All Caught Up!'}
              </p>
              <p className="text-xs font-medium text-[#5B6B61]">
                {isMarathi ? 'कोणाकडेही थकबाकी शिल्लक नाही.' : 'No outstanding dues remaining.'}
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 bg-[#F6F4EE] border-b border-[#EAE3D2] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#1B2B22]">
                  {isMarathi
                    ? `गोळा करायची थकबाकी (${filteredDues.length})`
                    : `Dues to Collect (${filteredDues.length})`}
                </span>
                <Link
                  to="/admin/notifications"
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-[#1B2B22] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'एकत्रित WhatsApp स्मरण यादी' : 'Bulk WhatsApp Reminders'}</span>
                </Link>
              </div>
              <div className="lg:hidden p-3 space-y-3">
                {filteredDues.map((inv) => {
                  const overdueDays = calcDaysOverdueIST(inv.dueDate);
                  return (
                    <div key={inv.id} className="p-3.5 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED]/50 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-sm text-[#123F30]">{inv.customer?.name}</div>
                          <div className="font-mono text-[11px] text-stone-500">
                            {inv.customer?.customerCode} • {inv.invoiceNumber}
                          </div>
                        </div>
                        {overdueDays > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                            {overdueDays} {isMarathi ? 'दिवस उशीर' : 'd overdue'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-white border border-[#EAE3D2]">
                        <div>
                          <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'एकूण' : 'Total'}</div>
                          <div className="font-bold">{formatCurrencyIN(inv.totalAmount)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'जमा' : 'Paid'}</div>
                          <div className="font-bold text-[#205D48]">{formatCurrencyIN(inv.paidAmount)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'बाकी' : 'Due'}</div>
                          <div className="font-black text-[#9A3412]">{formatCurrencyIN(inv.balanceDue)}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleSendWhatsAppReminder(inv)}
                          className="py-2 px-3 min-h-[44px] bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold rounded-xl flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{isMarathi ? 'स्मरण पाठवा' : 'Remind'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRecordModal({
                              open: true,
                              prefill: {
                                customerId: inv.customerId,
                                invoiceId: inv.id,
                                amount: String(Number(inv.balanceDue)),
                                paymentMethod: 'CASH',
                                remarks: `${inv.invoiceNumber} थकबाकी जमा`,
                              },
                            })
                          }
                          className="py-2 px-3 min-h-[44px] bg-[#205D48] text-white font-extrabold rounded-xl flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>{isMarathi ? 'पेमेंट जमा' : 'Record Pay'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                    <tr>
                      <th className="py-3 px-4">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'इनव्हॉइस क्र.' : 'Invoice #'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'एकूण बिल' : 'Total Invoice'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'जमा रक्कम' : 'Amount Paid'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'बाकी रक्कम' : 'Remaining'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'देय तारीख / उशीर' : 'Due Date'}</th>
                      <th className="py-3 px-4 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EFE6]">
                    {filteredDues.map((inv) => {
                      const overdueDays = calcDaysOverdueIST(inv.dueDate);
                      return (
                        <tr key={inv.id} className="hover:bg-[#FAF6ED]/50">
                          <td className="py-3 px-4">
                            <Link to={`/admin/customers/${inv.customerId}`} className="font-extrabold text-[#123F30] hover:text-[#205D48]">
                              {inv.customer?.name}
                            </Link>
                            <div className="text-[10px] font-mono text-stone-600">{inv.customer?.customerCode}</div>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold">{inv.invoiceNumber}</td>
                          <td className="py-3 px-4 font-semibold">{formatCurrencyIN(inv.totalAmount)}</td>
                          <td className="py-3 px-4 font-bold text-[#205D48]">{formatCurrencyIN(inv.paidAmount)}</td>
                          <td className="py-3 px-4 font-black text-[#9A3412]">{formatCurrencyIN(inv.balanceDue)}</td>
                          <td className="py-3 px-4">
                            <div>{formatDateIST(inv.dueDate, isMarathi)}</div>
                            {overdueDays > 0 && (
                              <span className="text-[10px] font-extrabold text-rose-700">
                                {overdueDays} {isMarathi ? 'दिवस उशीर' : 'days overdue'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInvoicePreview(inv)}
                                className="p-1.5 bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] rounded-lg cursor-pointer"
                                title={isMarathi ? 'इनव्हॉइस पहा' : 'View Invoice'}
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendWhatsAppReminder(inv)}
                                className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold rounded-lg text-[11px] cursor-pointer"
                              >
                                {isMarathi ? 'स्मरण' : 'Remind'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRecordModal({
                                    open: true,
                                    prefill: {
                                      customerId: inv.customerId,
                                      invoiceId: inv.id,
                                      amount: String(Number(inv.balanceDue)),
                                      paymentMethod: 'CASH',
                                      remarks: `${inv.invoiceNumber} पेमेंट जमा`,
                                    },
                                  })
                                }
                                className="px-2.5 py-1.5 bg-[#205D48] text-white font-extrabold rounded-lg text-[11px] cursor-pointer"
                              >
                                {isMarathi ? 'जमा करा' : 'Collect'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 6: INVOICES LIST (Section 14) */}
      {activeTab === 'invoices' && (
        <div className="bg-white rounded-2xl border border-[#EAE3D2] shadow-xs overflow-hidden">
          {filteredInvoices.length === 0 ? (
            <div className="py-14 text-center text-xs text-stone-500 font-bold">
              {isMarathi ? 'कोणतेही इनव्हॉइस उपलब्ध नाहीत.' : 'No invoices found.'}
            </div>
          ) : (
            <>
              <div className="lg:hidden p-3 space-y-3">
                {filteredInvoices.map((inv) => (
                  <div key={inv.id} className="p-3.5 rounded-2xl border border-[#EAE3D2] bg-[#FAF6ED]/50 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-sm text-[#123F30]">{inv.customer?.name}</div>
                        <div className="font-mono text-[11px] text-[#205D48] font-bold">
                          {inv.invoiceNumber} • {inv.billingMonth}/{inv.billingYear}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(inv.status)}`}>
                        {inv.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-white border border-[#EAE3D2]">
                      <div>
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'एकूण' : 'Total'}</div>
                        <div className="font-bold">{formatCurrencyIN(inv.totalAmount)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'जमा' : 'Paid'}</div>
                        <div className="font-bold text-[#205D48]">{formatCurrencyIN(inv.paidAmount)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'बाकी' : 'Balance'}</div>
                        <div className="font-black text-[#9A3412]">{formatCurrencyIN(inv.balanceDue)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInvoicePreview(inv)}
                        className="flex-1 py-2 px-3 min-h-[42px] bg-white border border-[#EAE3D2] text-[#123F30] font-extrabold rounded-xl cursor-pointer"
                      >
                        {isMarathi ? 'पहा / प्रिंट' : 'View / Print'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) =>
                            toast.error(e.message)
                          )
                        }
                        className="flex-1 py-2 px-3 min-h-[42px] bg-[#205D48] text-white font-extrabold rounded-xl cursor-pointer"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                    <tr>
                      <th className="py-3 px-4">{isMarathi ? 'इनव्हॉइस क्र.' : 'Invoice #'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'कालावधी' : 'Billing Period'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'तारीख / देय' : 'Invoice / Due Date'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'एकूण' : 'Total'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'जमा' : 'Paid'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'बाकी' : 'Balance'}</th>
                      <th className="py-3 px-4">{isMarathi ? 'स्थिती' : 'Status'}</th>
                      <th className="py-3 px-4 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EFE6]">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[#FAF6ED]/50">
                        <td className="py-3 px-4 font-mono font-bold text-[#123F30]">{inv.invoiceNumber}</td>
                        <td className="py-3 px-4 font-extrabold text-[#123F30]">{inv.customer?.name}</td>
                        <td className="py-3 px-4">{inv.billingMonth}/{inv.billingYear}</td>
                        <td className="py-3 px-4 text-stone-500">
                          {formatDateIST(inv.createdAt, isMarathi)} • {formatDateIST(inv.dueDate, isMarathi)}
                        </td>
                        <td className="py-3 px-4 font-bold">{formatCurrencyIN(inv.totalAmount)}</td>
                        <td className="py-3 px-4 font-bold text-[#205D48]">{formatCurrencyIN(inv.paidAmount)}</td>
                        <td className="py-3 px-4 font-black text-[#9A3412]">{formatCurrencyIN(inv.balanceDue)}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(inv.status)}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInvoicePreview(inv)}
                              className="p-1.5 bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] rounded-lg cursor-pointer"
                              title={isMarathi ? 'पहा व प्रिंट' : 'View & Print'}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) =>
                                  toast.error(e.message)
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F0F6F2] text-[#205D48] border border-[#CCE6D8] font-extrabold rounded-lg text-[11px] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                            {Number(inv.balanceDue || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRecordModal({
                                    open: true,
                                    prefill: {
                                      customerId: inv.customerId,
                                      invoiceId: inv.id,
                                      amount: String(Number(inv.balanceDue)),
                                      paymentMethod: 'CASH',
                                      remarks: `${inv.invoiceNumber} पेमेंट`,
                                    },
                                  })
                                }
                                className="px-2.5 py-1.5 bg-[#205D48] text-white font-extrabold rounded-lg text-[11px] cursor-pointer"
                              >
                                {isMarathi ? 'जमा' : 'Pay'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modals */}
      <RecordPaymentModal
        open={recordModal.open}
        onClose={() => setRecordModal({ open: false, prefill: null })}
        customers={customers}
        invoices={invoices}
        payments={payments}
        prefill={recordModal.prefill}
        onSaved={() => fetchData(true, { silent: true })}
        isMarathi={isMarathi}
      />

      <PaymentVerifyActionModal
        target={verifyTarget.payment}
        mode={verifyTarget.mode}
        onClose={() => setVerifyTarget({ payment: null, mode: null })}
        onCompleted={() => fetchData(true, { silent: true })}
        isMarathi={isMarathi}
      />

      <PaymentReceiptModal
        payment={receiptPayment}
        onClose={() => setReceiptPayment(null)}
        isMarathi={isMarathi}
      />

      <InvoicePreviewModal
        invoice={invoicePreview}
        onClose={() => setInvoicePreview(null)}
        onCollectPayment={(inv) =>
          setRecordModal({
            open: true,
            prefill: {
              customerId: inv.customerId,
              invoiceId: inv.id,
              amount: String(Number(inv.balanceDue)),
              paymentMethod: 'CASH',
              remarks: `${inv.invoiceNumber} पेमेंट`,
            },
          })
        }
        isMarathi={isMarathi}
      />

      {/* Payment Details Modal */}
      {detailPayment && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailPayment(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 border border-[#EAE3D2] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono text-stone-500">{detailPayment.paymentNumber}</div>
                <h3 className="text-base font-black text-[#123F30]">
                  {isMarathi ? 'पेमेंट तपशील' : 'Payment Details'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailPayment(null)}
                className="px-2.5 py-1 rounded-lg bg-stone-100 text-xs font-bold text-stone-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#FAF6ED] rounded-2xl p-3.5 border border-[#EAE3D2]">
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'ग्राहक' : 'Customer'}</div>
                <div className="font-extrabold text-[#123F30]">{detailPayment.customer?.name}</div>
                <div className="text-[10px] font-mono text-stone-500">{detailPayment.customer?.customerCode}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'रक्कम' : 'Amount'}</div>
                <div className="text-base font-black text-[#1F5C3D]">{formatCurrencyIN(detailPayment.amount)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'पद्धत' : 'Method'}</div>
                <div className="font-bold text-[#123F30]">{detailPayment.paymentMethod}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'स्थिती' : 'Status'}</div>
                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(detailPayment.status)}`}>
                  {getStatusLabel(detailPayment.status, isMarathi)}
                </span>
              </div>
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'UTR / संदर्भ' : 'UTR / Reference'}</div>
                <div className="font-mono text-[#123F30] break-all">{detailPayment.transactionRef || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'इनव्हॉइस' : 'Invoice'}</div>
                <div className="font-mono text-[#123F30]">{detailPayment.invoice?.invoiceNumber || (isMarathi ? 'अगाऊ जमा' : 'Advance')}</div>
              </div>
              <div className="col-span-2">
                <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'दिनांक व वेळ (IST)' : 'Date & Time (IST)'}</div>
                <div className="font-semibold text-[#123F30]">{formatTimeIST(detailPayment.createdAt, isMarathi)}</div>
              </div>
              {detailPayment.remarks && (
                <div className="col-span-2">
                  <div className="text-[10px] font-bold text-stone-500">{isMarathi ? 'शेरा' : 'Remarks'}</div>
                  <div className="font-semibold text-stone-700">{detailPayment.remarks}</div>
                </div>
              )}
              {detailPayment.rejectionReason && (
                <div className="col-span-2">
                  <div className="text-[10px] font-bold text-rose-700">{isMarathi ? 'नाकारण्याचे कारण' : 'Rejection Reason'}</div>
                  <div className="font-semibold text-rose-800">{detailPayment.rejectionReason}</div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {resolveProofUrl(detailPayment.screenshotUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    const id = detailPayment.id;
                    setDetailPayment(null);
                    openProtectedProof(id);
                  }}
                  className="px-3 py-2.5 bg-white border border-[#EAE3D2] text-[#123F30] text-xs font-extrabold rounded-xl cursor-pointer"
                >
                  {isMarathi ? 'स्क्रीनशॉट पहा' : 'View Proof'}
                </button>
              )}
              {detailPayment.status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      setVerifyTarget({ payment: target, mode: 'VERIFY' });
                    }}
                    className="flex-1 py-2.5 px-3 bg-[#1F5C3D] text-white text-xs font-extrabold rounded-xl cursor-pointer"
                  >
                    {isMarathi ? 'प्रमाणित करा' : 'Verify'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      setVerifyTarget({ payment: target, mode: 'REJECT' });
                    }}
                    className="py-2.5 px-3 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold rounded-xl cursor-pointer"
                  >
                    {isMarathi ? 'नाकारा' : 'Reject'}
                  </button>
                </>
              )}
              {detailPayment.status === 'VERIFIED' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailPayment;
                    setDetailPayment(null);
                    setReceiptPayment(target);
                  }}
                  className="flex-1 py-2.5 px-3 bg-[#F0F6F2] text-[#123F30] border border-[#CCE6D8] text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Receipt className="w-4 h-4 text-[#1F5C3D]" />
                  <span>{isMarathi ? 'पावती पहा' : 'View Receipt'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Uploaded Proof Viewer Modal (Note: Screenshot is informational only, not auto-verified) */}
      {proofPreview.open && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={closeProtectedProof}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-extrabold text-[#123F30]">
              <span>{isMarathi ? 'अपलोड केलेला पेमेंट स्क्रीनशॉट (पडताळणीसाठी)' : 'Uploaded Payment Proof'}</span>
              <button type="button" onClick={closeProtectedProof} className="px-2 py-1 rounded-lg bg-stone-100 cursor-pointer">
                ✕
              </button>
            </div>
            {proofPreview.loading ? (
              <div className="py-10 text-center text-xs text-stone-600">{isMarathi ? 'लोड होत आहे...' : 'Loading...'}</div>
            ) : proofPreview.url ? (
              <>
                <img src={proofPreview.url} alt="Payment proof" className="w-full max-h-[65vh] object-contain rounded-2xl bg-stone-50" />
                <a
                  href={proofPreview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 bg-[#F0F6F2] text-[#205D48] text-xs font-extrabold rounded-xl"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'नवीन टॅबमध्ये उघडा' : 'Open Full Image'}</span>
                </a>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
