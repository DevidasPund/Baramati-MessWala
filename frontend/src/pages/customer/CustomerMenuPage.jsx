import React, { useState, useEffect } from 'react';
import {
  Sun,
  Moon,
  Coffee,
  Sparkles,
  Calendar,
  Clock,
  HeartHandshake,
  CheckCircle2,
} from 'lucide-react';
import api from '../../services/api';
import { MenuSkeleton } from '../../components/common/StatePrimitives';

const MEAL_META = {
  LUNCH: { label: 'दुपारचे जेवण (Lunch)', timing: 'दुपारी १२:०० ते ३:००', badge: 'थाळी', accent: 'amber', icon: Sun },
  DINNER: { label: 'रात्रीचे जेवण (Dinner)', timing: 'संध्याकाळी ७:३० ते १०:३०', badge: 'थाळी', accent: 'indigo', icon: Moon },
  BREAKFAST: { label: 'सकाळचा नाश्ता (Breakfast)', timing: 'सकाळी ८:०० ते १०:००', badge: 'नाश्ता', accent: 'emerald', icon: Coffee },
};

export const CustomerMenuPage = () => {
  const [activeTab, setActiveTab] = useState('today'); // 'today' | 'weekly'
  const [todayMenus, setTodayMenus] = useState([]);
  const [weeklyMenus, setWeeklyMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const defaultMenu = {
    day: new Intl.DateTimeFormat('mr-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(new Date()),
    date: new Date().toLocaleDateString('mr-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    breakfast: {
      items: ['कांदे पोहे', 'गरमागरम चहा', 'मटकी उसळ'],
      timing: 'सकाळी ८:०० ते १०:००',
    },
    lunch: {
      items: ['गरमागरम चपाती (४ नग)', 'शेवभाजी / कोल्हापुरी रस्सा', 'मुगाची डाळ व जिरा राईस', 'काकडी कोशिंबीर व पापड'],
      timing: 'दुपारी १२:०० ते ३:००',
      special: 'घरगुती ताज्या मसाल्यात बनवलेली चवदार मेजवानी',
    },
    dinner: {
      items: ['फुलके / पोळी', 'पनीर भुर्जी / सुकी भाजी', 'वरण-भात व साजूक तूप', 'टोमॅटो सार'],
      timing: 'संध्याकाळी ७:३० ते १०:३०',
      special: 'पचायला हलके व पौष्टिक जेवण',
    },
    sundaySpecial: 'रविवार स्पेशल: पुरणपोळी, कटाची आमटी, बटाटा भाजी व बासमती भात',
  };

  useEffect(() => {
    const fetchMenu = async () => {
      setLoading(true);
      setError(null);
      try {
        const [todayRes, weeklyRes] = await Promise.all([
          api.get('/menu/today'),
          api.get('/menu/weekly').catch(() => null),
        ]);
        const todayList = todayRes?.data?.menus || (todayRes?.data?.menu ? [todayRes.data.menu] : []);
        setTodayMenus(Array.isArray(todayList) ? todayList : []);
        const weekList = weeklyRes?.data?.menus || [];
        setWeeklyMenus(Array.isArray(weekList) ? weekList : []);
      } catch {
        setError('मेनू माहिती लोड करता आली नाही.');
      } finally {
        setLoading(false);
      }
    };
    fetchMenu();
  }, []);

  const findLiveMeal = (mealType) => todayMenus.find((m) => m.mealType === mealType) || null;

  const renderMealCard = (mealType, fallback) => {
    const live = findLiveMeal(mealType);
    const meta = MEAL_META[mealType];
    const IconComp = meta.icon;
    const items = live?.items?.length ? live.items : fallback.items;
    const note = live?.specialNote || live?.description || fallback.special;

    const accentBorder =
      meta.accent === 'amber' ? 'bg-amber-500' : meta.accent === 'indigo' ? 'bg-indigo-500' : 'bg-emerald-500';
    const iconBg =
      meta.accent === 'amber'
        ? 'bg-amber-50 text-amber-600'
        : meta.accent === 'indigo'
        ? 'bg-indigo-50 text-indigo-600'
        : 'bg-emerald-50 text-emerald-600';

    return (
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-2xs hover:shadow-md transition-shadow relative overflow-hidden">
        <div className={`w-1.5 h-full ${accentBorder} absolute left-0 top-0`} />
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className={`w-10 h-10 rounded-2xl ${iconBg} flex items-center justify-center`}>
              <IconComp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{live?.title || meta.label}</h2>
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{meta.timing}</span>
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 bg-[#FAF6ED] text-[#205D48] text-[11px] font-bold rounded-lg border border-[#EAE3D2]">
            {live ? 'आजचा मेनू' : meta.badge}
          </span>
        </div>

        {live?.imageUrl && (
          <img
            src={live.imageUrl}
            alt={live.title || meta.label}
            className="w-full h-40 object-cover rounded-2xl mb-4 border border-slate-100"
            loading="lazy"
          />
        )}

        <div className="space-y-2.5 mb-4">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        {note && (
          <div className="p-3 bg-[#FAF6ED] rounded-xl border border-[#EAE3D2] text-[11px] text-[#24352D] font-medium">
            💡 {note}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#205D48] to-[#123F30] text-white rounded-2xl p-5 sm:p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/15 rounded-full text-[11px] font-bold tracking-wide text-[#FAF6ED]">
            <Sparkles className="w-3.5 h-3.5 text-[#FFC94A]" />
            बारामतीचा डबेवाला • अस्सल घरगुती चव
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            आजचा ताजा मेस मेनू
          </h1>
          <p className="text-xs sm:text-sm text-[#FAF6ED]/85 font-medium">
            {defaultMenu.day}, {defaultMenu.date} रोजीचे रुचकर व सात्त्विक जेवण
          </p>
        </div>
      </div>

      {/* View Switcher */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('today')}
          className={`px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            activeTab === 'today' ? 'bg-[#205D48] text-white' : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          आजचा मेनू (Daily)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('weekly')}
          className={`px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            activeTab === 'weekly' ? 'bg-[#205D48] text-white' : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>साप्ताहिक मेनू (Weekly)</span>
        </button>
      </div>

      {loading ? (
        <MenuSkeleton />
      ) : error ? (
        <div className="bg-white p-6 rounded-2xl border border-rose-200 text-center text-xs font-bold text-rose-700">
          {error}
        </div>
      ) : activeTab === 'weekly' ? (
        weeklyMenus.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
            पुढील ७ दिवसांचा विशेष मेनू अद्याप प्रकाशित झालेला नाही. दैनंदिन नियमित मेनू लागू राहील.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {weeklyMenus.map((m) => (
              <div key={m.id} className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[#205D48]">{m.date}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#FAF6ED] text-[11px] font-bold text-[#205D48]">
                    {MEAL_META[m.mealType]?.badge || m.mealType}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">{m.title}</h3>
                <p className="text-xs text-slate-600">{Array.isArray(m.items) ? m.items.join(' • ') : ''}</p>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {renderMealCard('LUNCH', defaultMenu.lunch)}
          {renderMealCard('DINNER', defaultMenu.dinner)}
          {renderMealCard('BREAKFAST', defaultMenu.breakfast)}

          {/* Sunday Special Card */}
          <div className="bg-gradient-to-br from-purple-50 to-pink-50 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-purple-200/80 shadow-2xs relative overflow-hidden">
            <div className="flex items-center gap-2.5 pb-4 border-b border-purple-200/60 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-purple-950">रविवार महा-विशेष मेजवानी</h2>
                <div className="text-[11px] text-purple-700 font-medium">
                  दर रविवारी विशेष मिष्टान्न व गोड जेवण
                </div>
              </div>
            </div>

            <p className="text-xs font-bold text-purple-900 leading-relaxed bg-white/70 p-3.5 rounded-xl border border-purple-200/50">
              {defaultMenu.sundaySpecial}
            </p>

            <p className="text-[11px] text-purple-700 mt-3">
              * रविवारचे जेवण दुपारी १२:०० ते ०३:३० पर्यंत उपलब्ध असते.
            </p>
          </div>
        </div>
      )}

      {/* Hygiene and Quality Assurance */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FAF6ED] text-[#205D48] flex items-center justify-center shrink-0">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">१००% शुद्ध, स्वच्छ व सात्त्विक आहार</div>
            <div className="text-[11px] text-slate-500">
              बारामती मेसवाला येथे दररोज उच्च दर्जाचे तेल, ताजी भाजी आणि आर.ओ. फिल्टर पाण्याचा वापर केला जातो.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
