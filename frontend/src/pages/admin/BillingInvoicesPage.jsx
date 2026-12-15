import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Plus,
  Search,
  Filter,
  Download,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  MessageCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import { buildWhatsAppUrl } from '../../utils/phone';
import { useLanguage } from '../../context/LanguageContext';

export const BillingInvoicesPage = () => {
  const { isMarathi } = useLanguage();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Batch Generation Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().split('T')[0];
  });

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const res = await api.get('/invoices', {
        params: {
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          search: search || undefined,
          limit: 30,
        },
      });
      if (res?.data?.invoices) {
        setInvoices(res.data.invoices);
      }
    } catch (err) {
      toast.error(isMarathi ? 'इनव्हॉइस माहिती लोड करण्यात अडचण आली' : 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [statusFilter, search]);

  const handleGenerateBills = async (e) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await api.post('/invoices/generate', {
        month: Number(month),
        year: Number(year),
        dueDate,
      });
      toast.success(res.message || (isMarathi ? 'मासिक बिलिंग यशस्वीरित्या तयार केले!' : 'Monthly billing generated successfully!'));
      setModalOpen(false);
      fetchInvoices();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'बिलिंग तयार करता आले नाही' : 'Failed to generate billing'));
    } finally {
      setGenerating(false);
    }
  };

  const getMonthName = (m) => {
    const monthsMr = [
      'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
      'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर',
    ];
    const monthsEn = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    return (isMarathi ? monthsMr[m - 1] : monthsEn[m - 1]) || `${m}`;
  };

  const handleSendWhatsApp = (inv) => {
    const rawPhone = inv.customer?.phone || '';
    const monthName = getMonthName(inv.billingMonth);
    const text = isMarathi
      ? `नमस्कार ${inv.customer?.name || 'सभासद'} जी,\n\nबारामती मेसवाला कडून आपले ${monthName} ${inv.billingYear} चे मासिक मेस बिल:\n📄 इनव्हॉइस क्र: ${inv.invoiceNumber}\n💰 एकूण बिल: ₹${Number(inv.totalAmount).toLocaleString('en-IN')}\n⚠️ बाकी रक्कम: ₹${Number(inv.balanceDue).toLocaleString('en-IN')}\n📅 देय तारीख: ${inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-IN') : 'लवकरच'}\n\nकृपया आपले बिल Google Pay / PhonePe (UPI) द्वारे किंवा काऊंटरवर रोख भरून सहकार्य करावे.\nधन्यवाद!\n- बारामती मेसवाला`
      : `Hello ${inv.customer?.name || 'Member'},\n\nYour monthly mess bill from Baramati Messwala for ${monthName} ${inv.billingYear}:\n📄 Invoice No: ${inv.invoiceNumber}\n💰 Total Bill: ₹${Number(inv.totalAmount).toLocaleString('en-IN')}\n⚠️ Balance Due: ₹${Number(inv.balanceDue).toLocaleString('en-IN')}\n📅 Due Date: ${inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-IN') : 'Soon'}\n\nPlease pay via Google Pay / PhonePe (UPI) or cash at the counter.\nThank you!\n- Baramati Messwala`;

    const waUrl = buildWhatsAppUrl(rawPhone, text);
    if (!waUrl || waUrl === '#') {
      toast.error(isMarathi ? 'ग्राहकाचा वैध मोबाईल नंबर उपलब्ध नाही' : 'Valid customer mobile number unavailable');
      return;
    }
    window.open(waUrl, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-6 h-6 text-blue-600" />
            <span>{isMarathi ? 'मासिक बिले व इनव्हॉइस' : 'Billing & Invoices'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'बारामती मेसवाला • मासिक मेस बिले (सबस्क्रिप्शन + अतिरिक्त जेवण), बाकी रक्कम व डिजिटल PDF पावत्या'
              : 'Baramati Messwala • Monthly bills, outstanding dues, and digital PDF invoices'}
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isMarathi ? 'मासिक बिले तयार करा' : 'Generate Monthly Bills'}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-600 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder={isMarathi ? 'इनव्हॉइस क्र. किंवा सभासदाचे नाव...' : 'Search invoice no. or customer...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-medium"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-600 shrink-0" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">{isMarathi ? 'सर्व बिले (All)' : 'All Invoices'}</option>
            <option value="PENDING">{isMarathi ? 'बाकी बिले (Pending)' : 'Pending'}</option>
            <option value="PARTIALLY_PAID">{isMarathi ? 'अंशतः भरलेले (Partial)' : 'Partially Paid'}</option>
            <option value="PAID">{isMarathi ? 'पूर्ण भरलेले (Paid)' : 'Paid'}</option>
            <option value="OVERDUE">{isMarathi ? 'मुदत संपलेले (Overdue)' : 'Overdue'}</option>
          </select>
        </div>
      </div>

      {/* Invoices Table & Mobile Cards */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="text-center py-20 text-xs text-slate-500 font-medium">
            {isMarathi ? 'बिले लोड होत आहेत...' : 'Loading invoices...'}
          </div>
        ) : invoices.length > 0 ? (
          <>
            {/* Mobile Compact Cards */}
            <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
              {invoices.map((inv) => (
                <div key={inv.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{inv.customer?.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{inv.invoiceNumber} • {getMonthName(inv.billingMonth)} {inv.billingYear}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      inv.status === 'PAID' ? 'bg-emerald-50 text-emerald-700' : inv.status === 'PARTIALLY_PAID' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {inv.status === 'PAID'
                        ? (isMarathi ? 'पूर्ण भरले' : 'Paid')
                        : inv.status === 'PARTIALLY_PAID'
                        ? (isMarathi ? 'अंशतः भरले' : 'Partial')
                        : (isMarathi ? 'बाकी' : 'Due')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2 rounded-xl text-[11px]">
                    <div><span className="text-slate-600">{isMarathi ? 'एकूण देय:' : 'Total:'}</span> <span className="font-bold text-slate-900">₹{Number(inv.totalAmount).toLocaleString('en-IN')}</span></div>
                    <div><span className="text-slate-600">{isMarathi ? 'बाकी:' : 'Due:'}</span> <span className="font-bold text-rose-600">₹{Number(inv.balanceDue).toLocaleString('en-IN')}</span></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendWhatsApp(inv)}
                      className="flex-1 py-2 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1 min-h-[40px]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'व्हॉट्सॲप' : 'WhatsApp'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                      className="flex-1 py-2 text-blue-700 bg-blue-50 hover:bg-blue-100 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1 min-h-[40px] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'PDF पावती' : 'PDF Invoice'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-5">{isMarathi ? 'इनव्हॉइस क्र.' : 'Invoice No.'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'सभासदाचे नाव' : 'Customer'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'बिलिंग कालावधी' : 'Billing Period'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'योजना शुल्क' : 'Plan Fee'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'अतिरिक्त जेवण' : 'Extra Meals'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'एकूण देय' : 'Total'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'बाकी रक्कम' : 'Balance Due'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'स्थिती' : 'Status'}</th>
                  <th className="py-3 px-5 text-right">{isMarathi ? 'PDF इनव्हॉइस' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5 font-bold font-mono text-slate-900">{inv.invoiceNumber}</td>
                    <td className="py-3.5 px-5">
                      <div className="font-bold text-slate-900">{inv.customer?.name}</div>
                      <div className="text-[10px] font-mono text-slate-600">{inv.customer?.customerCode}</div>
                    </td>
                    <td className="py-3.5 px-5 text-slate-600 font-semibold">
                      {getMonthName(inv.billingMonth)} {inv.billingYear}
                    </td>
                    <td className="py-3.5 px-5">₹{Number(inv.subscriptionAmount).toLocaleString('en-IN')}</td>
                    <td className="py-3.5 px-5 text-slate-600">
                      ₹{(Number(inv.extraMealCharges) + Number(inv.guestMealCharges)).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-5 font-bold text-slate-900">
                      ₹{Number(inv.totalAmount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-5 font-bold text-rose-600">
                      ₹{Number(inv.balanceDue).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        inv.status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.status === 'PARTIALLY_PAID'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}>
                        {inv.status === 'PAID'
                          ? (isMarathi ? 'पूर्ण भरले' : 'Paid')
                          : inv.status === 'PARTIALLY_PAID'
                          ? (isMarathi ? 'अंशतः भरले' : 'Partial')
                          : (isMarathi ? 'बाकी' : 'Due')}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(inv)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold rounded-lg transition-colors cursor-pointer"
                          title={isMarathi ? 'ग्राहकाला व्हॉट्सॲपवर बिल पाठवा' : 'Send bill on WhatsApp'}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{isMarathi ? 'व्हॉट्सॲप' : 'WhatsApp'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 font-bold rounded-lg transition-colors cursor-pointer"
                          title={isMarathi ? 'अधिकृत PDF इनव्हॉइस डाउनलोड करा' : 'Download PDF invoice'}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{isMarathi ? 'PDF पावती' : 'PDF Invoice'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        ) : (
          <div className="text-center py-16 space-y-2">
            <Receipt className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-500">
              {isMarathi ? 'कोणतेही बिल आढळले नाही.' : 'No invoices found.'}
            </p>
          </div>
        )}
      </div>

      {/* Batch Generation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isMarathi ? 'मासिक बिले तयार करा (Run Billing)' : 'Generate Monthly Bills'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-600 hover:text-slate-900">✕</button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              {isMarathi
                ? 'सिस्टीम निवडलेल्या महिन्यासाठी सर्व सक्रिय सभासदांचे सबस्क्रिप्शन आणि मंजूर अतिरिक्त जेवणे मोजून आपोआप डिजिटल इनव्हॉइस तयार करेल.'
                : 'Automatically calculates active subscriptions and approved extra meals for all members to generate digital invoices.'}
            </p>

            <form onSubmit={handleGenerateBills} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'बिलिंग महिना' : 'Billing Month'}
                  </label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-semibold"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        {getMonthName(m)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'वर्ष' : 'Year'}
                  </label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'बिल भरण्याची शेवटची तारीख' : 'Payment Due Date'}
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700"
                >
                  {isMarathi ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl font-bold shadow-xs disabled:opacity-75"
                >
                  {generating
                    ? (isMarathi ? 'बिलिंग प्रक्रिया चालू आहे...' : 'Generating...')
                    : (isMarathi ? 'सर्व बिले तयार करा' : 'Generate All Bills')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
