import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Utensils, CheckCircle2, QrCode, ShieldCheck, Sparkles, 
  ArrowRight, Star, Clock, ChefHat, Calendar, 
  PhoneCall, Instagram, LogIn, Award, MapPin, Globe, Loader2 
} from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

export const HomePage = () => {
  const { lang, toggleLang, isMarathi } = useLanguage();
  const [todayMenu, setTodayMenu] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serviceStatus, setServiceStatus] = useState('');

  // Determine dynamic real-time mess status based on current IST time
  useEffect(() => {
    const updateServiceStatus = () => {
      const now = new Date();
      const utcHours = now.getUTCHours();
      const utcMinutes = now.getUTCMinutes();
      const istTotalMinutes = (utcHours * 60 + utcMinutes + 330) % 1440; // 5:30 offset
      const istHours = Math.floor(istTotalMinutes / 60);
      const istMins = istTotalMinutes % 60;

      // Lunch window: 12:00 - 15:00 IST (720 to 900 mins)
      if (istTotalMinutes >= 720 && istTotalMinutes <= 900) {
        setServiceStatus(isMarathi ? '🟢 आता गरम दुपारचा डबा सुरू आहे (१२ ते ३)' : '🟢 Lunch Service Active (12 PM - 3 PM)');
      } 
      // Dinner window: 19:30 - 22:30 IST (1170 to 1350 mins)
      else if (istTotalMinutes >= 1170 && istTotalMinutes <= 1350) {
        setServiceStatus(isMarathi ? '🟢 आता रात्रीचा डबा सुरू आहे (७:३० ते १०:३०)' : '🟢 Dinner Service Active (7:30 PM - 10:30 PM)');
      } 
      else if (istTotalMinutes < 720) {
        setServiceStatus(isMarathi ? '⏰ पुढची सेवा: दुपार १२:०० वाजता' : '⏰ Next Service: Lunch at 12:00 PM');
      } 
      else if (istTotalMinutes > 900 && istTotalMinutes < 1170) {
        setServiceStatus(isMarathi ? '⏰ पुढची सेवा: रात्री ७:३० वाजता' : '⏰ Next Service: Dinner at 7:30 PM');
      } 
      else {
        setServiceStatus(isMarathi ? '⏰ उद्या सकाळी स्वयंपाक सुरू होईल' : '⏰ Service Resumes Tomorrow Morning');
      }
    };

    updateServiceStatus();
    const interval = setInterval(updateServiceStatus, 60000);
    return () => clearInterval(interval);
  }, [isMarathi]);

  // Fetch real menu from DB and plans
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [menuRes, plansRes] = await Promise.all([
          api.get('/menu/today'),
          api.get('/subscriptions/plans'),
        ]);
        const menusData = menuRes?.data?.data?.menus || menuRes?.data?.menus || [];
        const plansData = plansRes?.data?.data?.plans || plansRes?.data?.plans || [];
        setTodayMenu(menusData);
        setPlans(plansData.slice(0, 3));
      } catch (err) {
        console.warn('Home page data error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Format today's date
  const todayFormatted = new Intl.DateTimeFormat(isMarathi ? 'mr-IN' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const lunchMenu = todayMenu.find((m) => m.mealType === 'LUNCH');
  const dinnerMenu = todayMenu.find((m) => m.mealType === 'DINNER');

  const formatItemsString = (items, fallback) => {
    if (!items) return fallback;
    if (Array.isArray(items)) return items.join(', ');
    return String(items);
  };

  return (
    <div className="space-y-12 sm:space-y-20 pb-20 dark:bg-slate-950 font-sans transition-colors overflow-x-hidden w-full max-w-full">
      {/* ========================================================
          HERO SECTION: Signboard Red (#d6112b) + Yellow (#ffc933)
          Mobile-first optimized: 360px, 390px, 412px fits fold
         ======================================================== */}
      <section 
        className="relative overflow-hidden pt-4 pb-8 sm:pt-10 sm:pb-20 border-b border-slate-200 dark:border-slate-800 bg-slate-950 text-white"
        style={{
          backgroundImage: `linear-gradient(to bottom, rgba(15, 23, 42, 0.90), rgba(15, 23, 42, 0.96)), url('/images/dabewala-poster.jpg')`,
          backgroundPosition: 'center top',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div className="max-w-5xl mx-auto px-2.5 sm:px-6 lg:px-8 relative z-10 w-full">
          {/* Main Red Signboard Hero Box */}
          <div className="mx-auto w-full max-w-4xl bg-signboard-red text-white rounded-2xl sm:rounded-3xl p-3.5 min-[380px]:p-5 sm:p-10 shadow-2xl border-2 min-[380px]:border-4 border-signboard-yellow text-center space-y-3 sm:space-y-5 relative overflow-hidden box-border">
            
            {/* Top Row: Branch Badge + Language Toggle */}
            <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-signboard-yellow text-slate-950 font-black text-[10px] min-[380px]:text-xs uppercase tracking-wider shadow-sm">
                <Award className="w-3.5 h-3.5 text-signboard-red fill-signboard-red shrink-0" />
                <span>{isMarathi ? 'शाखा नं. १९ | बारामती' : 'Branch No. 19 | Baramati'}</span>
              </div>

              {/* Marathi / English Switcher */}
              <button
                onClick={toggleLang}
                title={isMarathi ? 'Switch to English' : 'मराठीमध्ये बदला'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/80 hover:bg-slate-950 text-signboard-yellow font-bold text-[11px] border border-signboard-yellow/50 transition-colors cursor-pointer"
              >
                <Globe className="w-3 h-3" />
                <span>{isMarathi ? 'English' : 'मराठी'}</span>
              </button>
            </div>

            {/* Main Brand Title */}
            <h1 className="text-2xl min-[380px]:text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-tight drop-shadow-md">
              {isMarathi ? 'बारामतीचा डबेवाला' : 'Baramaticha Dabewala'}
            </h1>

            {/* Signature Tagline */}
            <div className="text-base min-[380px]:text-lg sm:text-2xl md:text-3xl font-extrabold text-signboard-yellow tracking-wide drop-shadow">
              {isMarathi ? '"मोजकेच पण, चांगलं जेवण..."' : '"Select, but Quality Food..."'}
            </div>

            {/* Dynamic Live Service Status (Replaces hardcoded static badge) */}
            <div className="inline-block bg-slate-950/70 border border-signboard-yellow/40 rounded-full px-3 py-1 text-[11px] min-[380px]:text-xs font-semibold text-white/95">
              {serviceStatus}
            </div>

            {/* Description - Compact on mobile */}
            <p className="text-xs min-[380px]:text-sm sm:text-base text-red-50 max-w-xl mx-auto font-medium leading-relaxed">
              {isMarathi 
                ? 'घरपोच रुचकर डबा व स्वच्छ मेस व्यवस्था. विद्यार्थ्यांना व नोकरदारांना वेळेवर गरम जेवण, स्मार्ट QR हजेरी आणि पारदर्शक बिलिंग!'
                : 'Doorstep hot tiffin delivery & hygienic mess service. Wholesome meals for students and professionals with instant QR attendance and easy billing.'}
            </p>

            {/* 3 Prominent Large-Target CTAs - Grid of 3 side-by-side ensuring headline & all buttons fit above the fold at 360px-412px */}
            <div className="pt-2 grid grid-cols-3 gap-1.5 sm:gap-3 max-w-xl mx-auto w-full">
              {/* WhatsApp Button */}
              <a
                href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%20नोंदणी%20करायची%20आहे."
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-1.5 min-[380px]:px-2.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-[11px] min-[380px]:text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-1"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isMarathi ? 'व्हॉट्सअ‍ॅप' : 'WhatsApp'}</span>
              </a>

              {/* Instagram Button */}
              <a
                href="https://www.instagram.com/baramaticha_dabewala_mh16"
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-1.5 min-[380px]:px-2.5 py-2 bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 hover:opacity-95 active:opacity-90 text-white font-bold text-[11px] min-[380px]:text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-1"
              >
                <Instagram className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Instagram</span>
              </a>

              {/* Login Button */}
              <Link
                to="/login"
                className="min-h-[44px] px-1.5 min-[380px]:px-2.5 py-2 bg-slate-900 hover:bg-slate-800 active:bg-black text-signboard-yellow font-black text-[11px] min-[380px]:text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-1 border border-signboard-yellow/30"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isMarathi ? 'लॉगिन' : 'Login'}</span>
              </Link>
            </div>

            {/* Quick Feature Highlights in Signboard */}
            <div className="pt-3 border-t border-red-700/60 grid grid-cols-3 gap-1.5 min-[380px]:gap-2 text-center text-white">
              <div>
                <div className="text-sm min-[380px]:text-base sm:text-xl font-black text-signboard-yellow">
                  {isMarathi ? '१००% ताजे' : '100% Fresh'}
                </div>
                <div className="text-[10px] min-[380px]:text-[11px] text-red-100">
                  {isMarathi ? 'घरगुती मसाले' : 'Homestyle Taste'}
                </div>
              </div>
              <div>
                <div className="text-sm min-[380px]:text-base sm:text-xl font-black text-white">
                  {isMarathi ? 'वेळेवर डबा' : 'On-Time'}
                </div>
                <div className="text-[10px] min-[380px]:text-[11px] text-red-100">
                  {isMarathi ? 'हॉस्टेल डिलिव्हरी' : 'Room Delivery'}
                </div>
              </div>
              <div>
                <div className="text-sm min-[380px]:text-base sm:text-xl font-black text-signboard-yellow">
                  {isMarathi ? 'स्मार्ट QR' : 'Smart QR'}
                </div>
                <div className="text-[10px] min-[380px]:text-[11px] text-red-100">
                  {isMarathi ? 'कागदमुक्त हजेरी' : 'Attendance'}
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================
              FEATURED: TODAY'S REAL DATABASE MENU PREVIEW CARD
             ======================================================== */}
          <div className="mt-4 sm:mt-8 max-w-4xl mx-auto bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xl border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950/60 text-signboard-red flex items-center justify-center">
                  <Utensils className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {isMarathi ? 'आजचा मेनू (Today’s Menu)' : "Today's Fresh Menu"}
                  </h3>
                  <p className="text-[11px] text-slate-500">{todayFormatted}</p>
                </div>
              </div>
              <Link
                to="/menu"
                className="text-xs font-bold text-signboard-red hover:underline flex items-center gap-1"
              >
                <span>{isMarathi ? 'पूर्ण मेनू' : 'Full Menu'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-signboard-red" />
                <span className="text-xs">{isMarathi ? 'मेनू लोड होत आहे...' : 'Loading menu...'}</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                {/* Lunch Preview */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch'}
                    </span>
                    <span className="text-[11px] text-slate-400">12:00 - 15:00</span>
                  </div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {formatItemsString(lunchMenu?.items, isMarathi ? 'चपाती, वरण-भात, सुकी भाजी, रस्सा भाजी' : 'Chapati, dal, rice, seasonal sabzi')}
                  </p>
                </div>

                {/* Dinner Preview */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                      {isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner'}
                    </span>
                    <span className="text-[11px] text-slate-400">19:30 - 22:30</span>
                  </div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {formatItemsString(dinnerMenu?.items, isMarathi ? 'गरम चपाती, भाजी, डाळ, जिरा राईस, कोशिंबीर' : 'Fresh chapati, sabzi, dal, jeera rice, salad')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ========================================================
          SERVICES & FEATURES SECTION
         ======================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-2">
          <span className="text-xs font-black text-signboard-red dark:text-signboard-yellow uppercase tracking-widest bg-red-50 dark:bg-red-950/40 px-3.5 py-1.5 rounded-full border border-red-200 dark:border-red-900/50">
            {isMarathi ? 'आमची वैशिष्ट्ये व सेवा' : 'Our Features & Quality'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {isMarathi ? 'आरोग्यदायी व चवदार जेवणाची हमी' : 'Healthy, Hygienic & Tasty Meals'}
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm">
            {isMarathi 
              ? 'विद्या प्रतिष्ठान, ॲग्रिकल्चर कॉलेज, विद्यानगरी व बारामती परिसरातील सर्व विद्यार्थी व नोकरदारांसाठी खास सोय.'
              : 'Dedicated meal & tiffin services for students and staff across Vidyanagari and Baramati.'}
          </p>
        </div>

        <div className="mt-8 sm:mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 text-signboard-red flex items-center justify-center">
              <ChefHat className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {isMarathi ? 'आईच्या हातची अस्सल चव' : 'Authentic Homestyle Taste'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isMarathi 
                ? 'पारंपरिक महाराष्ट्रीयन चव, शुद्ध शेंगदाणा/सोयाबीन तेल व कृत्रिम रंगांशिवाय बनवलेले सात्त्विक जेवण.'
                : 'Traditional taste cooked in pure groundnut/soybean oil with zero artificial food colors.'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {isMarathi ? 'स्वच्छता व RO पाणी' : 'Cleanliness & RO Water'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isMarathi 
                ? 'दररोज सॅनिटाईझ केलेला किचन परिसर, स्टेनलेस स्टील थाळ्या आणि पिण्यासाठी १००% शुद्ध RO पाणी.'
                : 'Daily sanitized kitchen, food-grade stainless steel plates, and 100% purified RO drinking water.'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {isMarathi ? 'स्मार्ट QR हजेरी' : 'Smart QR Attendance'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isMarathi 
                ? 'कोणतीही वही नको! मोबाईलवरील वैयक्तिक QR कोड फक्त १ सेकंदात स्कॅन करून जेवणाचा आनंद घ्या.'
                : 'Paperless attendance in just 1 second using your personal mobile QR code.'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {isMarathi ? 'सुट्टी (Leave) सूट' : 'Meal Skip Bill Rebate'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isMarathi 
                ? 'गावी जाताना ॲपमधून थेट सुट्टी नोंदवा; मंजूर सुट्टीचे पैसे मासिक बिलातून आपोआप वजा होतात.'
                : 'Skip meals directly from your dashboard and get automatic rebates on your monthly invoice.'}
            </p>
          </div>
        </div>
      </section>

      {/* ========================================================
          SUBSCRIPTION PLANS SECTION (Real Database Plans)
         ======================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-2 mb-8 sm:mb-12">
          <span className="text-xs font-black text-signboard-red dark:text-signboard-yellow uppercase tracking-widest bg-red-50 dark:bg-red-950/40 px-3.5 py-1.5 rounded-full border border-red-200 dark:border-red-900/50">
            {isMarathi ? 'परवडणारे मासिक प्लॅन्स' : 'Affordable Monthly Plans'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {isMarathi ? 'विद्यार्थी व कर्मचाऱ्यांसाठी पारदर्शक दर' : 'Transparent Pricing for Everyone'}
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm">
            {isMarathi 
              ? 'कोणतेही लपलेले शुल्क नाही. गरमागरम चपात्या, रविवारी गोड बेत आणि सोयीस्कर ऑनलाईन पेमेंट.'
              : 'Zero hidden fees. Unlimited hot meals, Sunday sweet feasts, and UPI digital payments.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {loading ? (
            [1, 2, 3].map((n) => (
              <div key={n} className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 animate-pulse space-y-4">
                <div className="h-6 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-8 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-4 w-full bg-slate-100 dark:bg-slate-700 rounded" />
                <div className="h-10 w-full bg-slate-200 dark:bg-slate-700 rounded-xl" />
              </div>
            ))
          ) : plans.length > 0 ? (
            plans.map((p, index) => (
              <div
                key={p.id}
                className={`bg-white dark:bg-slate-800 rounded-2xl p-6 border flex flex-col justify-between transition-all ${
                  index === 0
                    ? 'border-signboard-red shadow-lg ring-1 ring-signboard-red/40 relative'
                    : 'border-slate-200 dark:border-slate-700 shadow-xs'
                }`}
              >
                {index === 0 && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-signboard-red text-signboard-yellow text-[10px] font-black uppercase tracking-wider px-3 py-0.5 rounded-full shadow-sm">
                    {isMarathi ? 'सर्वात लोकप्रिय' : 'Most Popular'}
                  </span>
                )}
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">{p.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4 min-h-[28px]">{p.description}</p>
                  <div className="flex items-baseline gap-1 mb-4 pb-4 border-b border-slate-100 dark:border-slate-700">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">₹{Number(p.price).toFixed(0)}</span>
                    <span className="text-xs font-bold text-slate-500">/ {p.durationDays} {isMarathi ? 'दिवस' : 'Days'}</span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {p.includedMeals.map((meal) => (
                      <div key={meal} className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{meal === 'LUNCH' ? (isMarathi ? 'दुपारचे जेवण' : 'Lunch') : meal === 'DINNER' ? (isMarathi ? 'रात्रीचे जेवण' : 'Dinner') : 'Breakfast'}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>{isMarathi ? 'वैयक्तिक QR कोड हजेरी' : 'Personal QR Code Attendance'}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-700">
                  <Link
                    to="/register"
                    className={`w-full py-2.5 text-center text-xs font-bold rounded-xl block transition-all min-h-[44px] flex items-center justify-center ${
                      index === 0
                        ? 'bg-signboard-red hover:bg-signboard-darkRed text-white shadow-sm'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {isMarathi ? 'प्लॅन निवडा / नोंदणी करा' : 'Select Plan / Register'}
                  </Link>
                </div>
              </div>
            ))
          ) : (
            <div className="col-span-3 text-center py-8 text-xs text-slate-400">
              {isMarathi ? 'प्लॅन्स लवकरच उपलब्ध होतील.' : 'Plans will be available shortly.'}
            </div>
          )}
        </div>
      </section>

      {/* ========================================================
          DIRECT WHATSAPP & CONTACT CALLOUT
         ======================================================== */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-signboard-red rounded-2xl sm:rounded-3xl p-6 sm:p-10 text-white shadow-xl border-2 border-signboard-yellow flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <span className="px-3 py-0.5 bg-signboard-yellow text-slate-950 font-black text-[11px] rounded-full uppercase">
              {isMarathi ? 'शाखा नं. १९ | बारामती' : 'Branch No. 19 | Baramati'}
            </span>
            <h3 className="text-xl sm:text-2xl font-black tracking-tight">
              {isMarathi ? 'आजच रुचकर घरगुती डब्याची नोंदणी करा!' : 'Start Your Fresh Homestyle Meals Today!'}
            </h3>
            <p className="text-red-100 text-xs sm:text-sm">
              {isMarathi ? 'थेट व्हॉट्सअ‍ॅपवर संपर्क साधा किंवा ऑनलाईन नोंदणी करा.' : 'Reach out directly on WhatsApp or register online.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0 w-full sm:w-auto">
            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%20नोंदणी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-5 py-2.5 bg-signboard-yellow text-slate-950 font-black rounded-xl hover:bg-yellow-400 transition-colors flex items-center justify-center gap-2 text-xs sm:text-sm"
            >
              <PhoneCall className="w-4 h-4 text-slate-950" />
              <span>WhatsApp: +91 92091 84035</span>
            </a>
            <Link
              to="/register"
              className="min-h-[44px] px-5 py-2.5 bg-slate-950 hover:bg-slate-900 text-white font-bold rounded-xl border border-signboard-yellow/40 transition-colors flex items-center justify-center text-xs sm:text-sm"
            >
              {isMarathi ? 'नवीन नोंदणी' : 'New Registration'}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
export default HomePage;
