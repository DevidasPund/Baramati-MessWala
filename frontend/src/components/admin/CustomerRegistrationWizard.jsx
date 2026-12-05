import React, { useState, useMemo, useRef } from 'react';
import {
  User,
  CalendarClock,
  IndianRupee,
  CheckCircle2,
  X,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';

const INITIAL_FORM = {
  name: '',
  phone: '',
  email: '',
  address: '',
  emergencyContact: '',
  deliveryRoute: '',
  initialPin: '',
  planId: '',
  subscriptionStartDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  initialPaymentMethod: 'UPI',
  initialPaymentAmount: '',
  advanceDeposit: '0',
  status: 'ACTIVE',
};

export const CustomerRegistrationWizard = ({ open, onClose, plans, onCreated, isMarathi }) => {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    planId: plans?.[0]?.id || '',
  }));
  const idempotencyRef = useRef(`cust-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === form.planId) || null,
    [plans, form.planId]
  );

  if (!open) return null;

  const cleanDigits = form.phone.replace(/\D/g, '').slice(-10);
  const planPrice = selectedPlan ? Number(selectedPlan.price || 0) : 0;
  const isPaidMethod = Boolean(form.initialPaymentMethod && ['UPI', 'CASH'].includes(form.initialPaymentMethod));
  const collectedAmount = isPaidMethod
    ? form.initialPaymentAmount !== ''
      ? Math.max(0, Number(form.initialPaymentAmount) || 0)
      : planPrice
    : 0;
  const depositAmount = Math.max(0, Number(form.advanceDeposit || 0) || 0);
  const initialDue = Math.max(0, planPrice - Math.min(collectedAmount, planPrice));

  const validateStep1 = () => {
    if (!form.name.trim() || form.name.trim().length < 2) {
      toast.error(isMarathi ? 'कृपया ग्राहकाचे पूर्ण नाव भरा.' : 'Please enter customer full name.');
      return false;
    }
    if (cleanDigits.length !== 10 || !/^[6-9]\d{9}$/.test(cleanDigits)) {
      toast.error(
        isMarathi
          ? 'कृपया वैध १०-अंकी भारतीय मोबाईल क्रमांक भरा.'
          : 'Please enter a valid 10-digit Indian mobile number.'
      );
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && !validateStep1()) return;
    setStep((s) => Math.min(4, s + 1));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!validateStep1()) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        phone: cleanDigits,
        initialPaymentAmount: isPaidMethod ? collectedAmount : 0,
        advanceDeposit: depositAmount,
        idempotencyKey: idempotencyRef.current,
      };
      const res = await api.post('/customers', payload);
      toast.success(
        isMarathi
          ? `${form.name} (${res?.data?.customerCode || ''}) यशस्वीरीत्या नोंदवले गेले!`
          : `Customer ${form.name} created successfully!`
      );
      idempotencyRef.current = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setForm({ ...INITIAL_FORM, planId: plans?.[0]?.id || '' });
      setStep(1);
      onCreated?.(res?.data);
      onClose();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'नोंदणी अयशस्वी झाली.' : 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta = [
    { id: 1, label: isMarathi ? 'वैयक्तिक' : 'Personal', icon: User },
    { id: 2, label: isMarathi ? 'सबस्क्रिप्शन' : 'Plan', icon: CalendarClock },
    { id: 3, label: isMarathi ? 'बिल व जमा' : 'Billing', icon: IndianRupee },
    { id: 4, label: isMarathi ? 'खात्री करा' : 'Confirm', icon: ShieldCheck },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-xl w-full border border-[#EAE3D2] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#123F30] text-white flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold">
              {isMarathi ? 'नवीन मेस ग्राहक नोंदणी' : 'New Customer Registration'}
            </h3>
            <p className="text-[11px] text-emerald-200 font-medium">
              {isMarathi ? `पायरी ${step} / ४` : `Step ${step} of 4`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-4 py-3 bg-[#FAF6ED] border-b border-[#EAE3D2] grid grid-cols-4 gap-1.5">
          {stepsMeta.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (s.id < step || validateStep1()) setStep(s.id);
                }}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] sm:text-xs font-extrabold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#205D48] text-white shadow-2xs'
                    : done
                    ? 'bg-[#F0F6F2] text-[#205D48] border border-[#CCE6D8]'
                    : 'text-stone-500'
                }`}
              >
                <Icon className="w-3.5 h-3.5 mb-0.5" />
                <span className="truncate max-w-full">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {step === 1 && (
            <div className="space-y-3.5">
              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'पूर्ण नाव *' : 'Full Name *'}
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={isMarathi ? 'उदा. स्वप्नील पाटील' : 'e.g. Swapnil Patil'}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-semibold focus:border-[#205D48] outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-extrabold text-[#123F30] mb-1">
                    {isMarathi ? 'मोबाईल क्रमांक (१० अंकी) *' : 'Mobile Number *'}
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="9822334455"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-mono font-bold focus:border-[#205D48] outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-[#123F30] mb-1">
                    {isMarathi ? 'ईमेल (ऐच्छिक)' : 'Email (Optional)'}
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="customer@example.com"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-mono focus:border-[#205D48] outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'पत्ता / वसतिगृह / रूम' : 'Address / Hostel'}
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder={isMarathi ? 'उदा. विद्या प्रतिष्ठान हॉस्टेल, रूम १०२' : 'Hostel / Local Address'}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl focus:border-[#205D48] outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-extrabold text-[#123F30] mb-1">
                    {isMarathi ? 'डबा रूट / विभाग' : 'Delivery Route'}
                  </label>
                  <input
                    type="text"
                    value={form.deliveryRoute}
                    onChange={(e) => setForm({ ...form, deliveryRoute: e.target.value })}
                    placeholder={isMarathi ? 'उदा. विद्यानगरी / MIDC' : 'Area / Route'}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl focus:border-[#205D48] outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-[#123F30] mb-1">
                    {isMarathi ? '४-अंकी लॉगिन पिन (ऐच्छिक)' : '4-digit Login PIN (Optional)'}
                  </label>
                  <input
                    type="password"
                    maxLength={4}
                    value={form.initialPin}
                    onChange={(e) => setForm({ ...form, initialPin: e.target.value.replace(/\D/g, '') })}
                    placeholder={isMarathi ? 'रिकामे = शेवटचे ४ अंक' : 'Blank = last 4 phone digits'}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-mono focus:border-[#205D48] outline-hidden"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'मेस सबस्क्रिप्शन प्लॅन निवडा' : 'Select Mess Plan'}
                </label>
                <select
                  value={form.planId}
                  onChange={(e) => {
                    const p = plans.find((x) => x.id === e.target.value);
                    setForm({
                      ...form,
                      planId: e.target.value,
                      initialPaymentAmount: p ? String(Number(p.price)) : '',
                    });
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-bold text-[#123F30] focus:border-[#205D48] outline-hidden"
                >
                  <option value="">{isMarathi ? 'प्लॅनशिवाय केवळ नोंदणी' : 'Register without plan'}</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{Number(p.price).toLocaleString('en-IN')} ({p.durationDays} {isMarathi ? 'दिवस' : 'days'})
                    </option>
                  ))}
                </select>
              </div>

              {selectedPlan && (
                <div className="p-4 rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-sm text-[#123F30]">{selectedPlan.name}</span>
                    <span className="font-black text-base text-[#205D48]">
                      ₹{Number(selectedPlan.price).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] font-bold text-[#205D48]">
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-[#DDF1E7]">
                      {isMarathi ? 'कालावधी:' : 'Duration:'} {selectedPlan.durationDays} {isMarathi ? 'दिवस' : 'days'}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-[#DDF1E7]">
                      {isMarathi ? 'जेवण:' : 'Meals:'} {(selectedPlan.includedMeals || []).join(' + ') || 'LUNCH + DINNER'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'सबस्क्रिप्शन सुरुवात तारीख' : 'Subscription Start Date'}
                </label>
                <input
                  type="date"
                  value={form.subscriptionStartDate}
                  onChange={(e) => setForm({ ...form, subscriptionStartDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-bold text-[#123F30]"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] flex items-center justify-between">
                <span className="font-bold text-stone-600">{isMarathi ? 'सुरुवातीचे बिल रक्कम:' : 'Initial Bill Amount:'}</span>
                <span className="text-lg font-black text-[#123F30]">₹{planPrice.toLocaleString('en-IN')}</span>
              </div>

              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'प्रारंभिक पेमेंट स्थिती व पद्धत' : 'Initial Payment Collection'}
                </label>
                <select
                  value={form.initialPaymentMethod}
                  onChange={(e) => setForm({ ...form, initialPaymentMethod: e.target.value })}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-bold text-[#123F30]"
                >
                  <option value="UPI">{isMarathi ? 'UPI द्वारे प्राप्त' : 'Collected via UPI'}</option>
                  <option value="CASH">{isMarathi ? 'रोख रक्कम प्राप्त (Cash)' : 'Collected via Cash'}</option>
                  <option value="">{isMarathi ? 'बाकी / नंतर भरणार (Unpaid)' : 'Unpaid / Bill Pending'}</option>
                </select>
              </div>

              {isPaidMethod && planPrice > 0 && (
                <div>
                  <label className="block font-extrabold text-[#123F30] mb-1">
                    {isMarathi ? 'जमा केलेली रक्कम (₹)' : 'Collected Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.initialPaymentAmount === '' ? planPrice : form.initialPaymentAmount}
                    onChange={(e) => setForm({ ...form, initialPaymentAmount: e.target.value })}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-bold text-[#123F30]"
                  />
                </div>
              )}

              <div>
                <label className="block font-extrabold text-[#123F30] mb-1">
                  {isMarathi ? 'अतिरिक्त अगाऊ ठेव / डिपॉझिट (₹)' : 'Advance Deposit (₹)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.advanceDeposit}
                  onChange={(e) => setForm({ ...form, advanceDeposit: e.target.value })}
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FAF6ED]/60 border border-[#EAE3D2] rounded-xl font-bold text-[#123F30]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#F0F6F2] border border-[#CCE6D8] flex items-center justify-between text-xs font-bold">
                <span className="text-[#205D48]">{isMarathi ? 'नोंदणीनंतर बाकी रक्कम:' : 'Remaining Balance Due:'}</span>
                <span className="text-base font-black text-[#123F30]">₹{initialDue.toLocaleString('en-IN')}</span>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] space-y-2">
                <div className="text-xs font-black text-[#205D48] uppercase tracking-wider">
                  {isMarathi ? 'नोंदणी सारांश' : 'Registration Review'}
                </div>
                <div className="grid grid-cols-2 gap-y-2 text-xs">
                  <span className="text-stone-500">{isMarathi ? 'नाव:' : 'Name:'}</span>
                  <span className="font-extrabold text-[#123F30] text-right">{form.name}</span>

                  <span className="text-stone-500">{isMarathi ? 'मोबाईल:' : 'Phone:'}</span>
                  <span className="font-mono font-bold text-[#123F30] text-right">{cleanDigits}</span>

                  <span className="text-stone-500">{isMarathi ? 'प्लॅन:' : 'Plan:'}</span>
                  <span className="font-bold text-[#123F30] text-right">{selectedPlan?.name || (isMarathi ? 'कोणताही नाही' : 'None')}</span>

                  <span className="text-stone-500">{isMarathi ? 'जमा रक्कम:' : 'Collected Now:'}</span>
                  <span className="font-extrabold text-[#205D48] text-right">₹{collectedAmount.toLocaleString('en-IN')}</span>

                  <span className="text-stone-500">{isMarathi ? 'डिपॉझिट:' : 'Deposit:'}</span>
                  <span className="font-bold text-[#123F30] text-right">₹{depositAmount.toLocaleString('en-IN')}</span>

                  <span className="text-stone-500">{isMarathi ? 'बाकी बिल:' : 'Balance Due:'}</span>
                  <span className="font-black text-[#9A3412] text-right">₹{initialDue.toLocaleString('en-IN')}</span>
                </div>
              </div>
              <p className="text-[11px] text-stone-500 font-medium text-center">
                {isMarathi
                  ? 'नोंदणीनंतर ग्राहक कोड व QR पास आपोआप तयार होईल.'
                  : 'Customer code, QR token & ledger entry will be generated automatically.'}
              </p>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="px-5 py-3.5 bg-[#FAF6ED] border-t border-[#EAE3D2] flex items-center justify-between gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] bg-white border border-[#EAE3D2] rounded-xl text-xs font-extrabold text-[#123F30] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'मागे' : 'Back'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[42px] bg-white border border-[#EAE3D2] rounded-xl text-xs font-extrabold text-stone-600 cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[42px] bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl text-xs font-extrabold shadow-xs cursor-pointer"
            >
              <span>{isMarathi ? 'पुढे जा' : 'Continue'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[42px] bg-[#FFC94A] hover:bg-[#f6be39] text-[#123F30] rounded-xl text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? (isMarathi ? 'नोंद होत आहे...' : 'Saving...') : isMarathi ? 'नोंदणी पूर्ण करा' : 'Confirm Registration'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
