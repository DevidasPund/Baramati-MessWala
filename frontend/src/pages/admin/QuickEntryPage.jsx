import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  User,
  CalendarCheck,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Coffee,
  Utensils,
  Moon,
  Clock,
  CreditCard,
  Banknote,
  Building2,
  RefreshCw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

const getTodayISTStr = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getDefaultMealIST = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = parseInt(parts.find((p) => p.type === 'hour')?.value || '12', 10);
  if (hour >= 6 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 16) return 'LUNCH';
  return 'DINNER';
};

const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const makeIdempotencyKey = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `qe_${crypto.randomUUID()}`;
  }
  return `qe_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const SUB_STATUS_BADGES = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING: 'bg-blue-50 text-blue-700 border-blue-200',
  EXPIRED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  NONE: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const QuickEntryPage = () => {
  const { user } = useAuth();
  const { t, isMarathi } = useLanguage();
  const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(user?.role);

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Selected Customer Summary State
  const [selectedId, setSelectedId] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Attendance Form State
  const [attDate, setAttDate] = useState(() => getTodayISTStr());
  const [attMeal, setAttMeal] = useState(() => getDefaultMealIST());
  const [confirmAttOpen, setConfirmAttOpen] = useState(false);
  const [submittingAtt, setSubmittingAtt] = useState(false);
  const [attFeedback, setAttFeedback] = useState(null);

  // Payment Form State
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH'); // CASH | UPI | BANK_TRANSFER
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayISTStr());
  const [payRemarks, setPayRemarks] = useState('');
  const [confirmPayOpen, setConfirmPayOpen] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payFeedback, setPayFeedback] = useState(null);
  const idempotencyKeyRef = useRef(makeIdempotencyKey());

  // Debounced Customer Search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchError(null);
      setHasSearched(false);
      return undefined;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      setHasSearched(true);
      try {
        const res = await api.get('/quick-entry/search', {
          params: { q, limit: 10 },
        });
        setSearchResults(res?.data?.customers || []);
      } catch (err) {
        setSearchResults([]);
        setSearchError(err?.message || (isMarathi ? 'शोधताना अडचण आली' : 'Failed to search customers'));
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, isMarathi]);

  const loadCustomerSummary = useCallback(async (customerId, silent = false) => {
    if (!customerId) return;
    if (!silent) setLoadingSummary(true);
    try {
      const res = await api.get(`/quick-entry/customers/${customerId}`);
      if (res?.data) {
        setSummary(res.data);
        const openInvoices = res.data.balance?.openInvoices || [];
        setPayInvoiceId((prev) => {
          if (prev && openInvoices.some((inv) => inv.id === prev)) return prev;
          return openInvoices[0]?.id || '';
        });
      }
    } catch (err) {
      if (!silent) {
        toast.error(err?.message || (isMarathi ? 'ग्राहक माहिती लोड झाली नाही' : 'Failed to load customer summary'));
      }
    } finally {
      if (!silent) setLoadingSummary(false);
    }
  }, [isMarathi]);

  const handleSelectCustomer = (cust) => {
    setSelectedId(cust.id);
    setAttFeedback(null);
    setPayFeedback(null);
    setConfirmAttOpen(false);
    setConfirmPayOpen(false);
    setPayAmount('');
    setPayRef('');
    setPayRemarks('');
    idempotencyKeyRef.current = makeIdempotencyKey();
    loadCustomerSummary(cust.id, false);
  };

  // Real-time SSE Sync for selected customer across sessions
  const handleRealtimeEvent = useCallback(
    (evt) => {
      if (!selectedId) return;
      if (!evt?.customerId || evt.customerId === selectedId) {
        loadCustomerSummary(selectedId, true);
      }
    },
    [selectedId, loadCustomerSummary]
  );

  const { isLive } = useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: handleRealtimeEvent,
    onPaymentEvent: handleRealtimeEvent,
    onReconnect: useCallback(() => {
      if (selectedId) loadCustomerSummary(selectedId, true);
    }, [selectedId, loadCustomerSummary]),
  });

  // Add Attendance Submit (after confirmation)
  const handleConfirmAttendance = async () => {
    if (!selectedId || submittingAtt) return;
    setSubmittingAtt(true);
    setAttFeedback(null);
    try {
      const res = await api.post('/quick-entry/attendance', {
        customerId: selectedId,
        mealType: attMeal,
        date: attDate,
      });
      if (res?.data?.summary) {
        setSummary(res.data.summary);
      } else {
        await loadCustomerSummary(selectedId, true);
      }
      const successMsg = isMarathi
        ? 'हजेरी यशस्वीरीत्या नोंदवली गेली!'
        : res?.message || 'Attendance added successfully.';
      setAttFeedback({ type: 'success', text: successMsg });
      setConfirmAttOpen(false);
      toast.success(successMsg);
    } catch (err) {
      const errMsg = err?.message || (isMarathi ? 'हजेरी नोंदवता आली नाही' : 'Failed to record attendance');
      setAttFeedback({
        type: err?.code === 'ALREADY_MARKED' ? 'warning' : 'error',
        text: errMsg,
      });
      setConfirmAttOpen(false);
      toast.error(errMsg);
    } finally {
      setSubmittingAtt(false);
    }
  };

  // Add Payment Submit (after confirmation, with idempotency key)
  const handleConfirmPayment = async () => {
    if (!selectedId || submittingPay) return;
    const numericAmt = Number(payAmount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      toast.error(isMarathi ? 'कृपया वैध रक्कम टाका' : 'Please enter a valid positive amount');
      setConfirmPayOpen(false);
      return;
    }

    setSubmittingPay(true);
    setPayFeedback(null);
    try {
      const res = await api.post(
        '/quick-entry/payments',
        {
          customerId: selectedId,
          invoiceId: payInvoiceId || undefined,
          amount: numericAmt,
          paymentMethod: payMethod,
          transactionRef: payRef.trim() || undefined,
          paymentDate: payDate,
          remarks: payRemarks.trim() || undefined,
          idempotencyKey: idempotencyKeyRef.current,
        },
        {
          headers: { 'Idempotency-Key': idempotencyKeyRef.current },
        }
      );

      if (res?.data?.summary) {
        setSummary(res.data.summary);
      } else {
        await loadCustomerSummary(selectedId, true);
      }

      const isVerified = res?.data?.payment?.status === 'VERIFIED';
      const successMsg = isVerified
        ? isMarathi
          ? 'पेमेंट जमा व प्रमाणित केले गेले!'
          : 'Payment recorded and verified.'
        : isMarathi
        ? 'पेमेंट प्रलंबित म्हणून नोंदवले (मालकाच्या मंजुरीची प्रतीक्षा).'
        : 'Payment recorded as PENDING admin verification.';

      setPayFeedback({ type: 'success', text: successMsg });
      setConfirmPayOpen(false);
      setPayAmount('');
      setPayRef('');
      setPayRemarks('');
      idempotencyKeyRef.current = makeIdempotencyKey();
      toast.success(successMsg);
    } catch (err) {
      const errMsg = err?.message || (isMarathi ? 'पेमेंट नोंदवता आले नाही' : 'Failed to record payment');
      setPayFeedback({ type: 'error', text: errMsg });
      setConfirmPayOpen(false);
      toast.error(errMsg);
    } finally {
      setSubmittingPay(false);
    }
  };

  const customer = summary?.customer;
  const sub = summary?.subscription;
  const balance = summary?.balance;
  const todayAtt = summary?.todayAttendance;
  const subStatus = sub?.status || 'NONE';

  const mealOptions = [
    { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast', icon: Coffee },
    { id: 'LUNCH', label: isMarathi ? 'दुपारचे जेवण' : 'Lunch', icon: Utensils },
    { id: 'DINNER', label: isMarathi ? 'रात्रीचे जेवण' : 'Dinner', icon: Moon },
  ];

  const paymentModes = [
    { id: 'CASH', label: isMarathi ? 'रोख (Cash)' : 'Cash', icon: Banknote },
    { id: 'UPI', label: 'UPI', icon: CreditCard },
    { id: 'BANK_TRANSFER', label: isMarathi ? 'बँक ट्रान्सफर' : 'Bank Transfer', icon: Building2 },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-12">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#123F30] via-[#1B523F] to-[#205D48] text-white rounded-3xl p-5 sm:p-6 shadow-md border border-[#205D48]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[#FFC94A] text-[11px] font-extrabold">
            <Zap className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'काउंटर व अ‍ॅडमिन' : 'Counter & Admin'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">{t('quickEntry.title')}</h1>
          <p className="text-xs sm:text-sm text-emerald-100/85">{t('quickEntry.subtitle')}</p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold self-start sm:self-center ${
            isLive
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-300 animate-pulse' : 'bg-amber-300'}`} />
          <span>{t('quickEntry.liveSync')}</span>
        </span>
      </div>

      {/* 1. Top Customer Search Box */}
      <section className="bg-white rounded-3xl p-4 sm:p-5 border border-[#EAE3D2] shadow-2xs space-y-3">
        <label htmlFor="quick-entry-search" className="block text-xs font-extrabold uppercase tracking-wider text-[#24352D]">
          {t('quickEntry.searchLabel')}
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-[#758179] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="quick-entry-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('quickEntry.searchPlaceholder')}
            className="w-full pl-10 pr-10 py-3 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-2xl text-sm font-medium text-[#24352D] focus:outline-none focus:border-[#205D48] focus:bg-white transition-colors min-h-[48px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#758179] hover:text-[#24352D]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Search States */}
        {searching && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#758179] py-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#205D48]" />
            <span>{isMarathi ? 'ग्राहक शोधत आहे...' : 'Searching customers...'}</span>
          </div>
        )}

        {searchError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {!searching && !searchError && hasSearched && searchResults.length === 0 && (
          <div className="p-4 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] text-center text-xs font-bold text-[#758179]">
            {t('quickEntry.searchEmpty')}
          </div>
        )}

        {!searching && searchResults.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-64 overflow-y-auto">
            {searchResults.map((item) => {
              const isSelected = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCustomer(item)}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-[#205D48] text-white border-[#123F30] shadow-sm'
                      : 'bg-[#FAF6ED]/50 hover:bg-[#FAF6ED] text-[#24352D] border-[#EAE3D2]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm truncate">{item.name}</div>
                    <div className={`text-[11px] font-mono truncate ${isSelected ? 'text-emerald-100' : 'text-[#758179]'}`}>
                      {item.customerCode} • {item.maskedPhone || item.phone}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        isSelected
                          ? 'bg-white/15 text-white border-white/25'
                          : SUB_STATUS_BADGES[item.subscriptionStatus] || SUB_STATUS_BADGES.NONE
                      }`}
                    >
                      {item.planName || item.subscriptionStatus}
                    </span>
                    {item.todayMeals?.length > 0 && (
                      <div className={`text-[10px] font-bold ${isSelected ? 'text-[#FFC94A]' : 'text-emerald-700'}`}>
                        ✔ {item.todayMeals.join(', ')}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Prompt to Select Customer */}
      {!selectedId && (
        <div className="bg-white rounded-3xl p-10 border border-dashed border-[#EAE3D2] text-center space-y-2 text-[#758179]">
          <User className="w-10 h-10 mx-auto text-[#205D48]/50" />
          <p className="text-sm font-bold text-[#24352D]">{t('quickEntry.selectPrompt')}</p>
        </div>
      )}

      {/* Loading Selected Summary */}
      {selectedId && loadingSummary && !summary && (
        <div className="bg-white rounded-3xl p-8 border border-[#EAE3D2] text-center text-xs font-bold text-[#758179] flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-[#205D48]" />
          <span>{t('common.loading')}</span>
        </div>
      )}

      {/* 2. Customer Summary + Two Actions */}
      {selectedId && customer && (
        <>
          <section
            aria-label="Selected customer summary"
            className="bg-white rounded-3xl p-5 sm:p-6 border border-[#EAE3D2] shadow-2xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F2ECE0]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#205D48] text-white font-black text-lg flex items-center justify-center shrink-0">
                  {customer.name?.charAt(0)?.toUpperCase() || 'M'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-black text-[#24352D] truncate">{customer.name}</h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {customer.status}
                    </span>
                  </div>
                  <p className="text-xs font-mono font-bold text-[#758179] mt-0.5">
                    {customer.customerCode} • {customer.maskedPhone}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${SUB_STATUS_BADGES[subStatus] || SUB_STATUS_BADGES.NONE}`}>
                  {sub?.plan?.name ? `${sub.plan.name} (${subStatus})` : t('quickEntry.noPlan')}
                </span>
                <button
                  type="button"
                  onClick={() => loadCustomerSummary(selectedId, false)}
                  className="p-2 rounded-xl bg-[#FAF6ED] hover:bg-[#EAE3D2] text-[#24352D] border border-[#EAE3D2] cursor-pointer"
                  title={t('common.refresh')}
                >
                  <RefreshCw className={`w-4 h-4 ${loadingSummary ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Balance & Today's Attendance Summary Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{t('quickEntry.outstandingDue')}</div>
                <div className={`text-lg sm:text-xl font-black mt-0.5 ${Number(balance?.remainingBalance || 0) > 0 ? 'text-[#D94A43]' : 'text-[#21865B]'}`}>
                  {formatINR(balance?.remainingBalance || 0)}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{t('quickEntry.advanceBalance')}</div>
                <div className="text-lg sm:text-xl font-black text-[#205D48] mt-0.5">
                  {formatINR(balance?.advanceBalance || 0)}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{t('quickEntry.paidThisMonth')}</div>
                <div className="text-lg sm:text-xl font-black text-[#24352D] mt-0.5">
                  {formatINR(balance?.paidThisMonth || 0)}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2]">
                <div className="text-[11px] font-bold text-[#758179]">{t('quickEntry.todayAttendance')}</div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {['BREAKFAST', 'LUNCH', 'DINNER'].map((meal) => {
                    const marked = Boolean(todayAtt?.meals?.[meal]);
                    const shortLabel = meal === 'BREAKFAST' ? 'B' : meal === 'LUNCH' ? 'L' : 'D';
                    return (
                      <span
                        key={meal}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                          marked
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-white text-slate-400 border-slate-200'
                        }`}
                      >
                        {marked ? `✔ ${shortLabel}` : shortLabel}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Two Prominent Action Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* PANEL A: ADD ATTENDANCE */}
            <section className="bg-white rounded-3xl p-5 sm:p-6 border border-[#EAE3D2] shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F2ECE0]">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#205D48] text-white flex items-center justify-center">
                    <CalendarCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-base text-[#24352D]">{t('quickEntry.addAttendance')}</h3>
                    <p className="text-[11px] font-semibold text-[#758179]">{customer.name}</p>
                  </div>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#FAF6ED] text-[#205D48] border border-[#EAE3D2]">
                  {todayAtt?.meals?.[attMeal] && attDate === getTodayISTStr()
                    ? isMarathi
                      ? '✔ उपस्थित (Present)'
                      : '✔ Marked Today'
                    : isMarathi
                    ? 'नोंद बाकी'
                    : 'Not Marked'}
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="qe-att-date" className="block text-xs font-bold text-[#24352D] mb-1">
                    {isMarathi ? 'हजेरी तारीख' : 'Attendance Date'}
                  </label>
                  <input
                    id="qe-att-date"
                    type="date"
                    value={attDate}
                    onChange={(e) => {
                      setAttDate(e.target.value);
                      setConfirmAttOpen(false);
                      setAttFeedback(null);
                    }}
                    className="w-full px-3.5 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-sm font-semibold min-h-[44px]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#24352D] mb-1.5">
                    {isMarathi ? 'जेवण निवडा' : 'Select Meal'}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {mealOptions.map((m) => {
                      const Icon = m.icon;
                      const active = attMeal === m.id;
                      const isDoneToday = attDate === getTodayISTStr() && Boolean(todayAtt?.meals?.[m.id]);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setAttMeal(m.id);
                            setConfirmAttOpen(false);
                            setAttFeedback(null);
                          }}
                          className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border flex flex-col items-center justify-center gap-1 min-h-[54px] cursor-pointer transition-all ${
                            active
                              ? 'bg-[#205D48] text-white border-[#123F30] shadow-xs'
                              : 'bg-[#FAF6ED]/60 text-[#24352D] border-[#EAE3D2] hover:bg-[#FAF6ED]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{m.label}</span>
                          {isDoneToday && (
                            <span className={`text-[9px] font-black ${active ? 'text-[#FFC94A]' : 'text-emerald-700'}`}>
                              ✔ Present
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {attFeedback && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                      attFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : attFeedback.type === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {attFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{attFeedback.text}</span>
                  </div>
                )}

                {!confirmAttOpen ? (
                  <button
                    type="button"
                    disabled={submittingAtt}
                    onClick={() => setConfirmAttOpen(true)}
                    className="w-full py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-sm min-h-[48px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t('quickEntry.addAttendance')}
                  </button>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#205D48]/30 space-y-2.5">
                    <p className="text-xs font-bold text-[#24352D]">
                      {isMarathi
                        ? `${customer.name} साठी ${attDate} (${attMeal}) ची हजेरी नोंदवायची का?`
                        : `Confirm ${attMeal} attendance for ${customer.name} on ${attDate}?`}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submittingAtt}
                        onClick={handleConfirmAttendance}
                        className="flex-1 py-2.5 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-xs min-h-[44px] cursor-pointer disabled:opacity-50"
                      >
                        {submittingAtt ? '...' : t('quickEntry.confirmAttendanceBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={submittingAtt}
                        onClick={() => setConfirmAttOpen(false)}
                        className="px-4 py-2.5 rounded-xl bg-white border border-[#EAE3D2] text-[#24352D] font-bold text-xs min-h-[44px] cursor-pointer"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* PANEL B: ADD PAYMENT */}
            <section className="bg-white rounded-3xl p-5 sm:p-6 border border-[#EAE3D2] shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F2ECE0]">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#FFC94A] text-[#123F30] flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-base text-[#24352D]">{t('quickEntry.addPayment')}</h3>
                    <p className="text-[11px] font-semibold text-[#758179]">{customer.name}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  <ShieldCheck className="w-3 h-3 text-[#205D48]" />
                  {isAdmin
                    ? isMarathi
                      ? 'थेट प्रमाणित'
                      : 'Auto-Verified'
                    : isMarathi
                    ? 'मंजुरी प्रलंबित'
                    : 'Pending Verify'}
                </span>
              </div>

              <div className="space-y-3">
                {/* Amount + quick due pill */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="qe-pay-amount" className="text-xs font-bold text-[#24352D]">
                      {isMarathi ? 'मिळालेली रक्कम (₹)' : 'Amount Received (₹)'}
                    </label>
                    {Number(balance?.remainingBalance || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayAmount(String(balance.remainingBalance));
                          setConfirmPayOpen(false);
                        }}
                        className="text-[11px] font-extrabold text-[#205D48] hover:underline cursor-pointer"
                      >
                        {isMarathi ? `बाकी भरा: ${formatINR(balance.remainingBalance)}` : `Fill Due: ${formatINR(balance.remainingBalance)}`}
                      </button>
                    )}
                  </div>
                  <input
                    id="qe-pay-amount"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="उदा. 1800"
                    value={payAmount}
                    onChange={(e) => {
                      setPayAmount(e.target.value);
                      setConfirmPayOpen(false);
                      setPayFeedback(null);
                      idempotencyKeyRef.current = makeIdempotencyKey();
                    }}
                    className="w-full px-3.5 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-sm font-bold min-h-[44px]"
                  />
                </div>

                {/* Payment Mode */}
                <div>
                  <span className="block text-xs font-bold text-[#24352D] mb-1.5">
                    {isMarathi ? 'पेमेंट माध्यम' : 'Payment Mode'}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {paymentModes.map((mode) => {
                      const Icon = mode.icon;
                      const active = payMethod === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            setPayMethod(mode.id);
                            setConfirmPayOpen(false);
                            setPayFeedback(null);
                            idempotencyKeyRef.current = makeIdempotencyKey();
                          }}
                          className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border flex flex-col items-center justify-center gap-1 min-h-[50px] cursor-pointer transition-all ${
                            active
                              ? 'bg-[#123F30] text-white border-[#123F30]'
                              : 'bg-[#FAF6ED]/60 text-[#24352D] border-[#EAE3D2] hover:bg-[#FAF6ED]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{mode.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Open Invoice if present */}
                {balance?.openInvoices?.length > 0 && (
                  <div>
                    <label htmlFor="qe-pay-invoice" className="block text-xs font-bold text-[#24352D] mb-1">
                      {isMarathi ? 'संबंधित बिल (पर्यायी)' : 'Apply to Invoice'}
                    </label>
                    <select
                      id="qe-pay-invoice"
                      value={payInvoiceId}
                      onChange={(e) => {
                        setPayInvoiceId(e.target.value);
                        setConfirmPayOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-semibold min-h-[44px]"
                    >
                      <option value="">{isMarathi ? 'आपोआप बाकी बिलात जमा करा (FIFO)' : 'Auto-allocate to oldest unpaid invoice'}</option>
                      {balance.openInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} — Due {formatINR(inv.balanceDue)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="qe-pay-ref" className="block text-xs font-bold text-[#24352D] mb-1">
                      {payMethod === 'CASH'
                        ? isMarathi
                          ? 'पावती / संदर्भ क्रमांक (पर्यायी)'
                          : 'Reference ID (Optional)'
                        : isMarathi
                        ? 'UTR / व्यवहार क्रमांक'
                        : 'Transaction / Reference ID'}
                    </label>
                    <input
                      id="qe-pay-ref"
                      type="text"
                      value={payRef}
                      onChange={(e) => {
                        setPayRef(e.target.value);
                        setConfirmPayOpen(false);
                        idempotencyKeyRef.current = makeIdempotencyKey();
                      }}
                      placeholder={payMethod === 'CASH' ? 'Optional' : 'UTR / Ref ID'}
                      className="w-full px-3 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-mono min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="qe-pay-date" className="block text-xs font-bold text-[#24352D] mb-1">
                      {isMarathi ? 'पेमेंट तारीख' : 'Payment Date'}
                    </label>
                    <input
                      id="qe-pay-date"
                      type="date"
                      value={payDate}
                      onChange={(e) => {
                        setPayDate(e.target.value);
                        setConfirmPayOpen(false);
                      }}
                      className="w-full px-3 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs font-semibold min-h-[44px]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="qe-pay-remarks" className="block text-xs font-bold text-[#24352D] mb-1">
                    {isMarathi ? 'टीप / शेरा (पर्यायी)' : 'Remarks (Optional)'}
                  </label>
                  <input
                    id="qe-pay-remarks"
                    type="text"
                    value={payRemarks}
                    onChange={(e) => {
                      setPayRemarks(e.target.value);
                      setConfirmPayOpen(false);
                    }}
                    placeholder={isMarathi ? 'उदा. मासिक मेस शुल्क रोख प्राप्त' : 'Optional payment note'}
                    className="w-full px-3.5 py-2.5 bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl text-xs min-h-[44px]"
                  />
                </div>

                {payFeedback && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                      payFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {payFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{payFeedback.text}</span>
                  </div>
                )}

                {!confirmPayOpen ? (
                  <button
                    type="button"
                    disabled={submittingPay || !payAmount || Number(payAmount) <= 0}
                    onClick={() => setConfirmPayOpen(true)}
                    className="w-full py-3 rounded-xl bg-[#FFC94A] hover:bg-[#f2bb38] text-[#123F30] font-extrabold text-sm min-h-[48px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t('quickEntry.addPayment')}
                  </button>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#FFC94A] space-y-2.5">
                    <p className="text-xs font-bold text-[#24352D]">
                      {isMarathi
                        ? `${customer.name} कडून ${formatINR(payAmount)} (${payMethod}) जमा करायचे का?`
                        : `Confirm recording ${formatINR(payAmount)} via ${payMethod} from ${customer.name}?`}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submittingPay}
                        onClick={handleConfirmPayment}
                        className="flex-1 py-2.5 rounded-xl bg-[#123F30] hover:bg-[#205D48] text-white font-extrabold text-xs min-h-[44px] cursor-pointer disabled:opacity-50"
                      >
                        {submittingPay ? '...' : t('quickEntry.confirmPaymentBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={submittingPay}
                        onClick={() => setConfirmPayOpen(false)}
                        className="px-4 py-2.5 rounded-xl bg-white border border-[#EAE3D2] text-[#24352D] font-bold text-xs min-h-[44px] cursor-pointer"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* 4. Recent Attendance & Payment History for Selected Customer */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white rounded-3xl p-5 border border-[#EAE3D2] shadow-2xs space-y-3">
              <h3 className="font-extrabold text-sm text-[#24352D] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#205D48]" />
                <span>{isMarathi ? 'ताजी हजेरी इतिहास' : 'Recent Attendance'}</span>
              </h3>
              {summary.recentAttendance?.length > 0 ? (
                <div className="divide-y divide-[#F2ECE0] text-xs">
                  {summary.recentAttendance.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-[#24352D]">{a.mealType}</span>
                        <span className="text-[#758179] ml-2 font-mono">{a.date}</span>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        {new Date(a.scanTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#758179]">{isMarathi ? 'अद्याप हजेरी नोंद नाही.' : 'No attendance recorded yet.'}</p>
              )}
            </section>

            <section className="bg-white rounded-3xl p-5 border border-[#EAE3D2] shadow-2xs space-y-3">
              <h3 className="font-extrabold text-sm text-[#24352D] flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#205D48]" />
                <span>{isMarathi ? 'ताजे पेमेंट इतिहास' : 'Recent Payments'}</span>
              </h3>
              {summary.recentPayments?.length > 0 ? (
                <div className="divide-y divide-[#F2ECE0] text-xs">
                  {summary.recentPayments.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#24352D] truncate">
                          {formatINR(p.amount)} • {p.displayMethod || p.paymentMethod}
                        </div>
                        <div className="text-[11px] font-mono text-[#758179] truncate">
                          {p.paymentNumber} {p.transactionRef ? `• ${p.transactionRef}` : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          p.status === 'VERIFIED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#758179]">{isMarathi ? 'अद्याप कोणतेही पेमेंट नाही.' : 'No payment records yet.'}</p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
