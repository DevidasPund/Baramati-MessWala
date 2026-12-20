import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  CheckCircle,
  XCircle,
  AlertTriangle,
  AlertCircle,
  RotateCcw,
  Search,
  Phone,
  MapPin,
  Calendar,
  RefreshCw,
  Clock,
  KeyRound,
  CreditCard,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateDDMMYYYY } from '../../utils/date';
import { getStatusLabel } from '../../components/admin/DashboardSections';
import { QuickCustomerPaymentModal } from '../../components/admin/CustomerActionModals';

const formatLocalizedReason = (rawReason, isMarathi) => {
  if (!rawReason) return '';
  const trimmed = String(rawReason).trim();
  const match = /^Action marked as ([A-Z_]+) by owner$/i.exec(trimmed);
  if (match) {
    const statusCode = match[1].toUpperCase();
    if (statusCode === 'REJECTED') {
      return isMarathi ? 'मालकाने नोंदणी नाकारली' : 'Rejected by owner';
    }
    if (statusCode === 'SUSPENDED') {
      return isMarathi ? 'मालकाने खाते स्थगित केले' : 'Suspended by owner';
    }
    if (statusCode === 'APPROVED' || statusCode === 'ACTIVE') {
      return isMarathi ? 'मालकाने मंजूर केले' : 'Approved by owner';
    }
    return isMarathi
      ? `मालकाने स्थिती '${getStatusLabel(statusCode, true)}' केली`
      : `Marked as ${getStatusLabel(statusCode, false)} by owner`;
  }
  return trimmed;
};

