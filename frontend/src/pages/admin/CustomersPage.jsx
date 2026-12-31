import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Users,
  UserCheck,
  Clock,
  UserX,
  CalendarClock,
  Search,
  Plus,
  Download,
  RefreshCw,
  AlertCircle,
  Eye,
  Edit3,
  CreditCard,
  Phone,
  CheckCircle2,
  MoreVertical,
  ArrowUpDown,
  X,
  MessageCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { CustomerRegistrationWizard } from '../../components/admin/CustomerRegistrationWizard';
import {
  EditCustomerModal,
  QuickCustomerPaymentModal,
  RenewSubscriptionModal,
  DeactivateCustomerModal,
} from '../../components/admin/CustomerActionModals';
import { formatDateIST, formatCurrencyIN, getStatusBadgeStyle, getStatusLabel, getLocalizedPlanName } from '../../components/admin/DashboardSections';
import { CustomersSkeleton } from '../../components/common/StatePrimitives';
import { FloatingScanCta } from '../../components/common/FloatingScanCta';

export const CustomersPage = () => {
  const { isMarathi } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();

  const [customers, setCustomers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const abortRef = useRef(null);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || 'ALL');
  const [planFilter, setPlanFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState(() => searchParams.get('paymentStatus') || 'ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageLimit, setPageLimit] = useState(20);
  const [pagination, setPagination] = useState({ totalPages: 0, total: 0, page: 1, limit: 20 });

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(() => searchParams.get('action') === 'new');
  const [editCustomer, setEditCustomer] = useState(null);
  const [payCustomer, setPayCustomer] = useState(null);
  const [renewCustomer, setRenewCustomer] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setAddModalOpen(true);
    }
    const qpPayment = searchParams.get('paymentStatus');
    if (qpPayment) setPaymentFilter(qpPayment);
    const qpStatus = searchParams.get('status');
    if (qpStatus) setStatusFilter(qpStatus);
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchCustomers = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setFetchError(null);
    try {
      const res = await api.get('/customers', {
        signal: controller.signal,
        params: {
          search: debouncedSearch || undefined,
          status: statusFilter,
          planId: planFilter,
          paymentStatus: paymentFilter === 'ALL' ? undefined : paymentFilter,
          sortBy,
          page,
          limit: pageLimit,
        },
      });
      if (controller.signal.aborted) return;
      if (res?.data) {
        setCustomers(res.data.customers || []);
        if (res.data.summary) setSummary(res.data.summary);
        if (res.data.pagination) setPagination(res.data.pagination);
      }
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || controller.signal.aborted) {
        return;
      }
      const msg = isMarathi
        ? 'ग्राहक माहिती लोड करण्यात अडचण आली. कृपया पुन्हा प्रयत्न करा.'
        : 'Failed to load customers. Please try again.';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, statusFilter, planFilter, paymentFilter, sortBy, page, pageLimit, isMarathi]);

  useEffect(() => {
    fetchCustomers();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchCustomers]);

  useEffect(() => {
    if (!openMenuId) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const onPointerDown = (e) => {
      if (!e.target?.closest?.('[data-customer-menu]')) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    api
      .get('/subscriptions/plans')
      .then((res) => {
        if (res?.data?.plans) setPlans(res.data.plans);
      })
      .catch(() => null);
  }, []);

  const handleCloseAddModal = () => {
    setAddModalOpen(false);
    if (searchParams.get('action')) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleExportCustomers = async () => {
    setExporting(true);
    try {
      await downloadProtectedFile('/reports/export/excel?type=customers', 'MessMate_Customers.xlsx');
      toast.success(isMarathi ? 'ग्राहक यादी डाउनलोड झाली!' : 'Customers exported!');
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'एक्सपोर्ट अयशस्वी.' : 'Export failed.'));
    } finally {
      setExporting(false);
    }
  };

  const handleQuickApprove = async (customerId, customerName) => {
    const previousCustomers = customers;
    const previousSummary = summary;
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? { ...c, status: 'APPROVED' } : c))
    );
    if (summary) {
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              pendingApproval: Math.max(0, Number(prev.pendingApproval || 0) - 1),
              active: Number(prev.active || 0) + 1,
            }
          : prev
      );
    }
    try {
      await api.put(`/customers/${customerId}/verify-status`, { status: 'ACTIVE' });
      toast.success(
        isMarathi
          ? `${customerName || 'ग्राहक'} यशस्वीरीत्या मंजूर करण्यात आला!`
          : `${customerName || 'Customer'} approved!`
      );
      fetchCustomers();
    } catch (err) {
      setCustomers(previousCustomers);
      setSummary(previousSummary);
      toast.error(err.message || (isMarathi ? 'मंजूर करताना त्रुटी आली.' : 'Approval failed.'));
    }
  };

  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    const targetId = deactivateTarget.id;
    const previousCustomers = customers;
    setDeactivating(true);
    setCustomers((prev) =>
      prev.map((c) => (c.id === targetId ? { ...c, status: 'INACTIVE' } : c))
    );
    try {
      await api.delete(`/customers/${targetId}`);
      toast.success(
        isMarathi
          ? 'ग्राहक निष्क्रिय केला गेला (आर्थिक व हजेरी इतिहास सुरक्षित आहे).'
          : 'Customer deactivated cleanly with history preserved.'
      );
      setDeactivateTarget(null);
      fetchCustomers();
    } catch (err) {
      setCustomers(previousCustomers);
      toast.error(err.message || (isMarathi ? 'निष्क्रिय करता आले नाही.' : 'Deactivation failed.'));
    } finally {
      setDeactivating(false);
    }
  };

  const kpiCards = [
    {
      key: 'ALL',
      label: isMarathi ? 'एकूण ग्राहक' : 'Total Customers',
      value: summary?.totalCustomers,
      desc: isMarathi ? 'सर्व नोंदणीकृत खाती' : 'All registered accounts',
      icon: Users,
      tint: 'bg-white border-[#EAE3D2] text-[#123F30]',
      iconBg: 'bg-[#F0F6F2] text-[#205D48]',
    },
    {
      key: 'ACTIVE',
      label: isMarathi ? 'सक्रिय ग्राहक' : 'Active Customers',
      value: summary?.activeCustomers,
      desc: isMarathi ? 'नियमित जेवण सभासद' : 'Currently active members',
      icon: UserCheck,
      tint: 'bg-[#F0F6F2] border-[#CCE6D8] text-[#123F30]',
      iconBg: 'bg-[#205D48] text-white',
    },
    {
      key: 'PENDING_APPROVAL',
      label: isMarathi ? 'मंजुरी प्रलंबित' : 'Pending Approvals',
      value: summary?.pendingApprovals,
      desc: isMarathi ? 'पडताळणी आवश्यक' : 'Awaiting approval',
      icon: Clock,
      tint: 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]',
      iconBg: 'bg-[#FFC94A]/50 text-[#123F30]',
    },
    {
      key: 'INACTIVE',
      label: isMarathi ? 'निष्क्रिय ग्राहक' : 'Inactive Customers',
      value: summary?.inactiveCustomers,
      desc: isMarathi ? 'बंद / इतिहास सुरक्षित' : 'Deactivated accounts',
      icon: UserX,
      tint: 'bg-stone-50 border-stone-200 text-stone-700',
      iconBg: 'bg-stone-200 text-stone-700',
    },
    {
      key: 'EXPIRING_SOON',
      label: isMarathi ? 'संपणारे सबस्क्रिप्शन' : 'Expiring Soon',
      value: summary?.expiringSubscriptions,
      desc: isMarathi ? 'पुढील ७ दिवसांत संपणार' : 'Expiring within 7 days',
      icon: CalendarClock,
      tint: 'bg-[#FFF7ED] border-[#FED7AA] text-[#9A3412]',
      iconBg: 'bg-[#FDBA74]/45 text-[#9A3412]',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6 font-sans">
      {/* 1. Header */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#123F30] tracking-tight">
            {isMarathi ? 'ग्राहक व्यवस्थापन' : 'Customer Management'}
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 font-semibold mt-0.5">
            {isMarathi
              ? 'सर्व ग्राहकांची माहिती, सबस्क्रिप्शन आणि पेमेंट एकाच ठिकाणी व्यवस्थापित करा.'
              : 'Manage all customer records, subscriptions, and balances in one place.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isMarathi ? 'नवीन ग्राहक' : 'New Customer'}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCustomers}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] bg-[#FAF6ED] hover:bg-[#F5EFE6] text-[#123F30] border border-[#EAE3D2] text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-75"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{exporting ? '...' : isMarathi ? 'एक्सेल डाउनलोड' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={fetchCustomers}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white hover:bg-[#F0F6F2] text-[#205D48] border border-[#EAE3D2] rounded-xl cursor-pointer"
            title={isMarathi ? 'रिफ्रेश करा' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 2. 5 Customer KPI Cards (Mobile Carousel -> Desktop 5-col grid) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mobile-cards-scroll admin-kpi-carousel">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          const active = statusFilter === kpi.key;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => {
                setStatusFilter(kpi.key);
                setPage(1);
              }}
              className={`text-left rounded-2xl border p-3.5 sm:p-4 shadow-xs transition-all flex flex-col justify-between min-h-[118px] cursor-pointer ${
                kpi.tint
              } ${active ? 'ring-2 ring-[#205D48] shadow-md' : 'hover:shadow-md'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-extrabold leading-snug">{kpi.label}</span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                {loading && summary === null ? (
                  <div className="h-7 w-14 rounded-lg bg-stone-200/80 animate-pulse" />
                ) : fetchError && summary === null ? (
                  <div className="text-2xl font-black tracking-tight text-stone-600">—</div>
                ) : (
                  <div className="text-2xl font-black tracking-tight">{kpi.value ?? 0}</div>
                )}
                <div className="text-[11px] font-semibold opacity-75 mt-0.5 truncate">{kpi.desc}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Search, Multi-Filters & Sorting */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-stone-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={isMarathi ? 'नाव, मोबाईल नंबर किंवा ग्राहक ID ने शोधा...' : 'Search by name, mobile, or Customer ID...'}
              className="w-full pl-9 pr-9 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-semibold text-[#123F30] focus:border-[#205D48] outline-hidden"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label={isMarathi ? 'शोध साफ करा' : 'Clear search'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-200/60 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Customer status filter"
              className="w-full px-3 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#123F30]"
            >
              <option value="ALL">{isMarathi ? 'सर्व ग्राहक' : 'All Customers'}</option>
              <option value="ACTIVE">{isMarathi ? 'सक्रिय (Active)' : 'Active'}</option>
              <option value="PENDING_APPROVAL">{isMarathi ? 'मंजुरी प्रलंबित' : 'Pending Approval'}</option>
              <option value="EXPIRING_SOON">{isMarathi ? 'लवकरच संपणारे' : 'Expiring Soon'}</option>
              <option value="PAUSED">{isMarathi ? 'तात्पुरते बंद' : 'Paused'}</option>
              <option value="INACTIVE">{isMarathi ? 'निष्क्रिय (Inactive)' : 'Inactive'}</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Subscription plan filter"
              className="w-full px-3 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#123F30]"
            >
              <option value="ALL">{isMarathi ? 'सर्व प्लॅन्स' : 'All Plans'}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {getLocalizedPlanName(p.name, isMarathi)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Payment status filter"
              className="w-full px-3 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#123F30]"
            >
              <option value="ALL">{isMarathi ? 'पेमेंट स्थिती: सर्व' : 'Payment: All'}</option>
              <option value="UNPAID">{isMarathi ? 'थकबाकी' : 'Has Balance Due'}</option>
              <option value="PAID">{isMarathi ? 'थकबाकी नाही (Paid)' : 'Fully Paid'}</option>
            </select>
          </div>

          <div className="md:col-span-2 relative">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              aria-label="Sort customers"
              className="w-full pl-8 pr-2 py-2 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#123F30]"
            >
              <option value="newest">{isMarathi ? 'नवीन नोंदणी प्रथम' : 'Recently Registered'}</option>
              <option value="oldest">{isMarathi ? 'जुनी नोंदणी प्रथम' : 'Oldest First'}</option>
              <option value="name_asc">{isMarathi ? 'नाव (A-Z)' : 'Alphabetical Name'}</option>
              <option value="outstanding_desc">{isMarathi ? 'जास्त थकबाकी प्रथम' : 'Highest Outstanding'}</option>
              <option value="expiry_asc">{isMarathi ? 'लवकर संपणारे प्रथम' : 'Subscription Expiry'}</option>
            </select>
          </div>
        </div>

        {/* Test-customer toggle (disabled until backend exposes explicit is_test field) */}
        <div className="pt-2 border-t border-[#F5EFE6] flex flex-wrap items-center justify-between gap-2">
          <label
            title={
              isMarathi
                ? 'डेटाबेसमध्ये is_test फील्ड उपलब्ध नसल्याने हा पर्याय सध्या बंद आहे.'
                : 'Unavailable until backend customer API exposes an explicit is_test flag.'
            }
            className="inline-flex items-center gap-2 text-xs font-bold text-stone-600 cursor-not-allowed select-none"
          >
            <input
              type="checkbox"
              checked={false}
              disabled
              aria-label={isMarathi ? 'चाचणी ग्राहक दाखवा' : 'Show test customers'}
              className="w-4 h-4 rounded border-stone-300 accent-[#205D48] disabled:opacity-75"
            />
            <span>{isMarathi ? 'चाचणी ग्राहक दाखवा' : 'Show test customers'}</span>
            <span className="px-2 py-0.5 rounded-full bg-stone-100 text-[10px] font-bold text-stone-500">
              {isMarathi ? 'API मध्ये अनुपलब्ध' : 'No API flag'}
            </span>
          </label>
        </div>
      </div>

      {/* 4 & 5. Desktop CRM Table & Mobile Responsive Customer Cards */}
      <div className="bg-white rounded-2xl border border-[#EAE3D2] shadow-xs overflow-visible">
        {loading ? (
          <div className="p-4">
            <CustomersSkeleton />
          </div>
        ) : fetchError ? (
          <div className="py-14 px-4 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-[#123F30]">{fetchError}</p>
            <button
              type="button"
              onClick={fetchCustomers}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-extrabold text-white bg-[#205D48] hover:bg-[#123F30] rounded-xl cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          </div>
        ) : customers.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Users className="w-10 h-10 text-stone-300 mx-auto" />
            <p className="text-sm font-bold text-[#123F30]">
              {isMarathi ? 'निवडलेल्या निकषांनुसार ग्राहक सापडले नाहीत.' : 'No customers found matching your filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDebouncedSearch('');
                setStatusFilter('ALL');
                setPlanFilter('ALL');
                setPaymentFilter('ALL');
                setSortBy('newest');
                setPage(1);
              }}
              className="px-4 py-2 text-xs font-extrabold text-[#205D48] bg-[#F0F6F2] rounded-xl cursor-pointer"
            >
              {isMarathi ? 'फिल्टर साफ करा' : 'Clear Filters'}
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Customer Cards (< lg) */}
            <div className="lg:hidden p-3 space-y-3">
              {customers.map((c) => {
                const sub = c.subscriptions?.[0];
                const subStatus = sub?.status || c.status;
                const due = Number(c.pendingBalance || 0);
                return (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-2xl border border-[#EAE3D2] bg-[#FAF6ED]/50 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link to={`/admin/customers/${c.id}`} className="shrink-0">
                          {c.profilePhoto ? (
                            <img
                              src={c.profilePhoto}
                              alt={c.name}
                              className="w-11 h-11 rounded-xl object-cover border border-[#EAE3D2]"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center font-black text-base">
                              {c.name?.charAt(0)?.toUpperCase() || 'G'}
                            </div>
                          )}
                        </Link>
                        <div className="min-w-0">
                          <Link
                            to={`/admin/customers/${c.id}`}
                            className="font-extrabold text-sm text-[#123F30] hover:text-[#205D48] truncate block"
                          >
                            {c.name}
                          </Link>
                          <div className="text-[11px] font-mono font-bold text-[#205D48]">{c.customerCode}</div>
                          <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-xs text-stone-600 font-mono mt-0.5">
                            <Phone className="w-3 h-3" />
                            <span>{c.phone}</span>
                          </a>
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${getStatusBadgeStyle(subStatus)}`}>
                        {getStatusLabel(subStatus, isMarathi)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-white border border-[#EAE3D2] text-xs">
                      <div>
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'मासिक प्लॅन' : 'Monthly Plan'}</div>
                        <div className="font-extrabold text-[#123F30] truncate">{sub?.plan?.name ? getLocalizedPlanName(sub.plan.name, isMarathi) : (isMarathi ? 'प्लॅन नाही' : 'No plan')}</div>
                        {sub?.endDate && (
                          <div className="text-[10px] text-stone-500">
                            {isMarathi ? 'वैध:' : 'Exp:'} {formatDateIST(sub.endDate, isMarathi)}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'शिल्लक बाकी' : 'Remaining Balance'}</div>
                        <div className={`font-black font-mono text-sm ${due > 0 ? 'text-[#9A3412]' : 'text-[#205D48]'}`}>
                          {formatCurrencyIN(due)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'वापरलेले डबे (महिना)' : 'Tiffins Used'}</div>
                        <div className="font-extrabold text-[#123F30] font-mono">
                          {Number(c.monthlyTiffinsUsed || 0)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'जमा रक्कम' : 'Amount Paid'}</div>
                        <div className="font-extrabold text-[#205D48] font-mono">
                          {formatCurrencyIN(c.verifiedPaidAmount || 0)}
                        </div>
                      </div>
                    </div>

                    {c.status === 'PENDING_APPROVAL' && (
                      <button
                        type="button"
                        onClick={() => handleQuickApprove(c.id, c.name)}
                        className="w-full py-2.5 px-3 min-h-[44px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isMarathi ? 'नोंदणी मंजूर करा' : 'Approve Customer'}</span>
                      </button>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-0.5 relative">
                      {due > 0 ? (
                        <button
                          type="button"
                          onClick={() => setPayCustomer(c)}
                          className="flex-1 py-2 px-3 min-h-[44px] bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                          title={isMarathi ? 'पेमेंट जमा' : 'Record Payment'}
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>{isMarathi ? 'पेमेंट भरा' : 'Record payment'}</span>
                        </button>
                      ) : (
                        <Link
                          to={`/admin/customers/${c.id}`}
                          className="flex-1 py-2 px-3 min-h-[44px] bg-[#F0F6F2] hover:bg-[#E2EFE7] text-[#123F30] border border-[#CCE6D8] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#205D48]" />
                          <span>{isMarathi ? 'तपशील पहा' : 'View Details'}</span>
                        </Link>
                      )}

                      {String(c.phone || '').replace(/\D/g, '').slice(-10).length === 10 && (
                        <a
                          href={`https://wa.me/91${String(c.phone).replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                            isMarathi
                              ? `नमस्कार ${c.name}, बारामती मेसवाला (MessMate) कडून आपली मेस माहिती तपासा.`
                              : `Hello ${c.name}, message from Baramati Messwala (MessMate).`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-emerald-50 text-[#1F5C3D] border border-[#CCE6D8] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      <div className="relative" data-customer-menu>
                        <button
                          type="button"
                          onClick={() => setOpenMenuId((prev) => (prev === c.id ? null : c.id))}
                          aria-label={isMarathi ? 'इतर पर्याय' : 'More actions'}
                          aria-expanded={openMenuId === c.id}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F0F6F2] hover:bg-[#FAF6ED] text-[#123F30] border border-[#CCE6D8] flex items-center justify-center cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {openMenuId === c.id && (
                          <div
                            role="menu"
                            className="absolute right-0 bottom-12 z-30 w-44 rounded-xl bg-white border border-[#EAE3D2] shadow-xl py-1.5 text-xs font-bold text-[#123F30]"
                          >
                            <Link
                              to={`/admin/customers/${c.id}`}
                              role="menuitem"
                              onClick={() => setOpenMenuId(null)}
                              className="flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] hover:bg-[#F0F6F2]"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#205D48]" />
                              <span>{isMarathi ? 'प्रोफाइल पहा' : 'View Profile'}</span>
                            </Link>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditCustomer(c);
                              }}
                              className="w-full flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] hover:bg-[#F0F6F2] text-left cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#205D48]" />
                              <span>{isMarathi ? 'माहिती बदला' : 'Edit Customer'}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setPayCustomer(c);
                              }}
                              className="w-full flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] hover:bg-[#F0F6F2] text-left cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-[#205D48]" />
                              <span>{isMarathi ? 'पेमेंट नोंदवा' : 'Record Payment'}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeactivateTarget(c);
                              }}
                              className="w-full flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] hover:bg-rose-50 text-[#B8322C] text-left cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>{isMarathi ? 'निष्क्रिय / हटवा' : 'Deactivate'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop CRM Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                  <tr>
                    <th className="py-3 px-4">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                    <th className="py-3 px-4">{isMarathi ? 'मासिक प्लॅन' : 'Monthly Plan'}</th>
                    <th className="py-3 px-4 text-right">{isMarathi ? 'वापरलेले डबे' : 'Tiffins Used'}</th>
                    <th className="py-3 px-4 text-right">{isMarathi ? 'जमा रक्कम' : 'Amount Paid'}</th>
                    <th className="py-3 px-4 text-right">{isMarathi ? 'शिल्लक बाकी' : 'Remaining Balance'}</th>
                    <th className="py-3 px-4">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5EFE6] text-[#123F30]">
                  {customers.map((c) => {
                    const sub = c.subscriptions?.[0];
                    const due = Number(c.pendingBalance || 0);
                    const paid = Number(c.verifiedPaidAmount || 0);
                    const tiffinsUsed = Number(c.monthlyTiffinsUsed || 0);
                    const payStatus = c.paymentStatus || (due > 0 ? 'PENDING' : 'PAID');
                    const payBadgeClass =
                      payStatus === 'PAID'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : payStatus === 'OVERDUE'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';
                    const payBadgeLabel =
                      payStatus === 'PAID'
                        ? (isMarathi ? 'पूर्ण (Paid)' : 'Paid')
                        : payStatus === 'OVERDUE'
                        ? (isMarathi ? 'मुदतबाह्य (Overdue)' : 'Overdue')
                        : (isMarathi ? 'प्रलंबित (Pending)' : 'Pending');
                    return (
                      <tr key={c.id} className="hover:bg-[#FAF6ED]/50 transition-colors">
                        <td className="py-3.5 px-4">
                          <Link to={`/admin/customers/${c.id}`} className="flex items-center gap-2.5 group">
                            {c.profilePhoto ? (
                              <img
                                src={c.profilePhoto}
                                alt={c.name}
                                className="w-9 h-9 rounded-xl object-cover border border-[#EAE3D2] shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center font-black text-xs shrink-0">
                                {c.name?.charAt(0)?.toUpperCase() || 'G'}
                              </div>
                            )}
                            <div>
                              <div className="font-extrabold group-hover:text-[#205D48]">{c.name}</div>
                              <div className="text-[10px] font-mono text-stone-600">
                                {c.customerCode} • {c.phone}
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="py-3.5 px-4">
                          {sub ? (
                            <div>
                              <div className="font-bold">{getLocalizedPlanName(sub.plan?.name, isMarathi)}</div>
                              <div className="text-[10px] text-stone-600">
                                {isMarathi ? 'वैध:' : 'Ends:'} {formatDateIST(sub.endDate, isMarathi)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-stone-600 italic">{isMarathi ? 'प्लॅन नाही' : 'No plan'}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-[#123F30]">
                          {tiffinsUsed}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-[#205D48]">
                          {formatCurrencyIN(paid)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <span className={`font-black font-mono ${due > 0 ? 'text-[#9A3412]' : 'text-[#205D48]'}`}>
                            {formatCurrencyIN(due)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col gap-1 items-start">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${payBadgeClass}`}>
                              {payBadgeLabel}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeStyle(c.status)}`}>
                              {getStatusLabel(c.status, isMarathi)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1 relative">
                            {c.status === 'PENDING_APPROVAL' && (
                              <button
                                type="button"
                                onClick={() => handleQuickApprove(c.id, c.name)}
                                className="px-2.5 py-1.5 bg-[#205D48] hover:bg-[#123F30] text-white text-[11px] font-extrabold rounded-lg cursor-pointer"
                              >
                                {isMarathi ? 'मंजूर' : 'Approve'}
                              </button>
                            )}
                            <Link
                              to={`/admin/customers/${c.id}`}
                              className="p-1.5 bg-[#F0F6F2] text-[#205D48] hover:bg-[#205D48] hover:text-white rounded-lg transition-colors"
                              title={isMarathi ? 'तपशील पहा' : 'View Details'}
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => setEditCustomer(c)}
                              className="p-1.5 text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                              title={isMarathi ? 'संपादन' : 'Edit'}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPayCustomer(c)}
                              className="p-1.5 text-[#205D48] hover:bg-[#F0F6F2] rounded-lg cursor-pointer"
                              title={isMarathi ? 'पेमेंट जमा' : 'Record Payment'}
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenewCustomer(c)}
                              className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                              title={isMarathi ? 'नूतनीकरण' : 'Renew Subscription'}
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenMenuId(openMenuId === c.id ? null : c.id)}
                              className="p-1.5 text-stone-500 hover:bg-stone-100 rounded-lg cursor-pointer"
                              title={isMarathi ? 'अधिक पर्याय' : 'More Options'}
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openMenuId === c.id && (
                              <div className="absolute right-0 top-9 z-30 w-44 bg-white rounded-xl border border-[#EAE3D2] shadow-lg py-1 text-left">
                                <Link
                                  to={`/admin/customers/${c.id}`}
                                  onClick={() => setOpenMenuId(null)}
                                  className="block px-3 py-2 text-xs font-bold text-[#123F30] hover:bg-[#F0F6F2]"
                                >
                                  {isMarathi ? 'संपूर्ण प्रोफाइल व QR' : 'Full Profile & QR'}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setDeactivateTarget(c);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                                >
                                  {isMarathi ? 'ग्राहक निष्क्रिय करा' : 'Deactivate Customer'}
                                </button>
                              </div>
                            )}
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

        {/* Pagination */}
        {!loading && !fetchError && pagination.total > 0 && (
          <div className="px-4 py-3 border-t border-[#F5EFE6] flex flex-wrap items-center justify-between gap-3 text-xs text-stone-700 font-bold">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                {isMarathi
                  ? `पान ${page} / ${Math.max(1, pagination.totalPages)} (एकूण ${pagination.total} ग्राहक)`
                  : `Page ${page} of ${Math.max(1, pagination.totalPages)} (${pagination.total} total)`}
              </span>
              <select
                value={pageLimit}
                onChange={(e) => {
                  setPageLimit(Number(e.target.value));
                  setPage(1);
                }}
                aria-label={isMarathi ? 'प्रति पान ग्राहक संख्या' : 'Rows per page'}
                className="px-2 py-1 bg-[#FAF6ED] border border-[#EAE3D2] rounded-lg text-xs font-bold text-[#123F30]"
              >
                <option value={10}>{isMarathi ? '10 प्रति पान' : '10 / page'}</option>
                <option value={20}>{isMarathi ? '20 प्रति पान' : '20 / page'}</option>
                <option value={50}>{isMarathi ? '50 प्रति पान' : '50 / page'}</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 min-h-[36px] bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] rounded-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isMarathi ? 'मागे' : 'Previous'}
              </button>
              <button
                type="button"
                disabled={page >= Math.max(1, pagination.totalPages)}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 min-h-[36px] bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] rounded-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isMarathi ? 'पुढे' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <CustomerRegistrationWizard
        open={addModalOpen}
        onClose={handleCloseAddModal}
        plans={plans}
        onCreated={() => fetchCustomers()}
        isMarathi={isMarathi}
      />

      <EditCustomerModal
        customer={editCustomer}
        open={Boolean(editCustomer)}
        onClose={() => setEditCustomer(null)}
        onSaved={fetchCustomers}
        isMarathi={isMarathi}
      />

      <QuickCustomerPaymentModal
        customer={payCustomer}
        open={Boolean(payCustomer)}
        onClose={() => setPayCustomer(null)}
        onSaved={fetchCustomers}
        isMarathi={isMarathi}
      />

      <RenewSubscriptionModal
        customer={renewCustomer}
        plans={plans}
        open={Boolean(renewCustomer)}
        onClose={() => setRenewCustomer(null)}
        onSaved={fetchCustomers}
        isMarathi={isMarathi}
      />

      <DeactivateCustomerModal
        customer={deactivateTarget}
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivateConfirm}
        loading={deactivating}
        isMarathi={isMarathi}
      />

      <FloatingScanCta to="/admin/qr-scanner" variant="amber" />
    </div>
  );
};
