import React, { useState, useEffect } from 'react';
import {
  UtensilsCrossed,
  Plus,
  Calendar,
  Star,
  CheckCircle2,
  Trash2,
  Share2,
  Clock,
  Send,
  Coffee,
  Utensils,
  Moon,
  ChefHat,
  ShoppingBag,
  Users,
  Flame,
  Copy,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { MenuSkeleton } from '../../components/common/StatePrimitives';
import { ConfirmDialog } from '../../components/admin/AdminUiPrimitives';
import { getTodayISTInputValue } from '../../utils/date';
import { useLanguage } from '../../context/LanguageContext';

const addDaysIST = (dateStr, deltaDays) => {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

export const FoodMenuPage = () => {
  const { isMarathi } = useLanguage();
  const [selectedDate, setSelectedDate] = useState(() => getTodayISTInputValue());
  const [menus, setMenus] = useState([]);
  const [rationData, setRationData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [copyConfirmOpen, setCopyConfirmOpen] = useState(false);
  const [copyingYesterday, setCopyingYesterday] = useState(false);
  const [publishingAll, setPublishingAll] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [menuForm, setMenuForm] = useState({
    date: getTodayISTInputValue(),
    mealType: 'LUNCH',
    title: '',
    items: '',
    description: '',
    isSpecial: false,
    specialNote: '',
    isPublished: true,
  });

  const fetchMenus = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const reqCfg = forceRefresh ? { forceRefresh: true } : {};
      const [res, rationRes] = await Promise.all([
        api.get('/menu', { params: { date: selectedDate }, ...reqCfg }),
        api.get('/admin/ration-planner', { params: { date: selectedDate }, ...reqCfg }).catch(() => null),
      ]);
      if (res?.data?.menus) {
        setMenus(res.data.menus);
      }
      setRationData(rationRes?.data?.lunch ? rationRes.data : null);
    } catch (err) {
      toast.error(isMarathi ? 'मेनू माहिती लोड करण्यात अडचण आली' : 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMenus();
  }, [selectedDate]);

  const handleSaveMenu = async (e) => {
    e.preventDefault();
    if (!menuForm.title || !menuForm.items) {
      toast.error(isMarathi ? 'कृपया मेनूचे शीर्षक आणि पदार्थांची नावे भरा' : 'Please enter menu title and items');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/menu', menuForm);
      toast.success(res.message || (isMarathi ? 'मेनू यशस्वीरित्या जतन केला!' : 'Menu saved successfully!'));
      setModalOpen(false);
      setMenuForm({
        date: selectedDate,
        mealType: 'LUNCH',
        title: '',
        items: '',
        description: '',
        isSpecial: false,
        specialNote: '',
        isPublished: true,
      });
      fetchMenus(true);
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'मेनू सेव्ह करता आला नाही' : 'Failed to save menu'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMenu = async () => {
    if (!deleteTargetId) return;
    const targetId = deleteTargetId;
    const previousMenus = menus;
    setMenus((prev) => prev.filter((m) => m.id !== targetId));
    setDeleteTargetId(null);
    try {
      await api.delete(`/menu/${targetId}`);
      toast.success(isMarathi ? 'मेनू यशस्वीरित्या हटवण्यात आला' : 'Menu deleted successfully');
      fetchMenus(true);
    } catch (err) {
      setMenus(previousMenus);
      toast.error(err?.message || (isMarathi ? 'मेनू हटवता आला नाही' : 'Failed to delete menu'));
    }
  };

  const executeCopyYesterday = async (targetMealType = null) => {
    setCopyingYesterday(true);
    try {
      const yesterdayStr = addDaysIST(selectedDate, -1);
      const res = await api.get('/menu', { params: { date: yesterdayStr }, forceRefresh: true });
      const prevMenus = (res?.data?.menus || []).filter(
        (m) => !targetMealType || m.mealType === targetMealType
      );
      if (prevMenus.length === 0) {
        toast.error(isMarathi ? 'कालचा कोणताही मेनू सापडला नाही' : 'No menu found for yesterday');
        setCopyConfirmOpen(false);
        return;
      }
      await Promise.all(
        prevMenus.map((m) =>
          api.post('/menu', {
            date: selectedDate,
            mealType: m.mealType,
            title: m.title,
            items: Array.isArray(m.items) ? m.items.join(', ') : m.items || '',
            description: m.description || '',
            isSpecial: Boolean(m.isSpecial),
            specialNote: m.specialNote || '',
            isPublished: true,
          })
        )
      );
      toast.success(isMarathi ? 'कालचा मेनू यशस्वीरित्या कॉपी केला!' : "Yesterday's menu copied successfully!");
      setCopyConfirmOpen(false);
      fetchMenus(true);
    } catch (err) {
      toast.error(err?.message || (isMarathi ? 'कालचा मेनू कॉपी करता आला नाही' : "Failed to copy yesterday's menu"));
    } finally {
      setCopyingYesterday(false);
    }
  };

  const handleCopyYesterdayClick = (targetMealType = null) => {
    if (targetMealType) {
      const existingMeal = menus.find((m) => m.mealType === targetMealType);
      if (!existingMeal) {
        executeCopyYesterday(targetMealType);
        return;
      }
    }
    if (menus.length > 0) {
      setCopyConfirmOpen(true);
    } else {
      executeCopyYesterday(targetMealType);
    }
  };

  const handlePublishAllMenus = async () => {
    if (menus.length === 0) {
      toast.error(
        isMarathi
          ? 'प्रकाशित करण्यापूर्वी कृपया किमान एका जेवणाचे पदार्थ जोडा.'
          : 'Please add items for at least one meal before publishing.'
      );
      return;
    }
    const drafts = menus.filter((m) => !m.isPublished);
    if (drafts.length === 0) {
      toast.success(
        isMarathi
          ? 'आजचा सर्व मेनू ग्राहकांसाठी आधीच प्रकाशित (Live) आहे!'
          : 'All menus for this date are already published to customers!'
      );
      return;
    }
    const previousMenus = menus;
    setMenus((prev) => prev.map((m) => ({ ...m, isPublished: true })));
    setPublishingAll(true);
    try {
      await Promise.all(
        drafts.map((m) =>
          api.post('/menu', {
            date: selectedDate,
            mealType: m.mealType,
            title: m.title,
            items: Array.isArray(m.items) ? m.items.join(', ') : m.items || '',
            description: m.description || '',
            isSpecial: Boolean(m.isSpecial),
            specialNote: m.specialNote || '',
            isPublished: true,
          })
        )
      );
      toast.success(
        isMarathi
          ? 'मेनू ग्राहकांसाठी यशस्वीरित्या प्रकाशित केला!'
          : 'Menu published to customers!'
      );
      fetchMenus(true);
    } catch (err) {
      setMenus(previousMenus);
      toast.error(err?.message || (isMarathi ? 'मेनू प्रकाशित करता आला नाही' : 'Failed to publish menu'));
    } finally {
      setPublishingAll(false);
    }
  };

  const todayDateStr = getTodayISTInputValue();
  const tomorrowDateStr = addDaysIST(todayDateStr, 1);
  const formattedShortDate = new Date(`${selectedDate}T12:00:00+05:30`).toLocaleDateString(
    isMarathi ? 'mr-IN' : 'en-IN',
    { day: 'numeric', month: 'short' }
  );
  const dateBadgeLabel =
    selectedDate === todayDateStr
      ? `${isMarathi ? 'आज' : 'Today'} · ${formattedShortDate}`
      : selectedDate === tomorrowDateStr
      ? `${isMarathi ? 'उद्या' : 'Tomorrow'} · ${formattedShortDate}`
      : formattedShortDate;

  const handleBroadcast = async (id) => {
    try {
      const res = await api.post(`/menu/${id}/broadcast`);
      toast.success(res.message || (isMarathi ? 'सर्व सक्रिय ग्राहकांना WhatsApp ब्रॉडकास्ट पाठवला!' : 'WhatsApp broadcast prepared for active customers!'));
    } catch (err) {
      toast.error(isMarathi ? 'ब्रॉडकास्ट पाठवता आला नाही' : 'Failed to send broadcast');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-[#1F5C3D]" />
            <span>{isMarathi ? 'दैनिक मेनू व्यवस्थापन' : 'Daily Food Menu Management'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'बारामती मेसवाला • सकाळचा नाश्ता, दुपारचे व रात्रीचे जेवण नियोजन आणि WhatsApp ब्रॉडकास्ट'
              : 'Baramati Messwala • Breakfast, lunch & dinner planning and WhatsApp broadcast'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleCopyYesterdayClick}
            disabled={copyingYesterday}
            className="min-h-[44px] px-3.5 py-2 bg-[#FAF6ED] hover:bg-[#F4F6F1] text-[#205D48] border border-[#EAE3D2] text-xs font-extrabold rounded-xl transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>{isMarathi ? 'कालचा मेनू कॉपी करा' : 'Copy Yesterday'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuForm((prev) => ({ ...prev, date: selectedDate }));
              setModalOpen(true);
            }}
            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isMarathi ? 'नवीन मेनू जोडा' : 'Add New Menu'}</span>
          </button>
        </div>
      </div>

      {/* Date Selector Pills (Today | Tomorrow | Pick date) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayDateStr);
              setShowDatePicker(false);
            }}
            className={`min-h-[40px] px-4 py-1.5 text-xs font-extrabold rounded-full transition-colors cursor-pointer ${
              selectedDate === todayDateStr && !showDatePicker
                ? 'bg-[#1F5C3D] text-white shadow-xs'
                : 'bg-white text-[#25352D] border border-[#EAE3D2] hover:bg-[#FAF6ED]'
            }`}
          >
            {isMarathi ? 'आज' : 'Today'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(tomorrowDateStr);
              setShowDatePicker(false);
            }}
            className={`min-h-[40px] px-4 py-1.5 text-xs font-extrabold rounded-full transition-colors cursor-pointer ${
              selectedDate === tomorrowDateStr && !showDatePicker
                ? 'bg-[#1F5C3D] text-white shadow-xs'
                : 'bg-white text-[#25352D] border border-[#EAE3D2] hover:bg-[#FAF6ED]'
            }`}
          >
            {isMarathi ? 'उद्या' : 'Tomorrow'}
          </button>
          <button
            type="button"
            onClick={() => setShowDatePicker((prev) => !prev)}
            className={`min-h-[40px] px-4 py-1.5 text-xs font-extrabold rounded-full transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              showDatePicker || (selectedDate !== todayDateStr && selectedDate !== tomorrowDateStr)
                ? 'bg-[#1F5C3D] text-white shadow-xs'
                : 'bg-white text-[#25352D] border border-[#EAE3D2] hover:bg-[#FAF6ED]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'तारीख निवडा' : 'Pick date'}</span>
          </button>
          {(showDatePicker || (selectedDate !== todayDateStr && selectedDate !== tomorrowDateStr)) && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 bg-white border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#25352D] focus:outline-none focus:border-[#1F5C3D] font-mono"
            />
          )}
        </div>

        <span className="px-3 py-1.5 rounded-full bg-white border border-[#EAE3D2] text-xs font-bold text-[#25352D]">
          {dateBadgeLabel}
        </span>
      </div>

      {/* Daily Ration & Grocery Planner Card (Task 5) */}
      {rationData && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-emerald-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base sm:text-lg font-black text-slate-900">
                  {isMarathi ? 'दैनिक रेशन व स्वयंपाक नियोजन' : 'Daily Ration & Kitchen Planner'}
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isMarathi
                  ? 'सक्रिय सबस्क्रिप्शन वजा मंजूर सुट्ट्या आणि अतिरिक्त डबे यावर आधारित अंदाजित स्वयंपाक व कच्चा माल.'
                  : 'Estimated cooking quantities based on active subscriptions minus approved skips plus extra meals.'}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-xl border border-emerald-200">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>
                {isMarathi
                  ? `आजचे एकूण अंदाजित जेवण: ${rationData.totalDay?.totalMeals || 0} थाळ्या`
                  : `Total Estimated Meals: ${rationData.totalDay?.totalMeals || 0} plates`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Lunch Planner */}
            <div className="bg-amber-50/60 rounded-2xl p-4 border border-amber-200/70 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-amber-900 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-600" />
                  <span>{isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch'}</span>
                </div>
                <span className="text-sm font-black text-amber-950 bg-amber-100/80 px-2.5 py-0.5 rounded-lg">
                  {rationData.lunch?.expectedDiners || 0} {isMarathi ? 'जण' : 'diners'}
                </span>
              </div>
              <div className="text-[11px] text-amber-800 flex items-center justify-between border-b border-amber-200/40 pb-2">
                <span>{isMarathi ? 'सक्रिय' : 'Active'}: {rationData.lunch?.activeSubscribers || 0}</span>
                <span>{isMarathi ? 'सुट्टी' : 'Skip'}: -{rationData.lunch?.approvedSkips || 0}</span>
                <span>{isMarathi ? 'अतिरिक्त' : 'Extra'}: +{rationData.lunch?.extraMeals || 0}</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center text-xs">
                <div className="bg-white/80 p-2 rounded-xl border border-amber-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'गहू पीठ' : 'Wheat Flour'}</div>
                  <div className="font-black text-slate-900">{rationData.lunch?.ingredients?.attaKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-amber-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'तांदूळ' : 'Rice'}</div>
                  <div className="font-black text-slate-900">{rationData.lunch?.ingredients?.riceKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-amber-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'डाळ' : 'Dal'}</div>
                  <div className="font-black text-slate-900">{rationData.lunch?.ingredients?.dalKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-amber-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'भाजी' : 'Veggies'}</div>
                  <div className="font-black text-slate-900">{rationData.lunch?.ingredients?.veggiesKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-amber-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'गोड तेल' : 'Oil'}</div>
                  <div className="font-black text-slate-900">{rationData.lunch?.ingredients?.oilLiters || 0} L</div>
                </div>
              </div>
            </div>

            {/* Dinner Planner */}
            <div className="bg-indigo-50/60 rounded-2xl p-4 border border-indigo-200/70 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-indigo-900 flex items-center gap-1.5">
                  <Moon className="w-4 h-4 text-indigo-600" />
                  <span>{isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner'}</span>
                </div>
                <span className="text-sm font-black text-indigo-950 bg-indigo-100/80 px-2.5 py-0.5 rounded-lg">
                  {rationData.dinner?.expectedDiners || 0} {isMarathi ? 'जण' : 'diners'}
                </span>
              </div>
              <div className="text-[11px] text-indigo-800 flex items-center justify-between border-b border-indigo-200/40 pb-2">
                <span>{isMarathi ? 'सक्रिय' : 'Active'}: {rationData.dinner?.activeSubscribers || 0}</span>
                <span>{isMarathi ? 'सुट्टी' : 'Skip'}: -{rationData.dinner?.approvedSkips || 0}</span>
                <span>{isMarathi ? 'अतिरिक्त' : 'Extra'}: +{rationData.dinner?.extraMeals || 0}</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center text-xs">
                <div className="bg-white/80 p-2 rounded-xl border border-indigo-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'गहू पीठ' : 'Wheat Flour'}</div>
                  <div className="font-black text-slate-900">{rationData.dinner?.ingredients?.attaKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-indigo-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'तांदूळ' : 'Rice'}</div>
                  <div className="font-black text-slate-900">{rationData.dinner?.ingredients?.riceKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-indigo-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'डाळ' : 'Dal'}</div>
                  <div className="font-black text-slate-900">{rationData.dinner?.ingredients?.dalKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-indigo-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'भाजी' : 'Veggies'}</div>
                  <div className="font-black text-slate-900">{rationData.dinner?.ingredients?.veggiesKg || 0} kg</div>
                </div>
                <div className="bg-white/80 p-2 rounded-xl border border-indigo-100">
                  <div className="text-[10px] text-slate-500">{isMarathi ? 'गोड तेल' : 'Oil'}</div>
                  <div className="font-black text-slate-900">{rationData.dinner?.ingredients?.oilLiters || 0} L</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Menus Grid */}
      {loading ? (
        <MenuSkeleton />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast', timing: isMarathi ? 'सकाळी ८:०० ते १०:००' : '8:00 AM – 10:00 AM', icon: Coffee },
            { id: 'LUNCH', label: isMarathi ? 'दुपारचे जेवण' : 'Lunch', timing: isMarathi ? 'दुपारी १२:०० ते ३:००' : '12:00 PM – 3:00 PM', icon: Utensils },
            { id: 'DINNER', label: isMarathi ? 'रात्रीचे जेवण' : 'Dinner', timing: isMarathi ? 'संध्याकाळी ७:३० ते १०:३०' : '7:30 PM – 10:30 PM', icon: Moon },
          ].map((meal) => {
            const menu = menus.find((m) => m.mealType === meal.id);
            const Icon = meal.icon;
            return (
              <div
                key={meal.id}
                className="bg-white rounded-3xl p-6 border border-slate-200 shadow-2xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                        meal.id === 'BREAKFAST'
                          ? 'bg-orange-50 text-orange-700'
                          : meal.id === 'LUNCH'
                          ? 'bg-emerald-50 text-[#1F5C3D]'
                          : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {meal.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {menu?.isSpecial && (
                        <span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-bold rounded-md flex items-center gap-1 border border-amber-200">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {isMarathi ? 'विशेष' : 'Special'}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          !menu
                            ? 'bg-stone-100 text-stone-600'
                            : menu.isPublished
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {!menu
                          ? isMarathi
                            ? 'सेट नाही'
                            : 'Not set'
                          : menu.isPublished
                          ? isMarathi
                            ? 'प्रकाशित'
                            : 'Published'
                          : isMarathi
                          ? 'मसुदा'
                          : 'Draft'}
                      </span>
                    </div>
                  </div>

                  {menu ? (
                    <div className="space-y-3">
                      <h3 className="text-base font-bold text-slate-900">{menu.title}</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {menu.description || (isMarathi ? 'घरगुती सात्त्विक अन्न' : 'Homestyle wholesome food')}
                      </p>

                      <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block mb-1">
                          {isMarathi ? 'समाविष्ट पदार्थ:' : 'Included Items:'}
                        </span>
                        {Array.isArray(menu.items) ? (
                          menu.items.map((item, idx) => (
                            <div key={idx} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>{item}</span>
                            </div>
                          ))
                        ) : (
                          <div className="text-xs text-slate-700 font-semibold">{menu.items}</div>
                        )}
                      </div>

                      {menu.specialNote && (
                        <div className="text-[11px] font-bold text-amber-800 bg-amber-50 p-2 rounded-xl">
                          ★ {menu.specialNote}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-6 space-y-3">
                      <p className="text-xs font-medium text-[#556159]">
                        {isMarathi ? 'अद्याप कोणतेही पदार्थ जोडलेले नाहीत' : 'No items added yet'}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuForm({
                              date: selectedDate,
                              mealType: meal.id,
                              title: '',
                              items: '',
                              description: '',
                              isSpecial: false,
                              specialNote: '',
                              isPublished: true,
                            });
                            setModalOpen(true);
                          }}
                          className="min-h-[42px] px-3 py-2 bg-[#1F5C3D] hover:bg-[#17482f] text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isMarathi ? 'पदार्थ जोडा' : 'Add items'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyYesterdayClick(meal.id)}
                          disabled={copyingYesterday}
                          className="min-h-[42px] px-3 py-2 bg-[#F6F4EE] hover:bg-[#EAE3D2]/60 text-[#25352D] border border-[#EAE3D2] text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <span>{isMarathi ? 'कालचा कॉपी करा' : 'Copy yesterday'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {menu && (
                  <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuForm({
                            date: selectedDate,
                            mealType: meal.id,
                            title: menu.title || '',
                            items: Array.isArray(menu.items) ? menu.items.join(', ') : menu.items || '',
                            description: menu.description || '',
                            isSpecial: Boolean(menu.isSpecial),
                            specialNote: menu.specialNote || '',
                            isPublished: menu.isPublished !== false,
                          });
                          setModalOpen(true);
                        }}
                        className="min-h-[40px] px-3 py-1.5 bg-[#1F5C3D] hover:bg-[#17482f] text-white font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isMarathi ? 'सुधारा / जोडा' : 'Edit items'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyYesterdayClick(meal.id)}
                        disabled={copyingYesterday}
                        className="min-h-[40px] px-3 py-1.5 bg-[#F6F4EE] hover:bg-[#EAE3D2]/60 text-[#25352D] border border-[#EAE3D2] font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{isMarathi ? 'कालचा कॉपी करा' : 'Copy yesterday'}</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => handleBroadcast(menu.id)}
                        className="min-h-[38px] px-3 py-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                        title={isMarathi ? 'सर्व सक्रिय सदस्यांना WhatsApp वर पाठवा' : 'Broadcast to active members on WhatsApp'}
                      >
                        <Send className="w-3 h-3" />
                        <span>{isMarathi ? 'WhatsApp ब्रॉडकास्ट' : 'WhatsApp Broadcast'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(menu.id)}
                        aria-label={isMarathi ? 'मेनू हटवा' : 'Delete menu'}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Publish Menu to Customers CTA (Screen 5 Reference) */}
      <button
        type="button"
        onClick={handlePublishAllMenus}
        disabled={publishingAll}
        className="w-full min-h-[48px] px-5 py-3 bg-[#F2B632] hover:bg-[#e5a825] text-[#123F30] text-sm font-black rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
      >
        <CheckCircle2 className="w-4 h-4" />
        <span>
          {publishingAll
            ? isMarathi
              ? 'प्रकाशित करत आहे...'
              : 'Publishing...'
            : isMarathi
            ? 'ग्राहकांसाठी मेनू प्रकाशित करा'
            : 'Publish menu to customers'}
        </span>
      </button>

      {/* Add / Edit Menu Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 border border-slate-200 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isMarathi ? 'मेनू तयार करा / शेड्यूल करा' : 'Create / Schedule Menu'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-600 hover:text-slate-900">✕</button>
            </div>

            <form onSubmit={handleSaveMenu} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'तारीख' : 'Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={menuForm.date}
                    onChange={(e) => setMenuForm({ ...menuForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'जेवणाची वेळ' : 'Meal Type'}
                  </label>
                  <select
                    value={menuForm.mealType}
                    onChange={(e) => setMenuForm({ ...menuForm, mealType: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-semibold"
                  >
                    <option value="BREAKFAST">{isMarathi ? 'सकाळचा नाश्ता' : 'Breakfast'}</option>
                    <option value="LUNCH">{isMarathi ? 'दुपारचे जेवण' : 'Lunch'}</option>
                    <option value="DINNER">{isMarathi ? 'रात्रीचे जेवण' : 'Dinner'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'मेनू नाव / शीर्षक *' : 'Menu Title *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isMarathi ? 'उदा. खान्देशी शेवभाजी व बासमती भात किंवा रविवार स्पेशल' : 'e.g. Sunday Special Thali'}
                  value={menuForm.title}
                  onChange={(e) => setMenuForm({ ...menuForm, title: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'समाविष्ट पदार्थ (स्वल्पविराम देऊन लिहा) *' : 'Items (comma separated) *'}
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder={isMarathi ? 'उदा. चपाती (४ नग), शेवभाजी, मुगाची डाळ, जिरा राईस, कोशिंबीर, पापड' : 'e.g. Chapati, Bhaji, Dal, Jeera Rice, Salad'}
                  value={menuForm.items}
                  onChange={(e) => setMenuForm({ ...menuForm, items: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'वर्णन (ऐच्छिक)' : 'Description (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder={isMarathi ? 'उदा. अस्सल घरगुती मसाल्यात बनवलेले रुचकर जेवण' : 'e.g. Freshly prepared homestyle meal'}
                  value={menuForm.description}
                  onChange={(e) => setMenuForm({ ...menuForm, description: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="specialFeast"
                  checked={menuForm.isSpecial}
                  onChange={(e) => setMenuForm({ ...menuForm, isSpecial: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <label htmlFor="specialFeast" className="font-bold text-slate-700">
                  {isMarathi ? 'विशेष मेजवानी म्हणून चिन्हांकित करा (Special Feast)' : 'Mark as Special Feast'}
                </label>
              </div>

              {menuForm.isSpecial && (
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'विशेष नोंद' : 'Special Note'}
                  </label>
                  <input
                    type="text"
                    placeholder={isMarathi ? 'उदा. अमर्यादित गुलाबजाम व बासुंदी समाविष्ट' : 'e.g. Sweet dish included'}
                    value={menuForm.specialNote}
                    onChange={(e) => setMenuForm({ ...menuForm, specialNote: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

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
                  className="min-h-[44px] px-5 py-2 bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl font-bold shadow-xs disabled:opacity-75 cursor-pointer"
                >
                  {submitting
                    ? (isMarathi ? 'जतन होत आहे...' : 'Saving...')
                    : (isMarathi ? 'मेनू प्रसिद्ध करा' : 'Publish Menu')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={handleDeleteMenu}
        danger
        title={isMarathi ? 'मेनू हटवायचा का?' : 'Delete Menu?'}
        message={
          isMarathi
            ? 'तुम्हाला हा मेनू कायमचा हटवायचा आहे का?'
            : 'Are you sure you want to delete this menu entry?'
        }
        confirmLabel={isMarathi ? 'हटवा' : 'Delete'}
      />

      <ConfirmDialog
        open={copyConfirmOpen}
        onClose={() => setCopyConfirmOpen(false)}
        onConfirm={executeCopyYesterday}
        loading={copyingYesterday}
        title={isMarathi ? 'कालचा मेनू कॉपी करायचा का?' : "Copy Yesterday's Menu?"}
        message={
          isMarathi
            ? 'निवडलेल्या तारखेसाठी आधीच मेनू अस्तित्वात आहे. कालचा मेनू कॉपी केल्यास विद्यमान मेनू अद्यतनित होईल.'
            : 'A menu already exists for this date. Copying yesterday’s menu will overwrite matching meals.'
        }
        confirmLabel={isMarathi ? 'कॉपी करा' : 'Copy Menu'}
      />
    </div>
  );
};
