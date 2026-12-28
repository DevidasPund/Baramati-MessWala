import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  CreditCard,
  CheckCircle2,
  XCircle,
  Printer,
  Download,
  FileText,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import {
  formatCurrencyIN,
  formatDateIST,
  formatTimeIST,
  getStatusBadgeStyle,
  getStatusLabel,
} from './DashboardSections';

/**
 * Resolve uploaded payment proof URL safely across local /uploads and relative paths.
 */
export const resolveProofUrl = (rawUrl) => {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) return rawUrl;
  return rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
};

/**
 * Record Payment Modal with auto-fetched Customer Outstanding Balance & Invoice selector
 */
export const RecordPaymentModal = ({
  open,
  onClose,
  customers,
  invoices,
  payments = [],
  prefill,
  onSaved,
  isMarathi,
}) => {
  const [customerId, setCustomerId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  );
  const [remarks, setRemarks] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const idempotencyRef = useRef('');

  useEffect(() => {
    if (open) {
      idempotencyRef.current = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setCustomerId(prefill?.customerId || '');
      setInvoiceId(prefill?.invoiceId || '');
      setAmount(prefill?.amount || '');
      setPaymentMethod(prefill?.paymentMethod || 'CASH');
      setTransactionRef('');
      setRemarks(prefill?.remarks || '');
      setFormError('');
    }
  }, [open, prefill]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const unpaidCustomerInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) => inv.customerId === customerId && inv.status !== 'PAID' && Number(inv.balanceDue || 0) > 0
      ),
    [invoices, customerId]
  );

  const customerOutstanding = useMemo(
    () => unpaidCustomerInvoices.reduce((s, inv) => s + Number(inv.balanceDue || 0), 0),
    [unpaidCustomerInvoices]
  );

  const customerFinancials = useMemo(() => {
    if (!customerId) return null;
    const custInvoices = invoices.filter((inv) => inv.customerId === customerId);
    const totalInvoiced = custInvoices.reduce((s, inv) => s + Number(inv.totalAmount || 0), 0);
    const custPayments = payments.filter((p) => p.customerId === customerId);
    const verifiedPaid = custPayments
      .filter((p) => p.status === 'VERIFIED')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const pendingVerification = custPayments
      .filter((p) => p.status === 'PENDING')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    return { totalInvoiced, verifiedPaid, remainingBalance: customerOutstanding, pendingVerification };
  }, [customerId, invoices, payments, customerOutstanding]);

  if (!open) return null;

  const handleCustomerChange = (newCid) => {
    setCustomerId(newCid);
    const matches = invoices.filter(
      (inv) => inv.customerId === newCid && inv.status !== 'PAID' && Number(inv.balanceDue || 0) > 0
    );
    if (matches.length > 0) {
      setInvoiceId(matches[0].id);
      setAmount(String(Number(matches[0].balanceDue)));
    } else {
      setInvoiceId('');
      setAmount('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    const numericAmt = Number(amount);
    if (!customerId || !Number.isFinite(numericAmt) || numericAmt <= 0) {
      const msg = isMarathi ? 'कृपया ग्राहक आणि वैध रक्कम भरा.' : 'Select customer and valid amount.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const cleanRef = transactionRef.trim();
    if (cleanRef) {
      const duplicate = payments.some(
        (p) =>
          p.status !== 'REJECTED' &&
          p.transactionRef &&
          p.transactionRef.trim().toLowerCase() === cleanRef.toLowerCase()
      );
      if (duplicate) {
        const msg = isMarathi
          ? 'हा UTR / संदर्भ क्रमांक आधीच नोंदवला आहे.'
          : 'This UTR / reference number has already been recorded.';
        setFormError(msg);
        toast.error(msg);
        return;
      }
    }

    setSaving(true);
    try {
      await api.post('/payments/manual-record', {
        customerId,
        invoiceId: invoiceId || null,
        amount: numericAmt,
        paymentMethod,
        transactionRef: transactionRef.trim() || null,
        paymentDate,
        remarks: remarks.trim() || null,
        idempotencyKey: idempotencyRef.current,
      });
      toast.success(
        isMarathi
          ? 'पेमेंट यशस्वीरीत्या नोंदवले गेले आणि बाकी रक्कम अद्ययावत झाली!'
          : 'Payment recorded and balances updated!'
      );
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'पेमेंट नोंदणी अयशस्वी.' : 'Failed to record payment.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full border border-[#EAE3D2] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#FFC94A]" />
            <div>
              <h3 className="font-extrabold text-sm sm:text-base">
                {isMarathi ? 'नवीन पेमेंट नोंदवा (Record Payment)' : 'Record Payment'}
              </h3>
              <p className="text-[11px] text-emerald-200">
                {isMarathi ? 'नोंदवताच इनव्हॉइस व ग्राहक बाकी अद्ययावत होईल' : 'Balances reconcile atomically'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs overflow-y-auto">
          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">
              {isMarathi ? 'ग्राहक निवडा *' : 'Select Customer *'}
            </label>
            <select
              required
              value={customerId}
              onChange={(e) => handleCustomerChange(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold text-[#123F30]"
            >
              <option value="">{isMarathi ? '-- ग्राहक निवडा --' : '-- Select Customer --'}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customerCode}) • {c.phone}
                </option>
              ))}
            </select>
          </div>

          {selectedCustomer && customerFinancials && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-[#F0F6F2] border border-[#CCE6D8]">
              <div>
                <div className="text-[10px] font-bold text-stone-600">{isMarathi ? 'एकूण बिल' : 'Total Invoiced'}</div>
                <div className="font-mono font-extrabold text-[#123F30]">{formatCurrencyIN(customerFinancials.totalInvoiced)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#1F5C3D]">{isMarathi ? 'प्रमाणित जमा' : 'Verified Paid'}</div>
                <div className="font-mono font-extrabold text-[#1F5C3D]">{formatCurrencyIN(customerFinancials.verifiedPaid)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#9A3412]">{isMarathi ? 'शिल्लक बाकी' : 'Remaining'}</div>
                <div className="font-mono font-black text-[#9A3412]">{formatCurrencyIN(customerFinancials.remainingBalance)}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-amber-800">{isMarathi ? 'प्रलंबित UPI' : 'Pending Verify'}</div>
                <div className="font-mono font-bold text-amber-800">{formatCurrencyIN(customerFinancials.pendingVerification)}</div>
              </div>
            </div>
          )}
          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {formError}
            </div>
          )}

          {customerId && (
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'संबंधित इनव्हॉइस निवडा' : 'Link Invoice (Optional)'}
              </label>
              <select
                value={invoiceId}
                onChange={(e) => {
                  const inv = unpaidCustomerInvoices.find((x) => x.id === e.target.value);
                  setInvoiceId(e.target.value);
                  if (inv) setAmount(String(Number(inv.balanceDue)));
                }}
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold text-[#123F30]"
              >
                {unpaidCustomerInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} ({inv.billingMonth}/{inv.billingYear}) — {isMarathi ? 'बाकी:' : 'Due:'}{' '}
                    {formatCurrencyIN(inv.balanceDue)}
                  </option>
                ))}
                <option value="">{isMarathi ? 'अगाऊ जमा / सामान्य पेमेंट (Advance)' : 'Advance Credit (No Invoice)'}</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'जमा रक्कम (₹) *' : 'Amount (₹) *'}
              </label>
              <input
                type="number"
                required
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2500"
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-black text-[#123F30]"
              />
            </div>

            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'पेमेंट पद्धत *' : 'Method *'}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold text-[#123F30]"
              >
                <option value="CASH">{isMarathi ? 'रोख (Cash)' : 'Cash'}</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'व्यवहार संदर्भ / UTR' : 'Transaction Reference'}
              </label>
              <input
                type="text"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="UTR / Receipt No."
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-mono"
              />
            </div>
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'पेमेंट दिनांक' : 'Payment Date'}
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'नोंद / शेरा' : 'Notes'}</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={isMarathi ? 'उदा. मासिक मेस बिल जमा' : 'Monthly bill payment note'}
              className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[44px] bg-stone-100 hover:bg-stone-200 text-stone-700 font-extrabold rounded-xl cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 min-h-[44px] bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold rounded-xl shadow-xs disabled:opacity-75 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? (isMarathi ? 'नोंदवत आहे...' : 'Recording...') : isMarathi ? 'पेमेंट जमा करा' : 'Confirm Payment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Payment Verification Confirmation or Rejection Reason Modal (Section 12)
 */