export const CustomerVerificationPage = () => {
  const { isMarathi } = useLanguage();
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [actionModal, setActionModal] = useState({ open: false, type: null, reason: '' });
  const [passwordModal, setPasswordModal] = useState({ open: false, newPassword: '' });
  const [paymentModalCustomer, setPaymentModalCustomer] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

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
          page,
          limit: 20,
          search: debouncedSearch || undefined,
          status: filterStatus === 'ALL' ? undefined : filterStatus,
          sortBy: 'newest',
        },
      });
      if (controller.signal.aborted) return;
      if (res?.data?.customers) {
        // Put PENDING_APPROVAL registrations first within the current page
        const sorted = [...res.data.customers].sort((a, b) => {
          if (a.status === 'PENDING_APPROVAL' && b.status !== 'PENDING_APPROVAL') return -1;
          if (a.status !== 'PENDING_APPROVAL' && b.status === 'PENDING_APPROVAL') return 1;
          return 0;
        });
        setCustomers(sorted);
        if (res.data.summary) setSummary(res.data.summary);
        if (res.data.pagination) setPagination(res.data.pagination);
        setHasLoaded(true);
      }
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || controller.signal.aborted) {
        return;
      }
      const msg = isMarathi
        ? 'ग्राहक माहिती लोड करताना त्रुटी आली. कृपया पुन्हा प्रयत्न करा.'
        : 'Failed to load verification list. Please try again.';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, filterStatus, isMarathi]);

  useEffect(() => {
    fetchCustomers();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchCustomers]);

  const handleStatusChange = async (customerId, targetStatus, reason = '') => {
    setActionLoading(true);
    try {
      await api.put(`/customers/${customerId}/verify-status`, {
        status: targetStatus,
        reason,
      });
      const localizedStatus = getStatusLabel(targetStatus, isMarathi);
      toast.success(
        isMarathi
          ? `ग्राहक स्थिती यशस्वीरीत्या '${localizedStatus}' म्हणून नोंदवली.`
          : `Customer status updated to '${localizedStatus}'.`
      );
      setActionModal({ open: false, type: null, reason: '' });
      fetchCustomers();
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'स्थिती बदलताना त्रुटी आली.' : 'Failed to update status.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleManualVerifyPhone = async (customerId) => {
    setActionLoading(true);
    try {
      await api.post(`/customers/${customerId}/manual-verify-phone`);
      toast.success(
        isMarathi ? 'ग्राहकाचा मोबाइल नंबर प्रमाणित करण्यात आला.' : 'Customer mobile number verified.'
      );
      fetchCustomers();
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'मोबाइल प्रमाणीकरणात त्रुटी आली.' : 'Failed to verify mobile number.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!passwordModal.newPassword || passwordModal.newPassword.trim().length < 6) {
      toast.error(
        isMarathi
          ? 'किमान ६ अक्षरे किंवा अंकांचा नवीन पासवर्ड प्रविष्ट करा.'
          : 'Please enter a new password of at least 6 characters.'
      );
      return;
    }
    setActionLoading(true);
    try {
      await api.post(`/customers/${selectedCustomer.id}/reset-password`, {
        newPassword: passwordModal.newPassword.trim(),
      });
      toast.success(
        isMarathi ? 'ग्राहकाचा पासवर्ड यशस्वीरीत्या बदलण्यात आला.' : 'Customer password updated successfully.'
      );
      setPasswordModal({ open: false, newPassword: '' });
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'पासवर्ड बदलताना त्रुटी आली.' : 'Failed to reset password.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const filtered = customers;

  const pendingCount = summary?.pendingApprovals ?? customers.filter((c) => c.status === 'PENDING_APPROVAL').length;
  const approvedCount = summary?.activeCustomers ?? customers.filter((c) => c.status === 'APPROVED' || c.status === 'ACTIVE').length;
  const suspendedCount = customers.filter((c) => c.status === 'SUSPENDED').length;
  const rejectedCount = customers.filter((c) => c.status === 'REJECTED').length;

  const renderCount = (count, colorClass) => {
    if (loading && !hasLoaded) {
      return <div className="h-7 w-10 rounded-lg bg-stone-200/80 animate-pulse mt-1" />;
    }
    if (fetchError && !hasLoaded) {
      return <div className="text-lg sm:text-2xl font-black text-stone-600 mt-0.5 sm:mt-1">—</div>;
    }
    return <div className={`text-lg sm:text-2xl font-black mt-0.5 sm:mt-1 ${colorClass}`}>{count}</div>;
  };

  const filterLabels = {
    ALL: isMarathi ? 'सर्व' : 'All',
    PENDING_APPROVAL: isMarathi ? 'प्रलंबित' : 'Pending',
    APPROVED: isMarathi ? 'मंजूर' : 'Approved',
    SUSPENDED: isMarathi ? 'स्थगित' : 'Suspended',
    REJECTED: isMarathi ? 'नाकारलेले' : 'Rejected',
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#2D312E] flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#205D48]" />
            <span>{isMarathi ? 'ग्राहक पडताळणी व मंजुरी' : 'Customer Verification & Approval'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isMarathi
              ? 'नवीन नोंदणीकृत ग्राहकांची तपासणी, मंजुरी, निलंबन आणि मोबाइल प्रमाणीकरण.'
              : 'Review registrations, approve active members, suspend accounts, and verify mobile numbers.'}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCustomers}
          className="self-start sm:self-auto flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] bg-[#205D48] text-white rounded-xl text-xs font-bold shadow-xs hover:bg-[#184837] active:scale-95 transition-all cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isMarathi ? 'रिफ्रेश' : 'Refresh'}</span>
        </button>
      </div>

      {/* 4 Status KPI Counters */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 mobile-cards-scroll mobile-cards-scroll-compact">
        <button
          type="button"
          onClick={() => setFilterStatus('PENDING_APPROVAL')}
          className={`p-3 sm:p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterStatus === 'PENDING_APPROVAL'
              ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300'
              : 'bg-white border-amber-200 hover:border-amber-300'
          }`}
        >
          <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'मंजुरी प्रलंबित' : 'Pending Approval'}</span>
          </div>
          {renderCount(pendingCount, 'text-amber-900')}
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus('APPROVED')}
          className={`p-3 sm:p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterStatus === 'APPROVED'
              ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-300'
              : 'bg-white border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'मंजूर ग्राहक' : 'Approved Customers'}</span>
          </div>
          {renderCount(approvedCount, 'text-emerald-900')}
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus('SUSPENDED')}
          className={`p-3 sm:p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterStatus === 'SUSPENDED'
              ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-300'
              : 'bg-white border-orange-200 hover:border-orange-300'
          }`}
        >
          <div className="text-[11px] font-bold text-orange-700 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'स्थगित' : 'Suspended'}</span>
          </div>
          {renderCount(suspendedCount, 'text-orange-900')}
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus('REJECTED')}
          className={`p-3 sm:p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterStatus === 'REJECTED'
              ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-300'
              : 'bg-white border-rose-200 hover:border-rose-300'
          }`}
        >
          <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'नाकारलेले' : 'Rejected'}</span>
          </div>
          {renderCount(rejectedCount, 'text-rose-900')}
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-2xl border border-[#EAE3D2] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder={
              isMarathi
                ? 'नावाने, मोबाइल नंबरने किंवा ग्राहक कोडने शोधा...'
                : 'Search by name, mobile, or Customer ID...'
            }
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205D48]/30"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {['ALL', 'PENDING_APPROVAL', 'APPROVED', 'SUSPENDED', 'REJECTED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setFilterStatus(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                filterStatus === st
                  ? 'bg-[#205D48] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {filterLabels[st]}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Verification Cards List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white p-4 rounded-2xl border border-slate-200 animate-pulse h-36" />
          ))}
        </div>
      ) : fetchError ? (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <div className="font-bold text-slate-800 text-sm">{fetchError}</div>
          <button
            type="button"
            onClick={fetchCustomers}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <ShieldCheck className="w-10 h-10 text-slate-500 mx-auto" />
          <div className="font-bold text-slate-700 text-sm">
            {isMarathi ? 'कोणतेही ग्राहक आढळले नाहीत.' : 'No matching customers found.'}
          </div>
          <p className="text-xs text-slate-600">
            {isMarathi
              ? 'निवडलेल्या फिल्टरनुसार सध्या कोणतीही नोंदणी नाही.'
              : 'There are no customer records under the selected filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((cust) => {
            const isPending = cust.status === 'PENDING_APPROVAL';
            const isApproved = cust.status === 'APPROVED' || cust.status === 'ACTIVE';
            const isSuspended = cust.status === 'SUSPENDED';
            const isRejected = cust.status === 'REJECTED';
            const localizedReason = formatLocalizedReason(cust.rejectionReason, isMarathi);

            return (
              <div
                key={cust.id}
                className="bg-white rounded-2xl p-4 border border-[#EAE3D2] shadow-xs flex flex-col justify-between space-y-3 hover:border-[#205D48]/40 transition-all"
              >
                {/* Header: Name, CustomerCode, Status */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm sm:text-base text-slate-900">{cust.name}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md font-bold">
                        {cust.customerCode}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      <span>
                        {isMarathi ? 'नोंदणी:' : 'Registered:'} {formatDateDDMMYYYY(cust.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    className={`text-[10px] px-2.5 py-1 rounded-full font-bold flex items-center gap-1 shrink-0 ${
                      isPending
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : isApproved
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : isSuspended
                        ? 'bg-orange-100 text-orange-800 border border-orange-300'
                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                    }`}
                  >
                    {isPending
                      ? isMarathi
                        ? 'मंजुरी प्रलंबित'
                        : 'Pending Approval'
                      : isApproved
                      ? isMarathi
                        ? 'मंजूर'
                        : 'Approved'
                      : isSuspended
                      ? isMarathi
                        ? 'स्थगित'
                        : 'Suspended'
                      : isMarathi
                      ? 'नाकारलेले'
                      : 'Rejected'}
                  </span>
                </div>

                {/* Info Grid */}
                <div className="space-y-1 text-xs text-slate-600 bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Phone className="w-3.5 h-3.5 text-slate-600" />
                      <span>{cust.phone}</span>
                    </span>
                    {cust.phoneVerified ? (
                      <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                        <CheckCircle className="w-3 h-3" />
                        <span>{isMarathi ? 'प्रमाणित' : 'Verified'}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleManualVerifyPhone(cust.id)}
                        className="text-[10px] text-blue-600 hover:underline font-bold cursor-pointer"
                      >
                        {isMarathi ? 'फोन प्रमाणित करा' : 'Verify Phone'}
                      </button>
                    )}
                  </div>

                  {cust.address && (
                    <div className="flex items-start gap-1.5 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" />
                      <span className="truncate">{cust.address}</span>
                    </div>
                  )}

                  {localizedReason && (
                    <div className="text-[11px] text-rose-600 font-medium pt-1">
                      {isMarathi ? 'कारण:' : 'Reason:'} {localizedReason}
                    </div>
                  )}

                  {(() => {
                    const custPayments = Array.isArray(cust.payments) ? cust.payments : [];
                    const hasVerified = custPayments.some((p) => p.status === 'VERIFIED');
                    const hasPending = custPayments.some((p) => p.status === 'PENDING');
                    const hasRejected = custPayments.some((p) => p.status === 'REJECTED');
                    const latestPay = custPayments[0];
                    return (
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                        <span className="text-[11px] font-bold text-slate-600">
                          {isMarathi ? 'नोंदणी पेमेंट:' : 'Payment:'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            hasVerified
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : hasPending
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : hasRejected
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {hasVerified
                            ? isMarathi ? 'प्रमाणित' : 'Verified'
                            : hasPending
                            ? isMarathi ? 'पडताळणी प्रलंबित' : 'Pending Verification'
                            : hasRejected
                            ? isMarathi ? 'नाकारलेले' : 'Rejected'
                            : isMarathi ? 'पेमेंट नाही' : 'No Payment'}
                          {latestPay?.amount ? ` (₹${Number(latestPay.amount).toLocaleString('en-IN')})` : ''}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {/* Owner Actions Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                  {isPending && !(Array.isArray(cust.payments) && cust.payments.some((p) => p.status === 'VERIFIED')) && (
                    <button
                      type="button"
                      onClick={() => setPaymentModalCustomer(cust)}
                      className="w-full min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#F2B632] hover:bg-[#e5a822] text-[#1B2B22] rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'पेमेंट नोंदवा व प्रमाणित करा' : 'Record & Verify Payment'}</span>
                    </button>
                  )}

                  {!isApproved && !isSuspended && !isRejected && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(cust.id, 'APPROVED')}
                      className="flex-1 min-h-[36px] flex items-center justify-center gap-1 px-3 py-1.5 bg-[#205D48] hover:bg-[#184837] text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'मंजूर करा' : 'Approve'}</span>
                    </button>
                  )}

                  {isPending && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(cust);
                        setActionModal({ open: true, type: 'REJECTED', reason: '' });
                      }}
                      className="min-h-[36px] flex items-center justify-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'नाकारा' : 'Reject'}</span>
                    </button>
                  )}

                  {isApproved && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(cust);
                        setActionModal({ open: true, type: 'SUSPENDED', reason: '' });
                      }}
                      className="flex-1 min-h-[36px] flex items-center justify-center gap-1 px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'स्थगित करा' : 'Suspend'}</span>
                    </button>
                  )}

                  {(isSuspended || isRejected) && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(cust.id, 'APPROVED')}
                      className="flex-1 min-h-[36px] flex items-center justify-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'पुन्हा सक्रिय करा' : 'Reactivate'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(cust);
                      setPasswordModal({ open: true, newPassword: '' });
                    }}
                    title={isMarathi ? 'पासवर्ड रीसेट करा' : 'Reset Password'}
                    className="min-h-[36px] p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && !fetchError && pagination.totalPages > 1 && (
        <div className="bg-white rounded-2xl border border-[#EAE3D2] px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-700">
          <span>
            {isMarathi
              ? `पान ${page} / ${pagination.totalPages} (${pagination.total})`
              : `Page ${page} of ${pagination.totalPages} (${pagination.total})`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-60 cursor-pointer"
            >
              {isMarathi ? 'मागे' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-60 cursor-pointer"
            >
              {isMarathi ? 'पुढे' : 'Next'}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Reject / Suspend */}
      {actionModal.open && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl border border-slate-200">
            <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <span>
                {actionModal.type === 'REJECTED'
                  ? isMarathi
                    ? 'नोंदणी नाकारण्याची खात्री'
                    : 'Confirm Rejection'
                  : isMarathi
                  ? 'खाते स्थगित करण्याची खात्री'
                  : 'Confirm Suspension'}
              </span>
            </h3>

            <p className="text-xs text-slate-600">
              {isMarathi ? (
                <>
                  ग्राहक <span className="font-bold text-slate-900">{selectedCustomer.name}</span> साठी ही कृती लागू
                  करण्यापूर्वी कृपया कारण नमूद करा:
                </>
              ) : (
                <>
                  Please enter a reason before updating{' '}
                  <span className="font-bold text-slate-900">{selectedCustomer.name}</span>:
                </>
              )}
            </p>

            <input
              type="text"
              value={actionModal.reason}
              onChange={(e) => setActionModal({ ...actionModal, reason: e.target.value })}
              placeholder={
                isMarathi
                  ? 'कारणाचा तपशील (उदा. पत्ता अपूर्ण, देय बाकी, इत्यादी)...'
                  : 'Reason details (e.g., incomplete address, unpaid balance)...'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#205D48]/30"
            />

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal({ open: false, type: null, reason: '' })}
                className="flex-1 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                {isMarathi ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleStatusChange(selectedCustomer.id, actionModal.type, actionModal.reason)}
                className={`flex-1 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                  actionModal.type === 'REJECTED'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-orange-600 hover:bg-orange-700'
                }`}
              >
                {actionLoading ? (isMarathi ? 'प्रक्रिया सुरू...' : 'Processing...') : isMarathi ? 'पुष्टी करा' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {passwordModal.open && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl border border-slate-200">
            <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#205D48]" />
              <span>{isMarathi ? 'पासवर्ड रीसेट करा' : 'Reset Password'}</span>
            </h3>

            <p className="text-xs text-slate-600">
              {isMarathi ? (
                <>
                  ग्राहक <span className="font-bold text-slate-900">{selectedCustomer.name}</span> साठी नवीन पासवर्ड
                  प्रविष्ट करा (किमान ६ अक्षरे; ग्राहकास पुढील लॉगिनवर तो बदलावा लागेल):
                </>
              ) : (
                <>
                  Enter a temporary password (minimum 6 characters) for{' '}
                  <span className="font-bold text-slate-900">{selectedCustomer.name}</span> (they will be required to change it on next login):
                </>
              )}
            </p>

            <input
              type="password"
              value={passwordModal.newPassword}
              onChange={(e) => setPasswordModal({ ...passwordModal, newPassword: e.target.value })}
              placeholder={isMarathi ? 'किमान ६ अक्षरे / अंक' : 'Minimum 6 characters'}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#205D48]/30"
            />

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPasswordModal({ open: false, newPassword: '' })}
                className="flex-1 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                {isMarathi ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleResetPassword}
                className="flex-1 py-2 text-xs font-bold text-white bg-[#205D48] hover:bg-[#184837] rounded-xl cursor-pointer"
              >
                {actionLoading ? (isMarathi ? 'जतन होत आहे...' : 'Saving...') : isMarathi ? 'पासवर्ड जतन करा' : 'Save Password'}
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickCustomerPaymentModal
        customer={paymentModalCustomer}
        open={Boolean(paymentModalCustomer)}
        onClose={() => setPaymentModalCustomer(null)}
        onSaved={fetchCustomers}
        isMarathi={isMarathi}
      />
    </div>
  );
};
