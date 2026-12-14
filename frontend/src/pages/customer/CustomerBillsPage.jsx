import React, { useState, useEffect, useRef } from 'react';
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
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import api, {
  downloadProtectedFile,
  fetchProtectedScreenshotUrl,
} from '../../services/api';
import { PaymentsSkeleton } from '../../components/common/StatePrimitives';
import { validateUtrFrontend } from '../../utils/utrValidator';
import { formatDateDDMMYYYY } from '../../utils/date';
import {
  validateScreenshotFile,
  isValidUpiIntentPayload,
  isLikelyMobileUpiDevice,
} from '../../utils/upi';

export const CustomerBillsPage = () => {
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Pay Modal & Verified UPI Intent State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loadingUpi, setLoadingUpi] = useState(false);
  const [upiIntent, setUpiIntent] = useState(null);
  const [upiError, setUpiError] = useState('');
  const [upiLaunchNotice, setUpiLaunchNotice] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotError, setScreenshotError] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Private Screenshot Viewer Modal State
  const [proofModal, setProofModal] = useState({ open: false, url: null, loading: false, paymentNumber: '' });
  const proofRevokeRef = useRef(null);

  const fetchBillingData = async () => {
    setLoading(true);
    try {
      const [invRes, payRes] = await Promise.all([
        api.get('/invoices'),
        api.get('/payments'),
      ]);
      if (invRes?.data?.invoices) setInvoices(invRes.data.invoices);
      if (payRes?.data?.payments) setPayments(payRes.data.payments);
    } catch {
      toast.error('बिल व पेमेंट माहिती लोड करण्यात अडचण आली');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBillingData();
    return () => {
      if (proofRevokeRef.current) {
        proofRevokeRef.current();
        proofRevokeRef.current = null;
      }
    };
  }, []);

  const openPayModal = async (inv) => {
    setSelectedInvoice(inv);
    setUpiIntent(null);
    setUpiError('');
    setUpiLaunchNotice('');
    setTransactionRef('');
    setScreenshotFile(null);
    setScreenshotError('');
    setPayModalOpen(true);
    setLoadingUpi(true);

    try {
      const res = await api.get('/payments/upi-intent', {
        params: { invoiceId: inv.id },
      });
      const intent = res?.data;
      if (!isValidUpiIntentPayload(intent)) {
        setUpiError('मेसचे UPI पेमेंट तपशील अवैध आहेत. कृपया व्यवस्थापकांशी संपर्क साधा.');
        return;
      }
      setUpiIntent(intent);
    } catch (err) {
      setUpiError(err.message || 'UPI पेमेंट लिंक तयार करता आली नाही.');
    } finally {
      setLoadingUpi(false);
    }
  };

  const handleOpenUpiApp = () => {
    if (!upiIntent?.upiUrl || !isValidUpiIntentPayload(upiIntent)) {
      toast.error('वैध UPI पेमेंट तपशील उपलब्ध नाहीत.');
      return;
    }

    if (!isLikelyMobileUpiDevice()) {
      setUpiLaunchNotice(
        'तुम्ही डेस्कटॉप/लॅपटॉपवर आहात. कृपया फोनवरील PhonePe, Google Pay किंवा BHIM अॅपने वरील QR कोड स्कॅन करा आणि नंतर खाली १२-अंकी UTR क्रमांक टाका.'
      );
      return;
    }

    try {
      window.location.href = upiIntent.upiUrl;
      setUpiLaunchNotice(
        'UPI अॅप न उघडल्यास वरील QR कोड स्कॅन करा किंवा UPI ID कॉपी करून पेमेंट पूर्ण करा.'
      );
    } catch {
      setUpiLaunchNotice(
        'या डिव्हाइसवर थेट UPI अॅप उघडता आले नाही. कृपया वरील QR कोड स्कॅन करून पेमेंट करा.'
      );
    }
  };

  const handleCopyUpiId = async () => {
    if (!upiIntent?.upiId) return;
    try {
      await navigator.clipboard.writeText(upiIntent.upiId);
      toast.success(`UPI ID कॉपी झाला: ${upiIntent.upiId}`);
    } catch {
      toast.error('UPI ID कॉपी करता आला नाही');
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
      toast.error('वैध UPI पेमेंट तपशील लोड होणे आवश्यक आहे.');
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

    setSubmittingPayment(true);
    try {
      const formData = new FormData();
      formData.append('invoiceId', selectedInvoice?.id || upiIntent.invoiceId || '');
      formData.append('amount', String(upiIntent.amount));
      formData.append('paymentMethod', 'UPI');
      formData.append('transactionRef', utrValidation.normalized);
      if (screenshotFile) {
        formData.append('screenshot', screenshotFile);
      }

      const res = await api.post('/payments', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success(res.message || 'पेमेंट यशस्वीरित्या सादर केले! ॲडमिन मंजुरी प्रलंबित आहे.');
      setPayModalOpen(false);
      fetchBillingData();
    } catch (err) {
      toast.error(err.message || 'पेमेंट सादर करण्यात त्रुटी आली');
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
      toast.error(err.message || 'स्क्रीनशॉट उघडता आला नाही');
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
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            माझे मासिक बिल व UPI पेमेंट
          </h2>
          <p className="text-xs text-slate-600 font-medium">
            मासिक स्टेटमेंट पाहा, अधिकृत UPI द्वारे पैसे भरा आणि मंजुरीनंतर PDF पावती डाउनलोड करा
          </p>
        </div>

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
            <span>थकबाकी भरा — Pay Now (₹{totalOutstanding.toLocaleString('en-IN')})</span>
          </button>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4 min-w-0 max-w-full">
        <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">एकूण बाकी रक्कम</span>
          <div className={`text-lg sm:text-2xl font-extrabold mt-0.5 sm:mt-1 break-words ${totalOutstanding > 0 ? 'text-[#B8322C]' : 'text-[#1A6B48]'}`}>
            ₹{totalOutstanding.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
            {totalOutstanding > 0 ? 'कृपया लवकरात लवकर भरा' : 'सर्व बिले पूर्ण भरली'}
          </div>
        </div>

        <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">एकूण बिले</span>
          <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-0.5 sm:mt-1">{invoices.length}</div>
          <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">मासिक स्टेटमेंट्स</div>
        </div>

        <div className="min-w-0 max-w-full col-span-2 md:col-span-1 bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#1A6B48] block break-words">एकूण भरलेली रक्कम</span>
          <div className="text-lg sm:text-2xl font-extrabold text-[#1A6B48] mt-0.5 sm:mt-1 break-words">
            ₹{payments.filter((p) => p.status === 'VERIFIED').reduce((acc, p) => acc + Number(p.amount), 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5">यशस्वी जमा व्यवहार</div>
        </div>
      </div>

      {/* 1. Invoices Table */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#205D48]" />
            <h3 className="text-sm font-bold text-[#24352D]">मासिक बिल स्टेटमेंट यादी</h3>
          </div>
          <span className="text-xs text-slate-600 font-medium">एकूण: {invoices.length} बिले</span>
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
                      <span className="text-slate-600 ml-2">महिना: {inv.billingMonth}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      inv.status === 'PAID'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : inv.status === 'PARTIALLY_PAID'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}>
                      {inv.status === 'PAID' ? '✓ पूर्ण भरले' : inv.status === 'PARTIALLY_PAID' ? 'अंशतः बाकी' : 'थकबाकी'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2 rounded-xl text-[11px]">
                    <div><span className="text-slate-600 block">एकूण</span><span className="font-bold">₹{Number(inv.totalAmount).toLocaleString('en-IN')}</span></div>
                    <div><span className="text-slate-600 block">जमा</span><span className="font-bold text-[#1A6B48]">₹{Number(inv.paidAmount).toLocaleString('en-IN')}</span></div>
                    <div><span className="text-slate-600 block">बाकी</span><span className={`font-bold ${Number(inv.balanceDue) > 0 ? 'text-[#B8322C]' : 'text-slate-600'}`}>₹{Number(inv.balanceDue).toLocaleString('en-IN')}</span></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                      className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1 min-h-[40px] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF बिल</span>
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
                    <th className="py-3.5 px-5">बिल क्रमांक</th>
                    <th className="py-3.5 px-5">महिना</th>
                    <th className="py-3.5 px-5 text-right">एकूण रक्कम</th>
                    <th className="py-3.5 px-5 text-right">भरलेली रक्कम</th>
                    <th className="py-3.5 px-5 text-right">बाकी रक्कम</th>
                    <th className="py-3.5 px-5 text-center">स्थिती</th>
                    <th className="py-3.5 px-5 text-right">कृती</th>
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
                          {inv.status === 'PAID' ? '✓ पूर्ण भरले' : inv.status === 'PARTIALLY_PAID' ? 'अंशतः बाकी' : 'थकबाकी'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg text-[11px] transition-colors cursor-pointer"
                          title="PDF बिल डाउनलोड करा"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF बिल</span>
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
            <p>कोणतेही मासिक बिल स्टेटमेंट उपलब्ध नाही.</p>
          </div>
        )}
      </div>

      {/* 2. Payment History & Official PDF Receipts */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#1A6B48]" />
            <h3 className="text-sm font-bold text-slate-900">पेमेंट व PDF पावती इतिहास (Payment Records)</h3>
          </div>
          <span className="text-xs text-slate-600 font-medium">एकूण: {payments.length} नोंदी</span>
        </div>

        {payments.length > 0 ? (
          <>
            {/* Mobile Payment Cards */}
            <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
              {payments.map((p) => (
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
                        {p.status === 'VERIFIED' ? '✓ मंजूर (Approved)' : p.status === 'PENDING' ? 'प्रलंबित (Pending)' : 'नाकारले (Rejected)'}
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
                        <span>स्क्रीनशॉट</span>
                      </button>
                    )}
                    {p.status === 'VERIFIED' ? (
                      <button
                        type="button"
                        onClick={() => downloadProtectedFile(`/payments/${p.id}/receipt/pdf`, `Receipt_${p.paymentNumber}.pdf`).catch((e) => toast.error(e.message))}
                        className="flex-1 px-3 py-2 min-h-[40px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#FFC94A]" />
                        <span>PDF पावती (Receipt)</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-600 self-center">
                        {p.status === 'PENDING' ? 'मंजुरीनंतर PDF पावती मिळेल' : 'नाकारलेल्या पेमेंटसाठी पावती नाही'}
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
                    <th className="py-3.5 px-5">पेमेंट पावती क्र.</th>
                    <th className="py-3.5 px-5">रक्कम</th>
                    <th className="py-3.5 px-5">पद्धत</th>
                    <th className="py-3.5 px-5">व्यवहार क्रमांक (UTR)</th>
                    <th className="py-3.5 px-5">तारीख</th>
                    <th className="py-3.5 px-5">स्थिती</th>
                    <th className="py-3.5 px-5 text-right">पावती / पुरावा</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5 font-bold text-slate-900 font-mono">{p.paymentNumber}</td>
                      <td className="py-3.5 px-5 font-bold text-[#1A6B48] font-mono text-sm">
                        ₹{Number(p.amount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5 font-semibold text-slate-800">
                        {p.paymentMethod === 'UPI' ? 'ऑनलाइन UPI' : 'रोख (Cash)'}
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
                          {p.status === 'VERIFIED' ? '✓ मंजूर (Verified)' : p.status === 'PENDING' ? '⏳ प्रलंबित' : 'नाकारले'}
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
                            <span>स्क्रीनशॉट</span>
                          </button>
                        )}
                        {p.status === 'VERIFIED' ? (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(`/payments/${p.id}/receipt/pdf`, `Receipt_${p.paymentNumber}.pdf`).catch((e) => toast.error(e.message))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-lg text-[11px] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#FFC94A]" />
                            <span>PDF पावती</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-600">
                            {p.status === 'PENDING' ? 'मंजुरीनंतर' : '—'}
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
          <div className="py-12 text-center text-xs text-slate-600">अद्याप कोणतीही पेमेंट नोंद नाही.</div>
        )}
      </div>

      {/* Pay Modal with Backend-Verified UPI Deep Link & Live QR */}
      {payModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs font-sans">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 space-y-4 border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">UPI द्वारे पेमेंट करा</h3>
                <p className="text-[11px] font-mono text-slate-600">{selectedInvoice.invoiceNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                aria-label="बंद करा"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingUpi ? (
              <div className="py-10 text-center space-y-2 text-xs text-slate-600">
                <div className="w-7 h-7 border-3 border-[#205D48] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="font-bold">अधिकृत UPI पेमेंट तपशील लोड होत आहेत...</p>
              </div>
            ) : upiError ? (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
                <div className="flex items-center gap-2 font-extrabold">
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>UPI पेमेंट उपलब्ध नाही</span>
                </div>
                <p className="leading-relaxed">{upiError}</p>
              </div>
            ) : upiIntent ? (
              <>
                {/* Amount Banner */}
                <div className="rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-extrabold text-[#123F30]">देय रक्कम (Payable Amount)</div>
                    <div className="text-[11px] text-slate-600">{upiIntent.businessName} • {upiIntent.currency}</div>
                  </div>
                  <div className="text-2xl font-black text-[#123F30] font-mono">
                    ₹{Number(upiIntent.amount).toLocaleString('en-IN')}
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
                      <span>अधिकृत UPI QR</span>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">देय रक्कम</div>
                      <div className="text-lg font-black text-[#123F30] font-mono">
                        ₹{Number(upiIntent.amount).toLocaleString('en-IN')} ({upiIntent.currency})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">प्राप्तकर्ता</div>
                      <div className="font-bold text-slate-900">{upiIntent.payeeName}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-600 uppercase">UPI ID</div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900 break-all">{upiIntent.upiId}</span>
                        <button
                          type="button"
                          onClick={handleCopyUpiId}
                          title="UPI ID कॉपी करा"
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
                    <span>Pay Now — ₹{Number(upiIntent.amount).toLocaleString('en-IN')} UPI अॅपने भरा</span>
                  </button>

                  {upiLaunchNotice && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                      {upiLaunchNotice}
                    </div>
                  )}
                </div>

                {/* Manual Verification Submission Form */}
                <form onSubmit={handleSubmitPayment} className="space-y-3.5 text-xs pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                    <span className="font-bold text-slate-700">नोंदवली जाणारी रक्कम (Verified Balance):</span>
                    <span className="font-mono font-black text-sm text-[#123F30]">
                      ₹{Number(upiIntent.amount).toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      UPI UTR / व्यवहार क्रमांक (१२ अंकी) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="उदा. 432109876543"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#205D48] font-mono text-xs min-h-[44px]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 uppercase tracking-wider">
                        पेमेंट स्क्रीनशॉट (ऐच्छिक • JPG/PNG/WebP, कमाल 5MB)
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
                          काढून टाका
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
                            : 'स्क्रीनशॉट निवडा (ऐच्छिक)'}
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
                      सादर केल्यानंतर पेमेंट स्थिती <strong>प्रलंबित (Pending)</strong> राहील. ॲडमिन पडताळणीनंतर अधिकृत PDF पावती उपलब्ध होईल.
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
                        <span>सादर करत आहे...</span>
                      </>
                    ) : (
                      <>
                        <span>पेमेंट पडताळणीसाठी सादर करा</span>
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
              <span>पेमेंट स्क्रीनशॉट ({proofModal.paymentNumber})</span>
              <button
                type="button"
                onClick={closeProofModal}
                aria-label="बंद करा"
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {proofModal.loading ? (
              <div className="py-12 text-center text-xs text-slate-600">लोड होत आहे...</div>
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
