
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Utensils, CheckCircle2, QrCode, ShieldCheck,
  ArrowRight, ChefHat, Calendar, PhoneCall,
  Instagram, LogIn, Award, Loader2, Clock,
  Sparkles, Heart, Leaf, Star
} from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const WHATSAPP_URL =
  'https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%20नोंदणी%20करायची%20आहे.';

const INSTAGRAM_URL =
  'https://www.instagram.com/baramaticha_dabewala_mh16';

export const HomePage = () => {
  const { isMarathi } = useLanguage();

  const [todayMenu, setTodayMenu] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serviceStatus, setServiceStatus] = useState('');

  // Live service status using Indian Standard Time
  useEffect(() => {
    const updateServiceStatus = () => {
      const now = new Date();
      const utcMinutes =
        now.getUTCHours() * 60 + now.getUTCMinutes();

      const istMinutes = (utcMinutes + 330) % 1440;

      if (istMinutes >= 720 && istMinutes <= 900) {
        setServiceStatus(
          isMarathi
            ? 'दुपारची जेवण सेवा सुरू आहे'
            : 'Lunch Service Active'
        );
      } else if (istMinutes >= 1170 && istMinutes <= 1350) {
        setServiceStatus(
          isMarathi
            ? 'रात्रीची जेवण सेवा सुरू आहे'
            : 'Dinner Service Active'
        );
      } else if (istMinutes < 720) {
        setServiceStatus(
          isMarathi
            ? 'पुढची सेवा: दुपारी १२:००'
            : 'Next Service: Lunch at 12:00 PM'
        );
      } else if (istMinutes > 900 && istMinutes < 1170) {
        setServiceStatus(
          isMarathi
            ? 'पुढची सेवा: रात्री ७:३०'
            : 'Next Service: Dinner at 7:30 PM'
        );
      } else {
        setServiceStatus(
          isMarathi
            ? 'उद्या पुन्हा भेटूया!'
            : 'Service Resumes Tomorrow'
        );
      }
    };

    updateServiceStatus();
    const interval = setInterval(updateServiceStatus, 60000);

    return () => clearInterval(interval);
  }, [isMarathi]);

  // Fetch actual menu and subscription plans
  useEffect(() => {
    let active = true;

    const fetchData = async () => {
      try {
        const [menuRes, plansRes] = await Promise.all([
          api.get('/menu/today'),
          api.get('/subscriptions/plans')
        ]);

        if (!active) return;

        const menusData =
          menuRes?.data?.data?.menus ||
          menuRes?.data?.menus ||
          [];

        const plansData =
          plansRes?.data?.data?.plans ||
          plansRes?.data?.plans ||
          [];

        setTodayMenu(Array.isArray(menusData) ? menusData : []);
        setPlans(
          Array.isArray(plansData) ? plansData.slice(0, 3) : []
        );
      } catch (error) {
        console.warn('Homepage data error:', error);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchData();

    return () => {
      active = false;
    };
  }, []);

  const todayFormatted = new Intl.DateTimeFormat(
    isMarathi ? 'mr-IN' : 'en-IN',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Kolkata'
    }
  ).format(new Date());

  const lunchMenu = todayMenu.find(
    menu => menu.mealType === 'LUNCH'
  );

  const dinnerMenu = todayMenu.find(
    menu => menu.mealType === 'DINNER'
  );

  const formatItemsString = (items, fallback) => {
    if (!items) return fallback;

    if (Array.isArray(items)) {
      return items.length ? items.join(', ') : fallback;
    }

    return String(items);
  };

  const getMealLabel = meal => {
    if (meal === 'LUNCH') {
      return isMarathi ? 'दुपारचे जेवण' : 'Lunch';
    }

    if (meal === 'DINNER') {
      return isMarathi ? 'रात्रीचे जेवण' : 'Dinner';
    }

    return isMarathi ? 'नाश्ता' : 'Breakfast';
  };

  const includedMeals = mealList =>
    Array.isArray(mealList) ? mealList : [];

  return (
    <main className="relative overflow-hidden bg-[#fffaf1] dark:bg-slate-950 text-slate-900 dark:text-white font-sans">

      {/* Decorative background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-amber-300/10 blur-3xl" />
        <div className="absolute top-[35%] -right-40 w-96 h-96 rounded-full bg-red-400/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/4 w-96 h-96 rounded-full bg-orange-300/10 blur-3xl" />
      </div>

      {/* HERO */}
      <section className="relative px-3 sm:px-6 pt-5 sm:pt-10 pb-12 sm:pb-20">

        <div className="max-w-7xl mx-auto">

          <div className="relative overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] bg-gradient-to-br from-[#8d071b] via-[#c30d29] to-[#e52c35] shadow-2xl shadow-red-950/20 border border-red-700">

            {/* Decorative shapes */}
            <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full border-[35px] border-white/5" />
            <div className="absolute -left-20 -bottom-32 w-96 h-96 rounded-full border-[45px] border-yellow-300/5" />

            <div className="relative z-10 grid lg:grid-cols-2 items-center gap-8 px-5 py-9 sm:px-10 sm:py-14 lg:px-16 lg:py-20">

              {/* Hero content */}
              <div className="text-center lg:text-left">

                {/* Brand logo */}
                <div className="flex justify-center lg:justify-start mb-7">
                  <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl px-4 py-3 shadow-lg">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-yellow-200 to-amber-400 flex items-center justify-center shadow-lg border-2 border-white/50">
                      <Utensils className="w-7 h-7 text-red-800" />
                    </div>

                    <div className="text-left">
                      <p className="font-black text-white text-sm sm:text-base">
                        {isMarathi
                          ? 'बारामतीचा डबेवाला'
                          : 'Baramaticha Dabewala'}
                      </p>
                      <p className="text-yellow-200 text-xs font-bold tracking-widest">
                        {isMarathi
                          ? 'शाखा नं. १९'
                          : 'BRANCH NO. 19'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="inline-flex items-center gap-2 bg-yellow-400 text-red-950 rounded-full px-4 py-2 text-xs font-black shadow-md mb-5">
                  <Award className="w-4 h-4" />
                  {isMarathi
                    ? 'बारामतीची आपली घरगुती मेस'
                    : 'YOUR LOCAL HOMESTYLE MESS'}
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-black leading-tight tracking-tight text-white">
                  {isMarathi
                    ? 'बारामतीचा'
                    : 'Baramaticha'}
                  <span className="block text-yellow-300">
                    {isMarathi ? 'डबेवाला' : 'Dabewala'}
                  </span>
                </h1>

                <p className="mt-5 text-lg sm:text-xl font-bold text-yellow-100">
                  {isMarathi
                    ? 'मोजकेच पण, चांगलं जेवण...'
                    : 'Select, but Quality Food...'}
                </p>

                <p className="mt-4 max-w-xl mx-auto lg:mx-0 text-sm sm:text-base text-red-50 leading-relaxed">
                  {isMarathi
                    ? 'घरगुती चव, स्वच्छता आणि वेळेवर गरमागरम डबा. विद्यार्थी आणि नोकरदारांसाठी विश्वासार्ह मेस सेवा.'
                    : 'Homestyle taste, hygiene and fresh meals delivered on time. A reliable mess service for students and professionals.'}
                </p>

                {/* Service status */}
                <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-black/25 border border-yellow-300/30 px-4 py-3 text-white text-xs sm:text-sm font-bold backdrop-blur-sm">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-300 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-400" />
                  </span>
                  <Clock className="w-4 h-4 text-yellow-300" />
                  {serviceStatus}
                </div>

                {/* Buttons */}
                <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">

                  <Link
                    to="/register"
                    className="group flex items-center justify-center gap-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-red-950 font-black px-7 py-4 shadow-xl transition-all hover:-translate-y-1"
                  >
                    {isMarathi ? 'आजच नोंदणी करा' : 'Register Today'}
                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                  </Link>

                  <Link
                    to="/login"
                    className="flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white font-bold px-7 py-4 backdrop-blur-md transition-all"
                  >
                    <LogIn className="w-5 h-5" />
                    {isMarathi ? 'लॉगिन' : 'Login'}
                  </Link>
                </div>

                <div className="mt-5 flex flex-wrap justify-center lg:justify-start gap-4">
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-white hover:text-yellow-300 font-semibold flex items-center gap-2"
                  >
                    <PhoneCall className="w-4 h-4" />
                    WhatsApp
                  </a>

                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-white hover:text-yellow-300 font-semibold flex items-center gap-2"
                  >
                    <Instagram className="w-4 h-4" />
                    Instagram
                  </a>
                </div>
              </div>

              {/* Hero food visual */}
              <div className="relative max-w-lg mx-auto w-full">

                <div className="absolute inset-5 bg-yellow-300/20 blur-3xl rounded-full" />

                <div className="relative rounded-[2rem] border border-white/20 bg-white/10 backdrop-blur-md p-4 sm:p-6 shadow-2xl">

                  <div className="rounded-[1.5rem] bg-gradient-to-br from-[#fff5dc] to-[#f6d9a2] p-5 sm:p-8 text-center shadow-inner">

                    <div className="flex justify-center mb-5">
                      <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 flex items-center justify-center shadow-xl border-4 border-white">
                        <ChefHat className="w-12 h-12 sm:w-16 sm:h-16 text-red-800" />
                      </div>
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-black text-red-900">
                      {isMarathi
                        ? 'घरगुती जेवण'
                        : 'Homestyle Meals'}
                    </h2>

                    <p className="text-sm text-red-800/75 font-semibold mt-2">
                      {isMarathi
                        ? 'प्रेमाने बनवलेले, विश्वासाने दिलेले'
                        : 'Prepared with care, served with trust'}
                    </p>

                    <div className="grid grid-cols-3 gap-2 mt-7">

                      <div className="rounded-xl bg-white/80 p-3 shadow-sm">
                        <Leaf className="w-6 h-6 mx-auto text-green-700" />
                        <p className="mt-2 text-[10px] font-black text-red-900">
                          {isMarathi ? 'ताजे' : 'Fresh'}
                        </p>
                      </div>

                      <div className="rounded-xl bg-white/80 p-3 shadow-sm">
                        <Heart className="w-6 h-6 mx-auto text-red-600" />
                        <p className="mt-2 text-[10px] font-black text-red-900">
                          {isMarathi ? 'घरगुती' : 'Homemade'}
                        </p>
                      </div>

                      <div className="rounded-xl bg-white/80 p-3 shadow-sm">
                        <ShieldCheck className="w-6 h-6 mx-auto text-amber-600" />
                        <p className="mt-2 text-[10px] font-black text-red-900">
                          {isMarathi ? 'स्वच्छ' : 'Hygienic'}
                        </p>
                      </div>

                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 text-white">
                    <div>
                      <p className="text-xs text-red-100">
                        {isMarathi ? 'आपली शाखा' : 'OUR BRANCH'}
                      </p>
                      <p className="font-black text-lg">
                        {isMarathi ? 'बारामती' : 'Baramati'}
                      </p>
                    </div>

                    <div className="rounded-xl bg-yellow-400 text-red-950 px-4 py-2 font-black text-sm">
                      #19
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* Trust highlights */}
          <div className="relative z-10 grid grid-cols-3 gap-3 mt-5 max-w-4xl mx-auto">

            {[
              {
                icon: Leaf,
                title: isMarathi ? 'ताजे जेवण' : 'Fresh Food'
              },
              {
                icon: ShieldCheck,
                title: isMarathi ? 'स्वच्छता' : 'Hygiene'
              },
              {
                icon: QrCode,
                title: isMarathi ? 'स्मार्ट QR' : 'Smart QR'
              }
            ].map((item, index) => (
              <div
                key={index}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-100 dark:border-slate-800 shadow-sm p-3 sm:p-5 text-center"
              >
                <item.icon className="w-6 h-6 sm:w-7 sm:h-7 mx-auto text-red-700 dark:text-yellow-400" />
                <p className="mt-2 text-[11px] sm:text-sm font-black">
                  {item.title}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TODAY'S MENU */}
      <section className="relative z-10 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
            <div>
              <span className="text-xs font-black uppercase tracking-widest text-red-700 dark:text-yellow-400">
                {isMarathi ? 'आजचे ताजे जेवण' : 'FRESH FROM OUR KITCHEN'}
              </span>

              <h2 className="text-2xl sm:text-3xl font-black mt-2">
                {isMarathi ? 'आजचा मेनू' : "Today's Menu"}
              </h2>

              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {todayFormatted}
              </p>
            </div>

            <Link
              to="/menu"
              className="inline-flex items-center gap-2 text-sm font-black text-red-700 dark:text-yellow-400 hover:gap-3 transition-all"
            >
              {isMarathi ? 'पूर्ण मेनू पहा' : 'View Full Menu'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-2 gap-5">

            {[
              {
                title: isMarathi ? 'दुपारचे जेवण' : 'Lunch',
                time: '12:00 PM – 3:00 PM',
                menu: lunchMenu,
                icon: '☀️',
                color: 'emerald',
                fallback: isMarathi
                  ? 'चपाती, वरण-भात, भाजी आणि कोशिंबीर'
                  : 'Chapati, dal, rice, seasonal sabzi and salad'
              },
              {
                title: isMarathi ? 'रात्रीचे जेवण' : 'Dinner',
                time: '7:30 PM – 10:30 PM',
                menu: dinnerMenu,
                icon: '🌙',
                color: 'amber',
                fallback: isMarathi
                  ? 'गरम चपाती, भाजी, डाळ आणि जिरा राईस'
                  : 'Fresh chapati, sabzi, dal and jeera rice'
              }
            ].map((meal, index) => (
              <div
                key={index}
                className="group relative overflow-hidden bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all"
              >
                <div className={`h-1.5 ${index === 0 ? 'bg-emerald-500' : 'bg-amber-500'}`} />

                <div className="p-6 sm:p-8">

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl ${index === 0 ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'bg-amber-50 dark:bg-amber-950/40'}`}>
                        {meal.icon}
                      </div>

                      <div>
                        <h3 className="font-black text-lg">
                          {meal.title}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {meal.time}
                        </p>
                      </div>
                    </div>

                    <Utensils className="w-6 h-6 text-slate-300" />
                  </div>

                  <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5">

                    {loading ? (
                      <div className="flex items-center gap-2 text-sm text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {isMarathi ? 'मेनू लोड होत आहे...' : 'Loading menu...'}
                      </div>
                    ) : (
                      <p className="text-sm sm:text-base leading-relaxed font-semibold text-slate-700 dark:text-slate-300">
                        {formatItemsString(
                          meal.menu?.items,
                          meal.fallback
                        )}
                      </p>
                    )}
                  </div>

                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="relative z-10 px-4 sm:px-6 py-8 sm:py-12">
        <div className="max-w-7xl mx-auto">

          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-2 rounded-full bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900 px-4 py-2 text-xs font-black text-red-700 dark:text-yellow-400">
              <Sparkles className="w-4 h-4" />
              {isMarathi ? 'आमच्या खास सेवा' : 'WHY CHOOSE US'}
            </span>

            <h2 className="text-2xl sm:text-4xl font-black mt-4">
              {isMarathi
                ? 'चव, स्वच्छता आणि विश्वास'
                : 'Taste, Hygiene & Trust'}
            </h2>

            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              {isMarathi
                ? 'तुमच्या रोजच्या जेवणासाठी सोयीस्कर आणि विश्वासार्ह व्यवस्था.'
                : 'A convenient and reliable meal experience for your everyday needs.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">

            {[
              {
                icon: ChefHat,
                title: isMarathi ? 'घरगुती चव' : 'Homestyle Taste',
                description: isMarathi
                  ? 'पारंपरिक महाराष्ट्रीयन पद्धतीने बनवलेले रुचकर जेवण.'
                  : 'Delicious meals prepared with traditional Maharashtrian flavours.',
                color: 'red'
              },
              {
                icon: ShieldCheck,
                title: isMarathi ? 'स्वच्छता' : 'Hygiene',
                description: isMarathi
                  ? 'जेवण बनवताना स्वच्छतेची विशेष काळजी.'
                  : 'Special attention to cleanliness during food preparation.',
                color: 'amber'
              },
              {
                icon: QrCode,
                title: isMarathi ? 'स्मार्ट QR हजेरी' : 'Smart QR Attendance',
                description: isMarathi
                  ? 'वैयक्तिक QR कोडद्वारे सोपी डिजिटल हजेरी.'
                  : 'Simple digital attendance using personal QR codes.',
                color: 'emerald'
              },
              {
                icon: Calendar,
                title: isMarathi ? 'मील स्किप सुविधा' : 'Meal Skip Facility',
                description: isMarathi
                  ? 'डॅशबोर्डमधून जेवणाची सुट्टी नोंदवण्याची सोय.'
                  : 'Request meal skips directly from your dashboard.',
                color: 'purple'
              }
            ].map((feature, index) => (
              <div
                key={index}
                className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-xl hover:-translate-y-2 transition-all"
              >
                <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/50 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <feature.icon className="w-7 h-7 text-red-700 dark:text-yellow-400" />
                </div>

                <h3 className="mt-5 text-lg font-black">
                  {feature.title}
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SUBSCRIPTION PLANS */}
      <section className="relative z-10 px-4 sm:px-6 py-10 bg-gradient-to-b from-amber-50/80 to-transparent dark:from-slate-900/50">

        <div className="max-w-7xl mx-auto">

          <div className="text-center mb-12">
            <span className="text-xs font-black tracking-widest uppercase text-red-700 dark:text-yellow-400">
              {isMarathi ? 'आमचे प्लॅन्स' : 'OUR SUBSCRIPTION PLANS'}
            </span>

            <h2 className="text-2xl sm:text-4xl font-black mt-3">
              {isMarathi
                ? 'तुमच्यासाठी योग्य प्लॅन निवडा'
                : 'Choose Your Meal Plan'}
            </h2>

            <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">
              {isMarathi
                ? 'तुमच्या गरजेनुसार उपलब्ध असलेले प्लॅन्स पाहा.'
                : 'Explore available plans according to your needs.'}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">

            {loading ? (
              [1, 2, 3].map(number => (
                <div
                  key={number}
                  className="rounded-3xl bg-white dark:bg-slate-900 p-7 border border-slate-200 dark:border-slate-800 animate-pulse"
                >
                  <div className="h-6 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-10 w-28 bg-slate-200 dark:bg-slate-700 rounded mt-5" />
                  <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded mt-5" />
                  <div className="h-12 w-full bg-slate-200 dark:bg-slate-700 rounded-xl mt-8" />
                </div>
              ))
            ) : plans.length > 0 ? (
              plans.map((plan, index) => {
                const meals = includedMeals(plan.includedMeals);

                return (
                  <div
                    key={plan.id || index}
                    className={`relative bg-white dark:bg-slate-900 rounded-3xl p-7 border shadow-lg flex flex-col justify-between hover:-translate-y-2 transition-all ${
                      index === 0
                        ? 'border-red-600 ring-2 ring-red-600/20 shadow-red-900/10'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >

                    {index === 0 && (
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-red-700 to-red-500 text-white px-5 py-2 text-xs font-black shadow-lg flex items-center gap-2 whitespace-nowrap">
                        <Star className="w-4 h-4 fill-yellow-300 text-yellow-300" />
                        {isMarathi ? 'लोकप्रिय प्लॅन' : 'POPULAR PLAN'}
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mt-2">
                        <h3 className="text-xl font-black">
                          {plan.name}
                        </h3>

                        <Award className="w-6 h-6 text-amber-500" />
                      </div>

                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 min-h-[40px]">
                        {plan.description || ''}
                      </p>

                      <div className="mt-6 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-baseline gap-1">
                          <span className="text-4xl font-black text-red-700 dark:text-yellow-400">
                            ₹{Number(plan.price || 0).toFixed(0)}
                          </span>

                          <span className="text-xs font-semibold text-slate-500">
                            / {plan.durationDays} {isMarathi ? 'दिवस' : 'Days'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-6 space-y-4">
                        <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
                          {isMarathi ? 'प्लॅनमध्ये समाविष्ट' : 'PLAN INCLUDES'}
                        </p>

                        {meals.map((meal, mealIndex) => (
                          <div
                            key={`${meal}-${mealIndex}`}
                            className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-300"
                          >
                            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                            {getMealLabel(meal)}
                          </div>
                        ))}

                        <div className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
                          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                          {isMarathi
                            ? 'वैयक्तिक QR हजेरी'
                            : 'Personal QR Attendance'}
                        </div>
                      </div>
                    </div>

                    <Link
                      to="/register"
                      className={`mt-8 flex items-center justify-center gap-2 rounded-xl py-4 px-5 font-black text-sm transition-all ${
                        index === 0
                          ? 'bg-red-700 hover:bg-red-800 text-white shadow-lg'
                          : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-700 dark:hover:bg-slate-600'
                      }`}
                    >
                      {isMarathi ? 'प्लॅन निवडा' : 'Choose This Plan'}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                );
              })
            ) : (
              <div className="md:col-span-3 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10">
                <Utensils className="w-10 h-10 mx-auto text-slate-300" />

                <p className="font-bold mt-3">
                  {isMarathi
                    ? 'प्लॅन्स लवकरच उपलब्ध होतील.'
                    : 'Subscription plans will be available soon.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CONTACT CTA */}
      <section className="relative z-10 px-4 sm:px-6 py-10">
        <div className="max-w-6xl mx-auto relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#850719] via-[#c20c29] to-[#e42c35] border border-red-700 shadow-2xl">

          <div className="absolute -right-20 -top-20 w-72 h-72 border-[30px] border-white/5 rounded-full" />

          <div className="relative z-10 p-7 sm:p-12 flex flex-col lg:flex-row items-center justify-between gap-8">

            <div className="text-center lg:text-left text-white">
              <span className="inline-flex items-center gap-2 rounded-full bg-yellow-400 text-red-950 px-4 py-2 text-xs font-black">
                <Award className="w-4 h-4" />
                {isMarathi ? 'शाखा नं. १९ | बारामती' : 'BRANCH NO. 19 | BARAMATI'}
              </span>

              <h2 className="text-2xl sm:text-4xl font-black mt-5">
                {isMarathi
                  ? 'आजच डब्याची नोंदणी करा!'
                  : 'Start Your Homestyle Meal Journey!'}
              </h2>

              <p className="text-red-100 text-sm mt-3 max-w-xl">
                {isMarathi
                  ? 'अधिक माहितीसाठी आमच्याशी संपर्क साधा.'
                  : 'Contact us today to know more about our meal services.'}
              </p>

              <p className="mt-4 text-yellow-300 font-black text-lg">
                +91 92091 84035
              </p>
            </div>

            <div className="flex flex-col gap-3 w-full sm:w-auto shrink-0">

              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-red-950 font-black px-7 py-4 shadow-xl transition-all hover:-translate-y-1"
              >
                <PhoneCall className="w-5 h-5" />
                WhatsApp
                <ArrowRight className="w-4 h-4" />
              </a>

              <Link
                to="/register"
                className="flex items-center justify-center gap-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white font-bold px-7 py-4 transition-all"
              >
                {isMarathi ? 'नवीन नोंदणी' : 'Register Now'}
                <ArrowRight className="w-4 h-4" />
              </Link>

              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 text-white text-sm font-semibold hover:text-yellow-300 transition-colors"
              >
                <Instagram className="w-4 h-4" />
                Follow us on Instagram
              </a>
            </div>

          </div>
        </div>
      </section>

      {/* FOOTER BRAND SIGNATURE */}
      <section className="relative z-10 text-center px-4 pb-8">
        <div className="flex items-center justify-center gap-2 text-red-700 dark:text-yellow-400">
          <Utensils className="w-5 h-5" />
          <span className="font-black">
            {isMarathi
              ? 'बारामतीचा डबेवाला'
              : 'Baramaticha Dabewala'}
          </span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          {isMarathi
            ? 'शाखा नं. १९ | बारामती'
            : 'Branch No. 19 | Baramati'}
        </p>
      </section>

    </main>
  );
};

export default HomePage;
