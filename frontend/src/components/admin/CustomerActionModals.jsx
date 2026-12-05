import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Edit3,
  CreditCard,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';

/**
 * Shared Edit Customer Modal (used in CustomersPage & CustomerDetailsPage)
 */
export const EditCustomerModal = ({ customer, open, onClose, onSaved, isMarathi }) => {
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    emergencyContact: '',
    deliveryRoute: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (customer && open) {
      setForm({
        name: customer.name || '',
        phone: customer.phone || '',
        email: customer.email || '',
        address: customer.address || '',
        emergencyContact: customer.emergencyContact || '',
        deliveryRoute: customer.deliveryRoute || '',
        notes: customer.notes || '',
      });
    }
  }, [customer, open]);

  if (!open || !customer) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error(isMarathi ? 'नाव आणि मोबाईल आवश्यक आहे.' : 'Name and phone are required.');
      return;
    }
    setSaving(true);
    try {
      await api.put(`/customers/${customer.id}`, form);
      toast.success(isMarathi ? 'ग्राहक माहिती अद्ययावत केली!' : 'Customer updated!');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'माहिती जतन करता आली नाही.' : 'Update failed.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-md w-full border border-[#EAE3D2] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-[#FFC94A]" />
            <h3 className="font-extrabold text-sm">
              {isMarathi ? 'ग्राहक माहिती संपादित करा' : 'Edit Customer'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'नाव *' : 'Name *'}</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50 font-semibold"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'मोबाईल *' : 'Mobile *'}</label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'ईमेल' : 'Email'}</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'पत्ता / वसतिगृह' : 'Address'}</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'डबा रूट' : 'Delivery Route'}</label>
              <input
                type="text"
                value={form.deliveryRoute}
                onChange={(e) => setForm({ ...form, deliveryRoute: e.target.value })}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50"
              />
            </div>
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'आणीबाणी संपर्क' : 'Emergency Contact'}</label>
              <input
                type="text"
                value={form.emergencyContact}
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50"
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[42px] bg-stone-100 hover:bg-stone-200 rounded-xl font-extrabold text-stone-700 cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl font-extrabold disabled:opacity-50 cursor-pointer"
            >
              {saving ? (isMarathi ? 'जतन होत आहे...' : 'Saving...') : (isMarathi ? 'बदल जतन करा' : 'Save Changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Shared Quick Payment Modal for a specific Customer
 */
export const QuickCustomerPaymentModal = ({ customer, open, onClose, onSaved, isMarathi }) => {
  const [invoices, setInvoices] = useState([]);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const idempotencyRef = useRef('');

  useEffect(() => {
    if (customer && open) {
      idempotencyRef.current = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const openInvs = (customer.invoices || []).filter((i) => Number(i.balanceDue || 0) > 0 && i.status !== 'PAID');
      setInvoices(openInvs);
      if (openInvs.length > 0) {
        setInvoiceId(openInvs[0].id);
        setAmount(String(Number(openInvs[0].balanceDue)));
      } else {
        setInvoiceId('');
        setAmount('');
      }
      setPaymentMethod('CASH');
      setTransactionRef('');
      setRemarks('');
    }
  }, [customer, open]);

  if (!open || !customer) return null;

  const totalDue = invoices.reduce((s, i) => s + Number(i.balanceDue || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error(isMarathi ? 'वैध रक्कम भरा.' : 'Enter a valid amount.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/payments/manual-record', {
        customerId: customer.id,
        invoiceId: invoiceId || null,
        amount: amt,
        paymentMethod,
        transactionRef: transactionRef || null,
        paymentDate,
        remarks,
        idempotencyKey: idempotencyRef.current,
      });
      toast.success(isMarathi ? 'पेमेंट यशस्वीरीत्या जमा केले!' : 'Payment recorded successfully!');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'पेमेंट नोंदणी अयशस्वी.' : 'Payment failed.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-md w-full border border-[#EAE3D2] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#FFC94A]" />
            <div>
              <h3 className="font-extrabold text-sm">{isMarathi ? 'पेमेंट नोंदवा' : 'Record Payment'}</h3>
              <p className="text-[11px] text-emerald-200">{customer.name} ({customer.customerCode})</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="p-3 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-between">
            <span className="font-bold text-[#9A3412]">{isMarathi ? 'एकूण बाकी बिल:' : 'Total Outstanding:'}</span>
            <span className="font-black text-base text-[#9A3412]">₹{totalDue.toLocaleString('en-IN')}</span>
          </div>

          {invoices.length > 0 && (
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">
                {isMarathi ? 'इनव्हॉइस निवडा' : 'Select Invoice'}
              </label>
              <select
                value={invoiceId}
                onChange={(e) => {
                  const inv = invoices.find((x) => x.id === e.target.value);
                  setInvoiceId(e.target.value);
                  if (inv) setAmount(String(Number(inv.balanceDue)));
                }}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold"
              >
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — {isMarathi ? 'बाकी:' : 'Due:'} ₹{Number(inv.balanceDue).toLocaleString('en-IN')}
                  </option>
                ))}
                <option value="">{isMarathi ? 'अगाऊ जमा (Advance Balance)' : 'General Advance Credit'}</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'रक्कम (₹) *' : 'Amount (₹) *'}</label>
              <input
                type="number"
                required
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-black"
              />
            </div>
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'पद्धत *' : 'Method *'}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold"
              >
                <option value="CASH">{isMarathi ? 'रोख (Cash)' : 'Cash'}</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'UTR / संदर्भ' : 'Reference / UTR'}</label>
              <input
                type="text"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="UPI Ref / Receipt"
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60"
              />
            </div>
            <div>
              <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'दिनांक' : 'Payment Date'}</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'नोंद / शेरा' : 'Notes'}</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={isMarathi ? 'ऐच्छिक टिप्पणी' : 'Optional note'}
              className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[42px] bg-stone-100 hover:bg-stone-200 rounded-xl font-extrabold text-stone-700 cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl font-extrabold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? (isMarathi ? 'जमा होत आहे...' : 'Recording...') : (isMarathi ? 'पेमेंट जमा करा' : 'Confirm Payment')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Shared Renew / Assign Subscription Modal
 */
