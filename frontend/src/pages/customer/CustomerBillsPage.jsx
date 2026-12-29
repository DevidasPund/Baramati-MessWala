import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Upload,
  ArrowRight,
  Download,
  Copy,
  Eye,
  Smartphone,
  ShieldCheck,
  X,
  RefreshCw,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import api, {
  downloadProtectedFile,
  fetchProtectedScreenshotUrl,
} from '../../services/api';
import { PaymentsSkeleton, EmptyState } from '../../components/common/StatePrimitives';
import { validateUtrFrontend } from '../../utils/utrValidator';
import { formatDateDDMMYYYY, getTodayISTInputValue } from '../../utils/date';
import {
  validateScreenshotFile,
  isValidUpiIntentPayload,
  isLikelyMobileUpiDevice,
} from '../../utils/upi';
import { useLanguage } from '../../context/LanguageContext';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

export const CustomerBillsPage = () => {
  const { isMarathi } = useLanguage();
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentSummary, setPaymentSummary] = useState(null);
  const [paymentFilter, setPaymentFilter] = useState('ALL'); // ALL | VERIFIED | PENDING | REJECTED
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const isMarathiRef = useRef(isMarathi);
  isMarathiRef.current = isMarathi;
  const inFlightRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const sseRefreshTimerRef = useRef(null);

  // Pay Modal & Verified UPI Intent State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loadingUpi, setLoadingUpi] = useState(false);
  const [upiIntent, setUpiIntent] = useState(null);
  const [upiError, setUpiError] = useState('');
  const [upiLaunchNotice, setUpiLaunchNotice] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => getTodayISTInputValue());
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotError, setScreenshotError] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentConfirmationStep, setPaymentConfirmationStep] = useState(null); // null | 'ASKING' | 'CONFIRMED'
  const [idempotencyKey, setIdempotencyKey] = useState('');

  // Private Screenshot Viewer Modal State
  const [proofModal, setProofModal] = useState({ open: false, url: null, loading: false, paymentNumber: '' });
  const proofRevokeRef = useRef(null);

  const fetchBillingData = useCallback(async (forceRefresh = false, { silent = false } = {}) => {
    if (inFlightRef.current && silent) return;
    inFlightRef.current = true;
    if (!silent) {
      setLoading(true);
    } else {
      setSyncing(true);
    }
    try {
      const cfg = forceRefresh ? { forceRefresh: true } : {};
      const [invRes, payRes, dashRes] = await Promise.all([
        api.get('/invoices', cfg),
        api.get('/payments', cfg),
        api.get('/customer/dashboard', cfg).catch(() => null),
      ]);
      if (invRes?.data?.invoices) setInvoices(invRes.data.invoices);
      if (payRes?.data?.payments) setPayments(payRes.data.payments);
      if (dashRes?.data?.balance) setPaymentSummary(dashRes.data.balance);
      lastFetchedAtRef.current = Date.now();
      setLastSyncedAt(new Date());
    } catch {
      if (!silent) {
        toast.error(
          isMarathiRef.current
            ? 'बिल व पेमेंट माहिती लोड करण्यात अडचण आली'
            : 'Failed to load bills and payment details'
        );
      }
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
      fetchBillingData(true, { silent: true });
    }, 600);
  }, [fetchBillingData]);

  useEffect(() => {
    fetchBillingData(false);
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchedAtRef.current > 15000) {
        fetchBillingData(true, { silent: true });
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (sseRefreshTimerRef.current) {
        clearTimeout(sseRefreshTimerRef.current);
      }
      if (proofRevokeRef.current) {
        proofRevokeRef.current();
        proofRevokeRef.current = null;
      }
    };
  }, [fetchBillingData]);

  const { realtimeStatus, isLive } = useAttendanceRealtime({
    enabled: true,
    onPaymentEvent: useCallback((evt) => {
      scheduleRealtimeSync();
      if (evt?.action === 'PAYMENT_VERIFIED') {
        toast.success(
          isMarathiRef.current
            ? `तुमचे ₹${Number(evt.amount || 0).toLocaleString('en-IN')} चे पेमेंट मंजूर झाले!`
            : `Your payment of ₹${Number(evt.amount || 0).toLocaleString('en-IN')} has been verified!`
        );
      } else if (evt?.action === 'PAYMENT_REJECTED') {
        toast.error(
          isMarathiRef.current
            ? `तुमचे पेमेंट नाकारले गेले${evt.reason ? `: ${evt.reason}` : ''}`
            : `Your payment was rejected${evt.reason ? `: ${evt.reason}` : ''}`
        );
      }
    }, [scheduleRealtimeSync]),
    onReconnect: useCallback(() => {
      scheduleRealtimeSync();
    }, [scheduleRealtimeSync]),
  });

  // Polling fallback when SSE is unavailable
  useEffect(() => {
    if (isLive) return undefined;
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchBillingData(true, { silent: true });
      }
    }, 30000);
    return () => clearInterval(id);
  }, [isLive, fetchBillingData]);

  const openPayModal = async (inv) => {
    const remaining = Number(inv?.balanceDue || 0);
    if (!inv || inv.status === 'PAID' || remaining <= 0) {
      toast.error(
        isMarathi
          ? 'हे बिल आधीच पूर्ण भरले आहे किंवा कोणतीही थकबाकी नाही.'
          : 'This invoice is already paid or has zero remaining balance.'
      );
      return;
    }
    setSelectedInvoice(inv);
    setUpiIntent(null);
    setUpiError('');
    setUpiLaunchNotice('');
    setTransactionRef('');
    setAmountPaid(String(remaining));
    setPaymentDate(getTodayISTInputValue());
    setScreenshotFile(null);
    setScreenshotError('');
    setPaymentConfirmationStep(null);
    setIdempotencyKey(`upi-${inv.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setPayModalOpen(true);
    setLoadingUpi(true);

    try {
      const res = await api.get('/payments/upi-intent', {
        params: { invoiceId: inv.id },
      });
      const intent = res?.data;
      if (!isValidUpiIntentPayload(intent)) {
        setUpiError(
          isMarathi
            ? 'मेसचे UPI पेमेंट तपशील अवैध आहेत. कृपया व्यवस्थापकांशी संपर्क साधा.'
            : 'Mess UPI payment details are invalid. Please contact the administrator.'
        );
        return;
      }
      setUpiIntent(intent);
      setAmountPaid(String(intent.amount));
    } catch (err) {
      setUpiError(err.message || (isMarathi ? 'UPI पेमेंट लिंक तयार करता आली नाही.' : 'Could not generate UPI payment link.'));
    } finally {
      setLoadingUpi(false);
    }
  };

  const handleOpenUpiApp = () => {
    if (!upiIntent?.upiUrl || !isValidUpiIntentPayload(upiIntent)) {
      toast.error(isMarathi ? 'वैध UPI पेमेंट तपशील उपलब्ध नाहीत.' : 'Valid UPI payment details are not available.');
      return;
    }

    if (!isLikelyMobileUpiDevice()) {
      setPaymentConfirmationStep('ASKING');
      setUpiLaunchNotice(
        isMarathi
          ? 'तुम्ही डेस्कटॉप/लॅपटॉपवर आहात. कृपया फोनवरील PhonePe, Google Pay किंवा BHIM अॅपने वरील QR कोड स्कॅन करा आणि पेमेंट झाल्यावर खाली पुष्टी करा.'
          : 'You are on a desktop/laptop. Please scan the QR code above using PhonePe, Google Pay, or BHIM on your phone and confirm below once paid.'
      );
      return;
    }

    try {
      window.location.href = upiIntent.upiUrl;
      setPaymentConfirmationStep('ASKING');
      setUpiLaunchNotice(
        isMarathi
          ? 'UPI अॅप न उघडल्यास वरील QR कोड स्कॅन करा किंवा UPI ID कॉपी करून पेमेंट पूर्ण करा.'
          : 'If the UPI app does not open, scan the QR code above or copy the UPI ID to complete payment.'
      );
    } catch {
      setPaymentConfirmationStep('ASKING');
      setUpiLaunchNotice(
        isMarathi
          ? 'या डिव्हाइसवर थेट UPI अॅप उघडता आले नाही. कृपया वरील QR कोड स्कॅन करून पेमेंट करा.'
          : 'Could not open a UPI app directly on this device. Please scan the QR code above to pay.'
      );
    }
  };

  const handleCopyPayableAmount = async () => {
    if (!upiIntent?.amount) return;
    const amt = Number(upiIntent.amount).toFixed(2);
    try {
      await navigator.clipboard.writeText(amt);
      toast.success(isMarathi ? `देय रक्कम कॉपी झाली: ₹${amt}` : `Payable amount copied: ₹${amt}`);
    } catch {
      toast.error(isMarathi ? 'रक्कम कॉपी करता आली नाही' : 'Could not copy amount');
    }
  };

  const handleCopyUpiId = async () => {
    if (!upiIntent?.upiId) return;
    try {
      await navigator.clipboard.writeText(upiIntent.upiId);
      toast.success(isMarathi ? `UPI ID कॉपी झाला: ${upiIntent.upiId}` : `UPI ID copied: ${upiIntent.upiId}`);
    } catch {
      toast.error(isMarathi ? 'UPI ID कॉपी करता आला नाही' : 'Could not copy UPI ID');
    }
  };

  const handleScreenshotChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setScreenshotFile(null);
      setScreenshotError('');
      return;
    }
    const check = validateScreenshotFile(file);
    if (!check.valid) {
      setScreenshotFile(null);
      setScreenshotError(check.message);
      toast.error(check.message);
      e.target.value = '';
      return;
    }
    setScreenshotError('');
    setScreenshotFile(file);
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!upiIntent || !isValidUpiIntentPayload(upiIntent)) {
      toast.error(isMarathi ? 'वैध UPI पेमेंट तपशील लोड होणे आवश्यक आहे.' : 'Valid UPI payment details must be loaded.');
      return;
    }

    const utrValidation = validateUtrFrontend(transactionRef, true, { required: true });
    if (!utrValidation.valid) {
      toast.error(utrValidation.message);
      return;
    }

    if (screenshotFile) {
      const fileCheck = validateScreenshotFile(screenshotFile);
      if (!fileCheck.valid) {
        setScreenshotError(fileCheck.message);
        toast.error(fileCheck.message);
        return;
      }
    }

    const parsedAmount = Number(amountPaid);
    const maxDue = Number(selectedInvoice?.balanceDue ?? upiIntent.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > maxDue) {
      toast.error(
        isMarathi
          ? `कृपया ₹1 ते ₹${maxDue.toLocaleString('en-IN')} दरम्यान वैध रक्कम प्रविष्ट करा.`
          : `Please enter a valid amount between ₹1 and ₹${maxDue.toLocaleString('en-IN')}.`
      );
      return;
    }

    setSubmittingPayment(true);
    try {
      const formData = new FormData();
      formData.append('invoiceId', selectedInvoice?.id || upiIntent.invoiceId || '');
      formData.append('amount', String(parsedAmount));
      formData.append('paymentMethod', 'UPI');
      formData.append('transactionRef', utrValidation.normalized);
      if (paymentDate) {
        formData.append('notes', `Customer Payment Date: ${paymentDate}`);
      }
      if (idempotencyKey) {
        formData.append('idempotencyKey', idempotencyKey);
      }
      if (screenshotFile) {
        formData.append('screenshot', screenshotFile);
      }

      const res = await api.post('/payments', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
      });

      toast.success(
        res.message ||
          (isMarathi
            ? 'पेमेंट यशस्वीरित्या सादर केले! ॲडमिन मंजुरी प्रलंबित आहे.'
            : 'Payment submitted successfully! Pending admin approval.')
      );
      setPayModalOpen(false);
      fetchBillingData(true, { silent: true });
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'पेमेंट सादर करण्यात त्रुटी आली' : 'Failed to submit payment'));
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleViewOwnScreenshot = async (payment) => {
    if (proofRevokeRef.current) {
      proofRevokeRef.current();
      proofRevokeRef.current = null;
    }
    setProofModal({ open: true, url: null, loading: true, paymentNumber: payment.paymentNumber });
    try {
      const { url, revoke } = await fetchProtectedScreenshotUrl(payment.id);
      proofRevokeRef.current = revoke;
      setProofModal({ open: true, url, loading: false, paymentNumber: payment.paymentNumber });
    } catch (err) {
      setProofModal({ open: false, url: null, loading: false, paymentNumber: '' });
      toast.error(err.message || (isMarathi ? 'स्क्रीनशॉट उघडता आला नाही' : 'Could not open screenshot'));
    }
  };

  const closeProofModal = () => {
    if (proofRevokeRef.current) {
      proofRevokeRef.current();
      proofRevokeRef.current = null;
    }
    setProofModal({ open: false, url: null, loading: false, paymentNumber: '' });
  };

  const totalOutstanding = invoices.reduce(
    (acc, inv) => acc + (inv.status !== 'PAID' ? Number(inv.balanceDue || 0) : 0),
    0
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {isMarathi ? 'माझे मासिक बिल व UPI पेमेंट' : 'My Monthly Bills & UPI Payments'}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                realtimeStatus === 'live'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : realtimeStatus === 'reconnecting'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  realtimeStatus === 'live'
                    ? 'bg-emerald-600 animate-pulse'
                    : realtimeStatus === 'reconnecting'
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-stone-400'
                }`}
              />
              <span>
                {realtimeStatus === 'live'
                  ? isMarathi
                    ? 'लाइव्ह'
                    : 'Live'
                  : realtimeStatus === 'reconnecting'
                  ? isMarathi
                    ? 'जोडत आहे...'
                    : 'Reconnecting'
                  : isMarathi
                  ? 'ऑटो अपडेट'
                  : 'Auto Sync'}
              </span>
            </span>
            {lastSyncedAt && (
              <span className="text-[11px] font-semibold text-slate-500">
                {lastSyncedAt.toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 font-medium mt-0.5">
            {isMarathi
              ? 'मासिक स्टेटमेंट पाहा, अधिकृत UPI द्वारे पैसे भरा आणि मंजुरीनंतर PDF पावती डाउनलोड करा'
              : 'View monthly statements, pay via official UPI, and download PDF receipts after approval'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchBillingData(true, { silent: true })}
            aria-label={isMarathi ? 'रिफ्रेश करा' : 'Refresh'}
            title={isMarathi ? 'रिफ्रेश करा' : 'Refresh'}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#205D48] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading || syncing ? 'animate-spin' : ''}`} />
          </button>

          {totalOutstanding > 0 && (
            <button
              type="button"
              onClick={() => {
                const unpaid = invoices.find((i) => i.status !== 'PAID' && Number(i.balanceDue) > 0);
                if (unpaid) openPayModal(unpaid);
              }}
              className="min-h-[44px] px-4 py-2 bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl text-xs font-bold transition-colors shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-[#FFC94A]" />
              <span>
                {isMarathi
                  ? `थकबाकी भरा — Pay Now (₹${totalOutstanding.toLocaleString('en-IN')})`
                  : `Pay Due — Pay Now (₹${totalOutstanding.toLocaleString('en-IN')})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      {(() => {
        const invoicesTotal = invoices.reduce((acc, inv) => acc + Number(inv.totalAmount || 0), 0);
        const totalSubAmount = Number(paymentSummary?.totalSubscriptionAmount || 0) || invoicesTotal;
        const totalPaidVerified = Number(
          paymentSummary?.totalPaid ??
            payments.filter((p) => p.status === 'VERIFIED').reduce((acc, p) => acc + Number(p.amount), 0)
        );
        const pendingVerificationCount = payments.filter((p) => p.status === 'PENDING').length;
        const rejectedCount = payments.filter((p) => p.status === 'REJECTED').length;
        const nextDueInvoice = invoices
          .filter((i) => i.status !== 'PAID' && Number(i.balanceDue) > 0 && i.dueDate)
          .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))[0];
        const overallStatusLabel =
          pendingVerificationCount > 0
            ? isMarathi ? 'पडताळणी प्रलंबित' : 'Pending Verification'
            : totalOutstanding > 0
            ? isMarathi ? 'थकबाकी बाकी' : 'Payment Due'
            : rejectedCount > 0 && totalPaidVerified === 0
            ? isMarathi ? 'नाकारलेले' : 'Rejected'
            : isMarathi ? '✓ पूर्ण भरले' : '✓ Verified & Paid';

        return (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 min-w-0 max-w-full">
            <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">
                {isMarathi ? 'एकूण प्लॅन रक्कम' : 'Subscription Amount'}
              </span>
              <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-0.5 sm:mt-1 break-words">
                ₹{totalSubAmount.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
                {isMarathi ? `एकूण ${invoices.length} बिले` : `${invoices.length} invoices`}
              </div>
            </div>

            <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#1A6B48] block break-words">
                {isMarathi ? 'एकूण भरलेली रक्कम' : 'Total Paid'}
              </span>
              <div className="text-lg sm:text-2xl font-extrabold text-[#1A6B48] mt-0.5 sm:mt-1 break-words">
                ₹{totalPaidVerified.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
                {isMarathi ? 'मंजूर व्यवहार' : 'Verified payments'}
              </div>
            </div>

            <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">
                {isMarathi ? 'शिल्लक बाकी रक्कम' : 'Outstanding Balance'}
              </span>
              <div className={`text-lg sm:text-2xl font-extrabold mt-0.5 sm:mt-1 break-words ${totalOutstanding > 0 ? 'text-[#B8322C]' : 'text-[#1A6B48]'}`}>
                ₹{totalOutstanding.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
                {nextDueInvoice?.dueDate
                  ? `${isMarathi ? 'देय तारीख:' : 'Due:'} ${formatDateDDMMYYYY(nextDueInvoice.dueDate)}`
                  : isMarathi ? 'थकबाकी नाही' : 'No due date'}
              </div>
            </div>

            <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">
                {isMarathi ? 'पेमेंट स्थिती' : 'Payment Status'}
              </span>
              <div className="text-sm sm:text-base font-extrabold text-[#123F30] mt-1 break-words">
                {overallStatusLabel}
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5 flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                <span>{isLive ? (isMarathi ? 'थेट सिंक चालू' : 'Live sync active') : (isMarathi ? 'ऑटो अपडेट' : 'Auto refresh')}</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 1. Invoices Table */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#205D48]" />
            <h3 className="text-sm font-bold text-[#24352D]">
              {isMarathi ? 'मासिक बिल स्टेटमेंट यादी' : 'Monthly Bill Statements'}
            </h3>
          </div>
          <span className="text-xs text-slate-600 font-medium">
            {isMarathi ? `एकूण: ${invoices.length} बिले` : `Total: ${invoices.length} bills`}
          </span>
        </div>

        {loading ? (
          <div className="p-4">
            <PaymentsSkeleton />
          </div>
        ) : invoices.length > 0 ? (
          <>
            {/* Mobile Compact Cards */}
            <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
              {invoices.map((inv) => (
                <div key={inv.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-900 font-mono">{inv.invoiceNumber}</span>
                      <span className="text-slate-600 ml-2">{isMarathi ? 'महिना:' : 'Month:'} {inv.billingMonth}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      inv.status === 'PAID'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : inv.status === 'PARTIALLY_PAID'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}>
                      {inv.status === 'PAID'
                        ? (isMarathi ? '✓ पूर्ण भरले' : '✓ Paid')
                        : inv.status === 'PARTIALLY_PAID'
                        ? (isMarathi ? 'अंशतः बाकी' : 'Partially Paid')
                        : (isMarathi ? 'थकबाकी' : 'Due')}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2 rounded-xl text-[11px]">
                    <div><span className="text-slate-600 block">{isMarathi ? 'एकूण' : 'Total'}</span><span className="font-bold">₹{Number(inv.totalAmount).toLocaleString('en-IN')}</span></div>
                    <div><span className="text-slate-600 block">{isMarathi ? 'जमा' : 'Paid'}</span><span className="font-bold text-[#1A6B48]">₹{Number(inv.paidAmount).toLocaleString('en-IN')}</span></div>
                    <div><span className="text-slate-600 block">{isMarathi ? 'बाकी' : 'Due'}</span><span className={`font-bold ${Number(inv.balanceDue) > 0 ? 'text-[#B8322C]' : 'text-slate-600'}`}>₹{Number(inv.balanceDue).toLocaleString('en-IN')}</span></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                      className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1 min-h-[40px] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'PDF बिल' : 'PDF Bill'}</span>
                    </button>
                    {Number(inv.balanceDue) > 0 && (
                      <button
                        type="button"
                        onClick={() => openPayModal(inv)}
                        className="flex-1 py-2 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-xl text-[11px] flex items-center justify-center gap-1 min-h-[44px] cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-[#FFC94A]" />
                        <span>Pay Now</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-extrabold uppercase tracking-wider border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-3.5 px-5">{isMarathi ? 'बिल क्रमांक' : 'Invoice No.'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'महिना' : 'Month'}</th>
                    <th className="py-3.5 px-5 text-right">{isMarathi ? 'एकूण रक्कम' : 'Total Amount'}</th>
                    <th className="py-3.5 px-5 text-right">{isMarathi ? 'भरलेली रक्कम' : 'Paid Amount'}</th>
                    <th className="py-3.5 px-5 text-right">{isMarathi ? 'बाकी रक्कम' : 'Balance Due'}</th>
                    <th className="py-3.5 px-5 text-center">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3.5 px-5 text-right">{isMarathi ? 'कृती' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5 font-bold text-slate-900 font-mono">{inv.invoiceNumber}</td>
                      <td className="py-3.5 px-5 font-semibold text-slate-800">{inv.billingMonth}</td>
                      <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-900">
                        ₹{Number(inv.totalAmount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-[#1A6B48] font-bold">
                        ₹{Number(inv.paidAmount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-extrabold text-slate-900">
                        <span className={Number(inv.balanceDue) > 0 ? 'text-[#B8322C]' : 'text-slate-600'}>
                          ₹{Number(inv.balanceDue).toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          inv.status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : inv.status === 'PARTIALLY_PAID'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}>
                          {inv.status === 'PAID'
                            ? (isMarathi ? '✓ पूर्ण भरले' : '✓ Paid')
                            : inv.status === 'PARTIALLY_PAID'
                            ? (isMarathi ? 'अंशतः बाकी' : 'Partially Paid')
                            : (isMarathi ? 'थकबाकी' : 'Due')}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg text-[11px] transition-colors cursor-pointer"
                          title={isMarathi ? 'PDF बिल डाउनलोड करा' : 'Download PDF bill'}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isMarathi ? 'PDF बिल' : 'PDF Bill'}</span>
                        </button>

                        {Number(inv.balanceDue) > 0 && (
                          <button
                            type="button"
                            onClick={() => openPayModal(inv)}
                            className="inline-flex items-center gap-1 px-3 py-1 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-lg text-[11px] transition-colors shadow-xs cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-[#FFC94A]" />
                            <span>Pay Now</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="py-16 text-center text-xs text-slate-600 space-y-2">
            <Receipt className="w-8 h-8 text-slate-500 mx-auto" />
            <p>{isMarathi ? 'कोणतेही मासिक बिल स्टेटमेंट उपलब्ध नाही.' : 'No monthly bill statements available.'}</p>
          </div>
        )}
      </div>

      {/* 2. Payment History & Official PDF Receipts */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#1A6B48]" />
              <h3 className="text-sm font-bold text-slate-900">
                {isMarathi ? 'पेमेंट व PDF पावती इतिहास (Payment Records)' : 'Payment & PDF Receipt History'}
              </h3>
            </div>
            <span className="text-xs text-slate-600 font-medium">
              {isMarathi ? `एकूण: ${payments.length} नोंदी` : `Total: ${payments.length} records`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: isMarathi ? `सर्व (${payments.length})` : `All (${payments.length})` },
              {
                id: 'VERIFIED',
                label: isMarathi
                  ? `मंजूर (${payments.filter((p) => p.status === 'VERIFIED').length})`
                  : `Verified (${payments.filter((p) => p.status === 'VERIFIED').length})`,
              },
              {
                id: 'PENDING',
                label: isMarathi
                  ? `प्रलंबित (${payments.filter((p) => p.status === 'PENDING').length})`
                  : `Pending (${payments.filter((p) => p.status === 'PENDING').length})`,
              },
              {
                id: 'REJECTED',
                label: isMarathi
                  ? `नाकारलेले (${payments.filter((p) => p.status === 'REJECTED').length})`
                  : `Rejected (${payments.filter((p) => p.status === 'REJECTED').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPaymentFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  paymentFilter === tab.id
                    ? 'bg-[#1F5C3D] text-white'
                    : 'bg-[#F6F4EE] text-[#25352D] hover:bg-[#EAE3D2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {(() => {
          const filteredPayments =
            paymentFilter === 'ALL' ? payments : payments.filter((p) => p.status === paymentFilter);
          return filteredPayments.length > 0 ? (
          <>
            {/* Mobile Payment Cards */}
            <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
              {filteredPayments.map((p) => (
                <div key={p.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{p.paymentNumber}</div>
                      <div className="text-[11px] text-slate-600">{formatDateDDMMYYYY(p.createdAt)} • {p.paymentMethod}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-black text-sm text-[#1A6B48]">
                        ₹{Number(p.amount).toLocaleString('en-IN')}
                      </div>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.status === 'VERIFIED'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : p.status === 'PENDING'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}>
                        {p.status === 'VERIFIED'
                          ? (isMarathi ? '✓ मंजूर (Approved)' : '✓ Approved')
                          : p.status === 'PENDING'
                          ? (isMarathi ? 'प्रलंबित (Pending)' : 'Pending')
                          : (isMarathi ? 'नाकारले (Rejected)' : 'Rejected')}
                      </span>
                    </div>
                  </div>
                  {p.transactionRef && (
                    <div className="text-[11px] font-mono text-slate-600">UTR: {p.transactionRef}</div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {p.screenshotUrl && (
                      <button
                        type="button"
                        onClick={() => handleViewOwnScreenshot(p)}
                        className="px-3 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isMarathi ? 'स्क्रीनशॉट' : 'Screenshot'}</span>
                      </button>
                    )}
                    {p.status === 'VERIFIED' ? (
                      <button
                        type="button"
                        onClick={() => downloadProtectedFile(`/payments/${p.id}/receipt/pdf`, `Receipt_${p.paymentNumber}.pdf`).catch((e) => toast.error(e.message))}
                        className="flex-1 px-3 py-2 min-h-[40px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#FFC94A]" />
                        <span>{isMarathi ? 'PDF पावती (Receipt)' : 'PDF Receipt'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-600 self-center">
                        {p.status === 'PENDING'
                          ? (isMarathi ? 'मंजुरीनंतर PDF पावती मिळेल' : 'PDF receipt available after approval')
                          : (isMarathi ? 'नाकारलेल्या पेमेंटसाठी पावती नाही' : 'No receipt for rejected payment')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Payment Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-extrabold uppercase tracking-wider border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-3.5 px-5">{isMarathi ? 'पेमेंट पावती क्र.' : 'Receipt No.'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'रक्कम' : 'Amount'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'पद्धत' : 'Method'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'व्यवहार क्रमांक (UTR)' : 'Transaction Ref (UTR)'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'तारीख' : 'Date'}</th>
                    <th className="py-3.5 px-5">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3.5 px-5 text-right">{isMarathi ? 'पावती / पुरावा' : 'Receipt / Proof'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5 font-bold text-slate-900 font-mono">{p.paymentNumber}</td>
                      <td className="py-3.5 px-5 font-bold text-[#1A6B48] font-mono text-sm">
                        ₹{Number(p.amount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5 font-semibold text-slate-800">
                        {p.paymentMethod === 'UPI' ? (isMarathi ? 'ऑनलाइन UPI' : 'Online UPI') : (isMarathi ? 'रोख (Cash)' : 'Cash')}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-[11px] text-slate-600">{p.transactionRef || '-'}</td>
                      <td className="py-3.5 px-5 text-slate-600">{formatDateDDMMYYYY(p.createdAt)}</td>
                      <td className="py-3.5 px-5">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          p.status === 'VERIFIED'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : p.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}>
                          {p.status === 'VERIFIED'
                            ? (isMarathi ? '✓ मंजूर (Verified)' : '✓ Verified')
                            : p.status === 'PENDING'
                            ? (isMarathi ? '⏳ प्रलंबित' : '⏳ Pending')
                            : (isMarathi ? 'नाकारले' : 'Rejected')}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2">
                        {p.screenshotUrl && (
                          <button
                            type="button"
                            onClick={() => handleViewOwnScreenshot(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg text-[11px] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isMarathi ? 'स्क्रीनशॉट' : 'Screenshot'}</span>
                          </button>
                        )}
                        {p.status === 'VERIFIED' ? (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(`/payments/${p.id}/receipt/pdf`, `Receipt_${p.paymentNumber}.pdf`).catch((e) => toast.error(e.message))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-lg text-[11px] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#FFC94A]" />
                            <span>{isMarathi ? 'PDF पावती' : 'PDF Receipt'}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-600">
                            {p.status === 'PENDING' ? (isMarathi ? 'मंजुरीनंतर' : 'After approval') : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
          ) : (
            <div className="p-4">
              <EmptyState
                icon={CreditCard}
                title={
                  paymentFilter !== 'ALL'
                    ? isMarathi
                      ? 'निवडलेल्या फिल्टरसाठी कोणतेही पेमेंट आढळले नाही.'
                      : 'No payments match the selected filter.'
                    : isMarathi
                    ? 'अद्याप कोणतीही पेमेंट नोंद नाही.'
                    : 'No payment records yet.'
                }
                actionLabel={paymentFilter !== 'ALL' ? (isMarathi ? 'सर्व पहा' : 'Show All') : undefined}
                onAction={paymentFilter !== 'ALL' ? () => setPaymentFilter('ALL') : undefined}
              />
            </div>
          );
        })()}
      </div>

      {/* Pay Modal with Backend-Verified UPI Deep Link & Live QR */}
      {payModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs font-sans">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 space-y-4 border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isMarathi ? 'UPI द्वारे पेमेंट करा' : 'Pay via UPI'}
                </h3>
                <p className="text-[11px] font-mono text-slate-600">{selectedInvoice.invoiceNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                aria-label={isMarathi ? 'बंद करा' : 'Close'}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingUpi ? (
              <div className="py-10 text-center space-y-2 text-xs text-slate-600">
                <div className="w-7 h-7 border-3 border-[#205D48] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="font-bold">
                  {isMarathi ? 'अधिकृत UPI पेमेंट तपशील लोड होत आहेत...' : 'Loading official UPI payment details...'}
                </p>
              </div>
            ) : upiError ? (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
                <div className="flex items-center gap-2 font-extrabold">
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>{isMarathi ? 'UPI पेमेंट उपलब्ध नाही' : 'UPI payment unavailable'}</span>
                </div>
                <p className="leading-relaxed">{upiError}</p>
              </div>
            ) : upiIntent ? (
              <>
                {/* Invoice Amount Breakdown (Total, Paid, Remaining, Payable) */}
                <div className="rounded-2xl bg-[#F4F6F1] border border-[#EAE3D2] p-3.5 grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <div className="text-[10px] font-bold text-slate-600 uppercase">
                      {isMarathi ? 'एकूण बिल' : 'Total Invoice'}
                    </div>
                    <div className="font-mono font-extrabold text-slate-900 mt-0.5">
                      ₹{Number(selectedInvoice.totalAmount || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-600 uppercase">
                      {isMarathi ? 'आधी भरलेले' : 'Already Paid'}
                    </div>
                    <div className="font-mono font-extrabold text-[#1A6B48] mt-0.5">
                      ₹{Number(selectedInvoice.paidAmount || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-600 uppercase">
                      {isMarathi ? 'बाकी रक्कम' : 'Remaining'}
                    </div>
                    <div className="font-mono font-extrabold text-[#B8322C] mt-0.5">
                      ₹{Number(selectedInvoice.balanceDue || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* Amount Banner */}
                <div className="rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-extrabold text-[#123F30]">
                      {isMarathi ? 'देय रक्कम (Payable Amount)' : 'Payable Amount'}
                    </div>
                    <div className="text-[11px] text-slate-600">{upiIntent.businessName} • {upiIntent.currency}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-2xl font-black text-[#123F30] font-mono">
                      ₹{Number(upiIntent.amount).toLocaleString('en-IN')}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPayableAmount}
                      title={isMarathi ? 'रक्कम कॉपी करा' : 'Copy payable amount'}
                      className="p-1.5 rounded-lg bg-white border border-[#CCE6D8] text-[#205D48] hover:bg-[#FAF6ED] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Verified Live QR + Payee Info Beside Amount */}
                <div className="rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="bg-white p-2.5 rounded-2xl border border-[#EAE3D2] shadow-2xs mx-auto">
                    <QRCodeSVG value={upiIntent.upiUrl} size={156} level="M" includeMargin />
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{isMarathi ? 'अधिकृत UPI QR' : 'Official UPI QR'}</span>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">
                        {isMarathi ? 'देय रक्कम' : 'Payable Amount'}
                      </div>
                      <div className="text-lg font-black text-[#123F30] font-mono">
                        ₹{Number(upiIntent.amount).toLocaleString('en-IN')} ({upiIntent.currency})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">
                        {isMarathi ? 'प्राप्तकर्ता' : 'Payee'}
                      </div>
                      <div className="font-bold text-slate-900">{upiIntent.payeeName}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">UPI ID</div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900 break-all">{upiIntent.upiId}</span>
                        <button
                          type="button"
                          onClick={handleCopyUpiId}
                          title={isMarathi ? 'UPI ID कॉपी करा' : 'Copy UPI ID'}
                          className="p-1 rounded-lg bg-white border border-[#EAE3D2] text-[#205D48] hover:bg-[#F0F6F2] shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {upiIntent.transactionRef && (
                      <div className="text-[10px] font-mono text-slate-600">
                        Ref: <strong>{upiIntent.transactionRef}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Pay Now Deep Link Action */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleOpenUpiApp}
                    className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-[#FFC94A]" />
                    <span>
                      {isMarathi
                        ? `Pay Now — ₹${Number(upiIntent.amount).toLocaleString('en-IN')} UPI अॅपने भरा`
                        : `Pay Now — ₹${Number(upiIntent.amount).toLocaleString('en-IN')} via UPI App`}
                    </span>
                  </button>

                  {upiLaunchNotice && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                      {upiLaunchNotice}
                    </div>
                  )}

                  {paymentConfirmationStep === 'ASKING' && (
                    <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] space-y-2.5 text-xs">
                      <div className="font-extrabold text-[#123F30]">
                        {isMarathi ? 'तुम्ही पेमेंट पूर्ण केले आहे का?' : 'Have you completed the payment?'}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {isMarathi
                          ? 'फक्त पेमेंट पूर्ण झाल्यावरच खाली UTR क्रमांक सादर करा. पेमेंट अयशस्वी झाल्यास पुन्हा प्रयत्न करा.'
                          : 'Only submit UTR details after completing payment. If payment was cancelled or failed, retry below.'}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentConfirmationStep('CONFIRMED')}
                          className="flex-1 py-2 px-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-bold text-[11px] min-h-[38px] cursor-pointer"
                        >
                          {isMarathi ? 'होय, पेमेंट झाले' : 'Yes, I Paid'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentConfirmationStep(null);
                            setUpiLaunchNotice('');
                          }}
                          className="flex-1 py-2 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-[11px] min-h-[38px] cursor-pointer"
                        >
                          {isMarathi ? 'नाही, पुन्हा प्रयत्न करा' : 'No, Retry'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual Verification Submission Form */}
                <form onSubmit={handleSubmitPayment} className="space-y-3.5 text-xs pt-3 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        {isMarathi ? 'भरलेली रक्कम (₹) *' : 'Amount Paid (₹) *'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        max={Number(selectedInvoice?.balanceDue ?? upiIntent.amount)}
                        required
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#205D48] font-mono text-xs min-h-[44px]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        {isMarathi ? 'पेमेंट तारीख *' : 'Payment Date *'}
                      </label>
                      <input
                        type="date"
                        required
                        value={paymentDate}
                        max={getTodayISTInputValue()}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#205D48] text-xs min-h-[44px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      {isMarathi ? 'UPI UTR / व्यवहार क्रमांक (१२ अंकी) *' : 'UPI UTR / Transaction Ref (12 digits) *'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isMarathi ? 'उदा. 432109876543' : 'e.g. 432109876543'}
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#205D48] font-mono text-xs min-h-[44px]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 uppercase tracking-wider">
                        {isMarathi
                          ? 'पेमेंट स्क्रीनशॉट (ऐच्छिक • JPG/PNG/WebP, कमाल 5MB)'
                          : 'Payment Screenshot (Optional • JPG/PNG/WebP, max 5MB)'}
                      </label>
                      {screenshotFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setScreenshotFile(null);
                            setScreenshotError('');
                          }}
                          className="text-[11px] font-bold text-[#B8322C] hover:underline cursor-pointer"
                        >
                          {isMarathi ? 'काढून टाका' : 'Remove'}
                        </button>
                      )}
                    </div>
                    <div className="relative border-2 border-dashed border-slate-300 hover:border-[#205D48] rounded-xl p-3 text-center cursor-pointer bg-slate-50 transition-colors">
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={handleScreenshotChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className="flex items-center justify-center gap-2 text-slate-700 font-semibold">
                        <Upload className="w-4 h-4 text-[#205D48] shrink-0" />
                        <span className="truncate">
                          {screenshotFile
                            ? `${screenshotFile.name} (${(screenshotFile.size / 1024).toFixed(0)} KB)`
                            : (isMarathi ? 'स्क्रीनशॉट निवडा (ऐच्छिक)' : 'Choose screenshot (optional)')}
                        </span>
                      </div>
                    </div>
                    {screenshotError && (
                      <p className="text-[11px] font-bold text-[#B8322C] mt-1">{screenshotError}</p>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2 text-[11px] text-slate-700">
                    <ShieldCheck className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
                    <span>
                      {isMarathi ? (
                        <>सादर केल्यानंतर पेमेंट स्थिती <strong>प्रलंबित (Pending)</strong> राहील. ॲडमिन पडताळणीनंतर अधिकृत PDF पावती उपलब्ध होईल.</>
                      ) : (
                        <>After submission, payment status remains <strong>Pending</strong>. Official PDF receipt is available after admin verification.</>
                      )}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingPayment}
                    className="w-full min-h-[46px] py-3 bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 text-xs disabled:opacity-75 cursor-pointer"
                  >
                    {submittingPayment ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{isMarathi ? 'सादर करत आहे...' : 'Submitting...'}</span>
                      </>
                    ) : (
                      <>
                        <span>{isMarathi ? 'पेमेंट पडताळणीसाठी सादर करा' : 'Submit Payment for Verification'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Protected Screenshot Viewer Modal */}
      {proofModal.open && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={closeProofModal}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
              <span>{isMarathi ? 'पेमेंट स्क्रीनशॉट' : 'Payment Screenshot'} ({proofModal.paymentNumber})</span>
              <button
                type="button"
                onClick={closeProofModal}
                aria-label={isMarathi ? 'बंद करा' : 'Close'}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {proofModal.loading ? (
              <div className="py-12 text-center text-xs text-slate-600">
                {isMarathi ? 'लोड होत आहे...' : 'Loading...'}
              </div>
            ) : proofModal.url ? (
              <img
                src={proofModal.url}
                alt={`Payment screenshot ${proofModal.paymentNumber}`}
                className="w-full max-h-[65vh] object-contain rounded-2xl bg-slate-50 border border-slate-200"
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
