import React, { useState, useEffect } from 'react';
import { CreditCard, Plus, CheckCircle2, Edit2, Trash2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

export const SubscriptionPlansPage = () => {
  const { isMarathi } = useLanguage();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    planType: 'MONTHLY',
    durationDays: 30,
    price: '',
    includedMeals: ['LUNCH', 'DINNER'],
    description: '',
  });

  const fetchPlans = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/subscriptions/plans');
      if (res?.data?.plans) {
        setPlans(res.data.plans);
      } else {
        setPlans([]);
      }
    } catch (err) {
      setError(err?.message || (isMarathi ? 'मेस योजना लोड करण्यात अडचण आली.' : 'Failed to load plans.'));
      toast.error(isMarathi ? 'मेस योजना लोड करण्यात अडचण आली' : 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormData({
      name: '',
      code: '',
      planType: 'MONTHLY',
      durationDays: 30,
      price: '',
      includedMeals: ['LUNCH', 'DINNER'],
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (p) => {
    setEditingPlan(p);
    setFormData({
      name: p.name,
      code: p.code,
      planType: p.planType,
      durationDays: p.durationDays,
      price: p.price,
      includedMeals: p.includedMeals,
      description: p.description || '',
    });
    setModalOpen(true);
  };

  const handleToggleMeal = (meal) => {
    setFormData((prev) => {
      const current = prev.includedMeals;
      if (current.includes(meal)) {
        if (current.length === 1) {
          toast.error(isMarathi ? 'किमान एक जेवण निवडणे अनिवार्य आहे' : 'At least one meal must be selected');
          return prev;
        }
        return { ...prev, includedMeals: current.filter((m) => m !== meal) };
      } else {
        return { ...prev, includedMeals: [...current, meal] };
      }
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.price || (!editingPlan && !formData.code)) {
      toast.error(isMarathi ? 'योजना नाव, कोड आणि दर आवश्यक आहेत' : 'Plan name, code, and price are required');
      return;
    }

    setSubmitting(true);
    try {
      if (editingPlan) {
        await api.put(`/subscriptions/plans/${editingPlan.id}`, formData);
        toast.success(isMarathi ? 'मेस योजना अद्यतनित केली!' : 'Subscription plan updated!');
      } else {
        await api.post('/subscriptions/plans', formData);
        toast.success(isMarathi ? 'नवीन मेस योजना तयार केली!' : 'Subscription plan created!');
      }
      setModalOpen(false);
      fetchPlans();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'कृती अयशस्वी झाली' : 'Action failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(isMarathi ? `"${name}" ही योजना हटवायची आहे का?` : `Delete plan "${name}"?`)) return;
    try {
      await api.delete(`/subscriptions/plans/${id}`);
      toast.success(isMarathi ? 'योजना यशस्वीरित्या हटवली' : 'Plan deleted successfully');
      fetchPlans();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'योजना हटवता आली नाही' : 'Failed to delete plan'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#24352D] tracking-tight flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-[#205D48]" />
            <span>{isMarathi ? 'मेस सबस्क्रिप्शन योजना (फक्त २ अधिकृत योजना)' : 'Mess Subscription Plans (2 Official Plans)'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'बारामती मेसवाला • १ वेळचे जेवण (₹1,800/महिना) आणि २ वेळचे जेवण (₹3,500/महिना)'
              : 'Baramati Messwala • 1 Time Meal (₹1,800/mo) and 2 Time Meal (₹3,500/mo)'}
          </p>
        </div>

        {plans.length < 2 && (
          <button
            onClick={openCreateModal}
            className="w-full sm:w-auto px-4 py-2.5 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isMarathi ? 'नवीन योजना तयार करा' : 'Create New Plan'}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-center py-20 text-xs text-slate-500 font-medium">
          {isMarathi ? 'योजना लोड होत आहेत...' : 'Loading plans...'}
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl p-8 border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-700">{error}</p>
          <button
            type="button"
            onClick={fetchPlans}
            className="px-4 py-2 bg-[#205D48] text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            {isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}
          </button>
        </div>
      ) : plans.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs font-semibold text-slate-500">
          {isMarathi ? 'सध्या कोणतीही सक्रिय सबस्क्रिप्शन योजना उपलब्ध नाही.' : 'No active subscription plans found.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {plans.slice(0, 2).map((p) => (
            <div
              key={p.id}
              className="bg-white rounded-3xl p-6 border border-slate-200 shadow-2xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold font-mono uppercase tracking-wider text-[#205D48] bg-[#FAF6ED] px-2.5 py-1 rounded-md border border-[#EAE3D2]">
                    {p.code} • {p.includedMeals?.length || 1} Meal/Day
                  </span>
                  <span className="text-xs font-bold text-slate-500 font-mono">
                    {p.durationDays} {isMarathi ? 'दिवस' : 'days'}
                  </span>
                </div>

                <h3 className="text-lg font-extrabold text-[#24352D] mt-2">{p.name}</h3>
                <p className="text-xs text-slate-500 mt-1 mb-4 leading-relaxed font-medium">{p.description}</p>

                <div className="flex items-baseline gap-1 mb-4 pb-4 border-b border-slate-100">
                  <span className="text-3xl font-black text-[#205D48]">₹{Number(p.price).toLocaleString('en-IN')}</span>
                  <span className="text-xs text-slate-500 font-semibold">
                    {isMarathi ? '/ महिना (30 दिवस)' : '/ month (30 days)'}
                  </span>
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                    {isMarathi
                      ? `समाविष्ट जेवणे (${p.includedMeals?.length || 1} वेळ / दिवस):`
                      : `Included Meals (${p.includedMeals?.length || 1} meal / day):`}
                  </span>
                  {p.includedMeals.map((meal) => (
                    <div key={meal} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        {meal === 'LUNCH'
                          ? (isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch')
                          : meal === 'DINNER'
                          ? (isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner')
                          : (isMarathi ? 'सकाळचा नाश्ता' : 'Breakfast')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => openEditModal(p)}
                  className="px-3 py-1.5 text-xs font-bold text-[#205D48] bg-[#FAF6ED] hover:bg-[#EAE3D2] rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  title={isMarathi ? 'योजना संपादित करा' : 'Edit Plan'}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>{isMarathi ? 'संपादित करा' : 'Edit'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Plan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingPlan
                  ? (isMarathi ? 'योजना संपादित करा' : 'Edit Plan')
                  : (isMarathi ? 'नवीन सबस्क्रिप्शन योजना' : 'New Subscription Plan')}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-600 hover:text-slate-900">✕</button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'योजनेचे नाव *' : 'Plan Name *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isMarathi ? 'उदा. मासिक संपूर्ण मेस (दुपार + रात्र)' : 'e.g. Monthly Full Meal'}
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'योजना कोड *' : 'Plan Code *'}
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingPlan)}
                    placeholder="M-BOTH"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 disabled:opacity-75 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'वैधता (दिवस)' : 'Duration (Days)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formData.durationDays}
                    onChange={(e) => setFormData({ ...formData, durationDays: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'शुल्क दर (₹) *' : 'Price (₹) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    placeholder="3000"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'प्रकार' : 'Type'}
                  </label>
                  <select
                    value={formData.planType}
                    onChange={(e) => setFormData({ ...formData, planType: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-semibold"
                  >
                    <option value="MONTHLY">{isMarathi ? 'मासिक (Monthly)' : 'Monthly'}</option>
                    <option value="WEEKLY">{isMarathi ? 'साप्ताहिक (Weekly)' : 'Weekly'}</option>
                    <option value="CUSTOM">{isMarathi ? 'कस्टम (Custom)' : 'Custom'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'समाविष्ट जेवणे *' : 'Included Meals *'}
                </label>
                <div className="flex items-center gap-4 pt-1">
                  {[
                    { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast' },
                    { id: 'LUNCH', label: isMarathi ? 'दुपार' : 'Lunch' },
                    { id: 'DINNER', label: isMarathi ? 'रात्र' : 'Dinner' },
                  ].map((m) => (
                    <label key={m.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.includedMeals.includes(m.id)}
                        onChange={() => handleToggleMeal(m.id)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-semibold text-slate-700">{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'वर्णन (Description)' : 'Description'}
                </label>
                <textarea
                  rows={2}
                  placeholder={isMarathi ? 'उदा. अमर्यादित दुपार व रात्रीचे जेवण' : 'e.g. Daily lunch and dinner'}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-medium"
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
                  disabled={submitting}
                  className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl font-bold shadow-xs disabled:opacity-75"
                >
                  {submitting
                    ? (isMarathi ? 'जतन होत आहे...' : 'Saving...')
                    : (isMarathi ? 'योजना जतन करा' : 'Save Plan')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