export const PaymentVerifyActionModal = ({ target, mode, onClose, onCompleted, isMarathi }) => {
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setNotes(
      mode === 'VERIFY'
        ? isMarathi ? 'बँक/UPI खात्यावर रक्कम तपासून प्रमाणित केले' : 'Confirmed receipt in bank account'
        : ''
    );
  }, [target, mode, isMarathi]);

  if (!target || !mode) return null;

  const isReject = mode === 'REJECT';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (isReject && !notes.trim()) {
      toast.error(isMarathi ? 'पेमेंट नाकारण्याचे कारण प्रविष्ट करा.' : 'Rejection reason is required.');
      return;
    }

    setSubmitting(true);
    try {
      await api.put(`/payments/${target.id}/verify`, {
        status: isReject ? 'REJECTED' : 'VERIFIED',
        notes: notes.trim(),
      });
      toast.success(
        isReject
          ? (isMarathi ? 'पेमेंट नाकारले गेले.' : 'Payment rejected.')
          : (isMarathi ? 'पेमेंट यशस्वीरीत्या प्रमाणित केले!' : 'Payment verified successfully!')
      );
      onCompleted?.();
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'प्रक्रिया अयशस्वी झाली.' : 'Verification failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full border border-[#EAE3D2] shadow-2xl overflow-hidden">
        <div className={`px-5 py-4 text-white flex items-center justify-between ${isReject ? 'bg-rose-700' : 'bg-[#123F30]'}`}>
          <div className="flex items-center gap-2">
            {isReject ? <XCircle className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5 text-[#FFC94A]" />}
            <h3 className="font-extrabold text-sm">
              {isReject
                ? (isMarathi ? 'पेमेंट नाकारा (Reject)' : 'Reject Payment')
                : (isMarathi ? 'पेमेंट प्रमाणित करा (Confirm Paid)' : 'Verify Payment')}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#123F30]">{target.customer?.name}</span>
              <span className="font-black text-base text-[#205D48]">{formatCurrencyIN(target.amount)}</span>
            </div>
            <div className="text-[11px] text-stone-500 font-mono">
              {target.paymentNumber} • {target.paymentMethod} {target.transactionRef ? `• Ref: ${target.transactionRef}` : ''}
            </div>
          </div>

          {!isReject && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {isMarathi
                  ? 'फक्त स्क्रीनशॉटवर विश्वास न ठेवता तुमच्या बँक/UPI अ‍ॅपमध्ये रक्कम जमा झाल्याची खात्री करूनच प्रमाणित करा.'
                  : 'Confirm funds were genuinely received in your bank/UPI account before approving.'}
              </span>
            </div>
          )}

          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">
              {isReject ? (isMarathi ? 'नाकारण्याचे कारण *' : 'Rejection Reason *') : (isMarathi ? 'पडताळणी नोंद' : 'Verification Note')}
            </label>
            <textarea
              rows={3}
              required={isReject}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isReject ? (isMarathi ? 'उदा. अवैध UTR / रक्कम खात्यावर जमा झाली नाही' : 'Reason for rejection') : ''}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-medium outline-hidden"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[42px] bg-stone-100 rounded-xl font-extrabold text-stone-700 cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`flex-1 py-2.5 min-h-[42px] text-white font-extrabold rounded-xl disabled:opacity-75 cursor-pointer ${
                isReject ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#205D48] hover:bg-[#123F30]'
              }`}
            >
              {submitting
                ? (isMarathi ? 'प्रक्रिया सुरू...' : 'Processing...')
                : isReject
                ? (isMarathi ? 'नाकारा' : 'Confirm Rejection')
                : (isMarathi ? 'होय, प्रमाणित करा' : 'Confirm Verified')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Verified Payment Printable & Downloadable Receipt Modal (Section 15)
 */
export const PaymentReceiptModal = ({ payment, onClose, isMarathi }) => {
  if (!payment) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full border border-[#EAE3D2] shadow-2xl overflow-hidden">
        <div className="bg-[#205D48] text-white p-5 flex items-center justify-between print:bg-[#205D48]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFC94A] text-[#123F30] font-black text-sm flex items-center justify-center">
              BM
            </div>
            <div>
              <h3 className="font-extrabold text-sm">{isMarathi ? 'बारामती मेसवाला — अधिकृत पावती' : 'Baramati MessWala — Official Receipt'}</h3>
              <p className="text-[11px] font-mono text-emerald-200">{payment.paymentNumber}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 print:hidden cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] text-center space-y-1">
            <div className="text-[11px] font-extrabold text-[#205D48] uppercase">{isMarathi ? 'जमा रक्कम' : 'Amount Received'}</div>
            <div className="text-3xl font-black text-[#123F30]">{formatCurrencyIN(payment.amount)}</div>
            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(payment.status)}`}>
              {getStatusLabel(payment.status, isMarathi)}
            </span>
          </div>

          <div className="space-y-2 p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2]">
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">{isMarathi ? 'ग्राहक:' : 'Customer:'}</span>
              <span className="font-extrabold text-[#123F30]">{payment.customer?.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">{isMarathi ? 'ग्राहक ID:' : 'Customer ID:'}</span>
              <span className="font-mono font-bold text-[#205D48]">{payment.customer?.customerCode}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">{isMarathi ? 'दिनांक (IST):' : 'Date (IST):'}</span>
              <span className="font-semibold">{formatTimeIST(payment.verifiedAt || payment.createdAt, isMarathi)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">{isMarathi ? 'पद्धत:' : 'Method:'}</span>
              <span className="font-bold">{payment.paymentMethod}</span>
            </div>
            {payment.transactionRef && (
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">{isMarathi ? 'UTR / संदर्भ:' : 'Reference:'}</span>
                <span className="font-mono font-bold">{payment.transactionRef}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-stone-500">{isMarathi ? 'इनव्हॉइस:' : 'Invoice Ref:'}</span>
              <span className="font-mono font-bold">{payment.invoice?.invoiceNumber || (isMarathi ? 'अगाऊ जमा' : 'Advance Credit')}</span>
            </div>
            {payment.invoice && (
              <div className="flex justify-between gap-2 pt-1 border-t border-[#EAE3D2]">
                <span className="text-stone-500">{isMarathi ? 'इनव्हॉइस बाकी:' : 'Remaining Balance:'}</span>
                <span className="font-black text-[#9A3412]">{formatCurrencyIN(payment.invoice.balanceDue)}</span>
              </div>
            )}
          </div>

          <div className="flex gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 py-2.5 min-h-[42px] bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isMarathi ? 'प्रिंट' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadProtectedFile(`/payments/${payment.id}/receipt/pdf`, `Receipt_${payment.paymentNumber}.pdf`).catch((e) =>
                  toast.error(e.message)
                )
              }
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] text-white font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isMarathi ? 'PDF पावती' : 'Receipt PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Detailed Invoice Preview & Print/Download Modal (Section 14)
 */
export const InvoicePreviewModal = ({ invoice, onClose, onCollectPayment, isMarathi }) => {
  if (!invoice) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full border border-[#EAE3D2] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#FFC94A]" />
            <div>
              <h3 className="font-extrabold text-sm">{invoice.invoiceNumber}</h3>
              <p className="text-[11px] text-emerald-200">{invoice.customer?.name} ({invoice.customer?.customerCode})</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 print:hidden cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
            <div>
              <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'एकूण बिल' : 'Total'}</div>
              <div className="font-black text-[#123F30]">{formatCurrencyIN(invoice.totalAmount)}</div>
            </div>
            <div>
              <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'जमा' : 'Paid'}</div>
              <div className="font-black text-[#205D48]">{formatCurrencyIN(invoice.paidAmount)}</div>
            </div>
            <div>
              <div className="text-[10px] text-stone-600 font-bold">{isMarathi ? 'बाकी' : 'Balance'}</div>
              <div className="font-black text-[#9A3412]">{formatCurrencyIN(invoice.balanceDue)}</div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-stone-600">
            <span>{isMarathi ? 'कालावधी:' : 'Period:'} {invoice.billingMonth}/{invoice.billingYear}</span>
            <span>{isMarathi ? 'देय तारीख:' : 'Due:'} {formatDateIST(invoice.dueDate, isMarathi)}</span>
          </div>

          {invoice.items?.length > 0 && (
            <div className="border border-[#EAE3D2] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6ED] text-stone-600 font-bold border-b border-[#EAE3D2]">
                  <tr>
                    <th className="py-2 px-3">{isMarathi ? 'तपशील' : 'Item'}</th>
                    <th className="py-2 px-3 text-right">{isMarathi ? 'रक्कम' : 'Amount'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5EFE6]">
                  {invoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-medium text-[#123F30]">{it.description}</td>
                      <td className="py-2 px-3 font-bold text-right">{formatCurrencyIN(it.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap gap-2 print:hidden pt-1">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 py-2.5 min-h-[42px] bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isMarathi ? 'प्रिंट' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadProtectedFile(`/invoices/${invoice.id}/pdf`, `Invoice_${invoice.invoiceNumber}.pdf`).catch((e) =>
                  toast.error(e.message)
                )
              }
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] text-white font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isMarathi ? 'PDF डाउनलोड' : 'Download PDF'}</span>
            </button>
            {Number(invoice.balanceDue || 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCollectPayment?.(invoice);
                }}
                className="w-full py-2.5 min-h-[42px] bg-[#FFC94A] text-[#123F30] font-black rounded-xl cursor-pointer"
              >
                {isMarathi ? 'या बिलासाठी पेमेंट जमा करा' : 'Record Payment for Invoice'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