export const RenewSubscriptionModal = ({ customer, plans, open, onClose, onSaved, isMarathi }) => {
  const existingSub = customer?.subscriptions?.[0] || null;
  const [planId, setPlanId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (customer && open) {
      setPlanId(existingSub?.planId || plans?.[0]?.id || '');
      setPaymentMethod('CASH');
    }
  }, [customer, open, existingSub, plans]);

  if (!open || !customer) return null;

  const selectedPlan = plans.find((p) => p.id === planId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !planId) return;
    setSaving(true);
    try {
      if (existingSub) {
        await api.post(`/subscriptions/${existingSub.id}/renew`, {
          planId,
          paymentMethod: paymentMethod || null,
        });
      } else {
        await api.post('/subscriptions/assign', {
          customerId: customer.id,
          planId,
          initialPaymentMethod: paymentMethod || null,
        });
      }
      toast.success(isMarathi ? 'सबस्क्रिप्शन नूतनीकरण पूर्ण झाले!' : 'Subscription renewed successfully!');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'नूतनीकरण अयशस्वी झाले.' : 'Renewal failed.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-md w-full border border-[#EAE3D2] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-[#FFC94A]" />
            <div>
              <h3 className="font-extrabold text-sm">
                {existingSub
                  ? (isMarathi ? 'सबस्क्रिप्शन नूतनीकरण (Renew)' : 'Renew Subscription')
                  : (isMarathi ? 'नवीन सबस्क्रिप्शन जोडा' : 'Assign Subscription')}
              </h3>
              <p className="text-[11px] text-emerald-200">{customer.name} ({customer.customerCode})</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">{isMarathi ? 'प्लॅन निवडा' : 'Select Plan'}</label>
            <select
              required
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — ₹{Number(p.price).toLocaleString('en-IN')} ({p.durationDays} {isMarathi ? 'दिवस' : 'days'})
                </option>
              ))}
            </select>
          </div>

          {selectedPlan && (
            <div className="p-3 rounded-xl bg-[#F0F6F2] border border-[#CCE6D8] flex items-center justify-between">
              <span className="font-bold text-[#205D48]">{isMarathi ? 'नूतनीकरण बिल रक्कम:' : 'Renewal Amount:'}</span>
              <span className="font-black text-base text-[#123F30]">₹{Number(selectedPlan.price).toLocaleString('en-IN')}</span>
            </div>
          )}

          <div>
            <label className="block font-extrabold text-[#123F30] mb-1">
              {isMarathi ? 'नूतनीकरण पेमेंट स्थिती' : 'Payment Collection'}
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 font-bold"
            >
              <option value="CASH">{isMarathi ? 'रोख प्राप्त (Cash Paid)' : 'Paid Cash'}</option>
              <option value="UPI">{isMarathi ? 'UPI प्राप्त (UPI Paid)' : 'Paid UPI'}</option>
              <option value="">{isMarathi ? 'बाकी बिल तयार करा (Pending)' : 'Create Pending Invoice'}</option>
            </select>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 min-h-[42px] bg-stone-100 hover:bg-stone-200 rounded-xl font-extrabold text-stone-700 cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl font-extrabold disabled:opacity-50 cursor-pointer"
            >
              {saving ? (isMarathi ? 'प्रक्रिया सुरू...' : 'Renewing...') : (isMarathi ? 'नूतनीकरण पूर्ण करा' : 'Confirm Renewal')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Soft Deactivation Confirmation Modal (Preserves financial & attendance history)
 */
export const DeactivateCustomerModal = ({ customer, open, onClose, onConfirm, loading, isMarathi }) => {
  if (!open || !customer) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 border border-[#EAE3D2] shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="text-center space-y-1.5">
          <h4 className="font-extrabold text-[#123F30] text-base">
            {isMarathi ? 'ग्राहक निष्क्रिय करायचा आहे का?' : 'Deactivate Customer?'}
          </h4>
          <p className="text-xs text-stone-600 leading-relaxed">
            {isMarathi
              ? `${customer.name} (${customer.customerCode}) खाते निष्क्रिय केले जाईल. त्यांचे मागील सर्व पेमेंट, बिले व हजेरी इतिहास सुरक्षित राहील.`
              : `${customer.name} (${customer.customerCode}) will be deactivated cleanly while preserving all financial & attendance history.`}
          </p>
        </div>
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 min-h-[42px] bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-extrabold rounded-xl cursor-pointer"
          >
            {isMarathi ? 'रद्द करा' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="flex-1 py-2.5 min-h-[42px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold rounded-xl disabled:opacity-50 cursor-pointer"
          >
            {loading ? (isMarathi ? 'निष्क्रिय करत आहे...' : 'Deactivating...') : (isMarathi ? 'होय, निष्क्रिय करा' : 'Deactivate')}
          </button>
        </div>
      </div>
    </div>
  );
};
