import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Utensils, CheckCircle2, QrCode, ShieldCheck,
  ArrowRight, ChefHat, Calendar, PhoneCall,
  Instagram, LogIn, Clock, Sparkles, Heart,
  Leaf, Star, MapPin, Receipt, CreditCard,
  UserCheck, AlertCircle, Phone, MessageSquare,
  Smartphone, Download
} from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const WHATSAPP_URL =
  'https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%20नोंदणी%20करायची%20आहे.';

const INSTAGRAM_URL =
  'https://www.instagram.com/baramaticha_dabewala_mh16';

export const HomePage = () => {
  const { isMarathi } = useLanguage();
  const location = useLocation();

  const [todayMenu, setTodayMenu] = useState([]);
  const [plans, setPlans] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [serviceStatus, setServiceStatus] = useState('');

  // Handle smooth scroll for anchor links on mount or hash change
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      }
    }
  }, [location]);

  // Live service status using Indian Standard Time (IST)
  useEffect(() => {
    const updateServiceStatus = () => {
      const now = new Date();
      const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
      const istMinutes = (utcMinutes + 330) % 1440; // UTC + 5:30

      if (istMinutes >= 720 && istMinutes <= 900) {
        // 12:00 PM to 03:00 PM
        setServiceStatus(
          isMarathi ? 'दुपारची जेवण सेवा सुरू आहे (१२ ते ३)' : 'Lunch Service Active (12:00 PM – 3:00 PM)'
        );
      } else if (istMinutes >= 1170 && istMinutes <= 1350) {
        // 07:30 PM to 10:30 PM
        setServiceStatus(
          isMarathi ? 'रात्रीची जेवण सेवा सुरू आहे (७:३० ते १०:३०)' : 'Dinner Service Active (7:30 PM – 10:30 PM)'
        );
      } else if (istMinutes < 600) {
        // Before 10:00 AM
        setServiceStatus(
          isMarathi ? 'सकाळचा नाश्ता उपलब्ध आहे (०७:३० ते १०:००)' : 'Breakfast Available (7:30 AM – 10:00 AM)'
        );
      } else if (istMinutes < 720) {
        // 10:00 AM to 12:00 PM
        setServiceStatus(
          isMarathi ? 'पुढची सेवा: दुपारचे जेवण (दुपारी १२:००)' : 'Next Service: Lunch at 12:00 PM'
        );
      } else if (istMinutes > 900 && istMinutes < 1170) {
        // 03:00 PM to 07:30 PM
        setServiceStatus(
          isMarathi ? 'पुढची सेवा: रात्रीचे जेवण (संध्याकाळी ७:३०)' : 'Next Service: Dinner at 7:30 PM'
        );
      } else {
        // After 10:30 PM
        setServiceStatus(
          isMarathi ? 'आजची सेवा पूर्ण झाली • उद्या सकाळी पुन्हा भेटूया!' : 'Service Complete for Today • Resumes Tomorrow'
        );
      }
    };

    updateServiceStatus();
    const interval = setInterval(updateServiceStatus, 60000);
    return () => clearInterval(interval);
  }, [isMarathi]);

  // Fetch real menu, subscription plans, and public settings
  useEffect(() => {
    let isMounted = true;

    const fetchPublicData = async () => {
      try {
        const [menuRes, plansRes, settingsRes] = await Promise.allSettled([
          api.get('/menu/today'),
          api.get('/subscriptions/plans'),
          api.get('/settings/public')
        ]);

        if (!isMounted) return;

        // Process Today's Menu
        if (menuRes.status === 'fulfilled') {
          const mData = menuRes.value?.data?.data?.menus || menuRes.value?.data?.menus || [];
          setTodayMenu(Array.isArray(mData) ? mData : []);
        }

        // Process Subscription Plans
        if (plansRes.status === 'fulfilled') {
          const pData = plansRes.value?.data?.data?.plans || plansRes.value?.data?.plans || [];
          setPlans(Array.isArray(pData) ? pData : []);
        }

        // Process Public Settings
        if (settingsRes.status === 'fulfilled') {
          const sData = settingsRes.value?.data?.data?.settings || settingsRes.value?.data?.settings || null;
          setSettings(sData);
        }
      } catch (err) {
        console.warn('Error fetching homepage public data:', err);
      } finally {
        if (isMounted) {
          setLoadingMenu(false);
          setLoadingPlans(false);
        }
      }
    };

    fetchPublicData();
    return () => {
      isMounted = false;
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

  const lunchMenu = todayMenu.find((m) => m.mealType === 'LUNCH');
  const dinnerMenu = todayMenu.find((m) => m.mealType === 'DINNER');
  const breakfastMenu = todayMenu.find((m) => m.mealType === 'BREAKFAST');
  const specialMenu = todayMenu.find((m) => m.isSpecial || m.mealType === 'SPECIAL');

  const formatItemsString = (items, fallback) => {
    if (!items) return fallback;
    if (Array.isArray(items)) {
      return items.length ? items.join(', ') : fallback;
    }
    return String(items);
  };

  const getMealLabel = (meal) => {
    if (meal === 'LUNCH') return isMarathi ? 'दुपारचे जेवण' : 'Lunch';
    if (meal === 'DINNER') return isMarathi ? 'रात्रीचे जेवण' : 'Dinner';
    if (meal === 'BREAKFAST') return isMarathi ? 'सकाळचा नाश्ता' : 'Breakfast';
    return isMarathi ? 'विशेष जेवण' : 'Special Meal';
  };

  return (
    <main className="relative overflow-hidden bg-[#FFFDF9] dark:bg-[#120703] text-stone-900 dark:text-stone-100 font-sans">
      
      {/* Subtle warm decorative background blobs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-amber-200/20 dark:bg-amber-900/10 blur-3xl" />
        <div className="absolute top-[35%] -right-32 w-80 h-80 rounded-full bg-red-400/15 dark:bg-red-950/15 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-80 h-80 rounded-full bg-orange-300/15 dark:bg-orange-950/15 blur-3xl" />
      </div>

      {/* ========================================================
          1. HERO SECTION - Premium Baramaticha Dabewala Signboard
          ======================================================== */}
      <section className="relative px-3 sm:px-6 pt-4 sm:pt-8 pb-12 sm:pb-20">
        <div className="max-w-7xl mx-auto">
          <div className="relative overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] bg-gradient-to-br from-[#2B1208] via-[#4A1E0E] to-[#6A3216] shadow-2xl shadow-stone-950/40 border border-amber-900/40">
            
            {/* Traditional Indian motif & subtle circular borders */}
            <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full border-[30px] border-[#ffc933]/5 pointer-events-none" />
            <div className="absolute -left-20 -bottom-32 w-96 h-96 rounded-full border-[40px] border-[#d6112b]/10 pointer-events-none" />

            <div className="relative z-10 grid lg:grid-cols-12 items-center gap-6 sm:gap-8 px-4 py-6 sm:px-10 sm:py-14 lg:px-14 lg:py-16">
              
              {/* Left Column: Official Logo, Headline, Intro, CTAs */}
              <div className="lg:col-span-7 text-center lg:text-left">
                
                {/* Official Logo & Branch Header Pill */}
                <div className="flex justify-center lg:justify-start mb-6">
                  <div className="inline-flex items-center gap-3.5 bg-black/35 backdrop-blur-md border border-[#ffc933]/30 rounded-2xl px-4 py-2.5 shadow-lg">
                    <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                      <img
                        src="/images/baramati-logo.png"
                        alt="बारामतीचा डबेवाला अधिकृत लोगो"
                        className="w-12 h-12 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                          if (e.currentTarget.nextElementSibling) {
                            e.currentTarget.nextElementSibling.style.display = 'flex';
                          }
                        }}
                      />
                      <div
                        style={{ display: 'none' }}
                        className="w-12 h-12 rounded-xl bg-[#d6112b] border border-[#ffc933]/50 flex-col items-center justify-center text-white shadow-md shadow-red-950/30"
                      >
                        <span className="text-[9px] font-black tracking-tight text-[#ffc933] leading-none">शाखा १९</span>
                        <Utensils className="w-4 h-4 text-white mt-0.5" />
                      </div>
                    </div>
                    <div className="text-left">
                      <p className="font-black text-amber-100 text-sm sm:text-base leading-tight font-marathi">
                        बारामतीचा डबेवाला
                      </p>
                      <p className="text-[#ffc933] text-xs font-bold tracking-wider font-marathi">
                        शाखा नं. १९ • बारामती
                      </p>
                    </div>
                  </div>
                </div>

                {/* Marathi Brand Name & Main Headline */}
                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight tracking-tight text-white font-marathi">
                  {isMarathi ? 'बारामतीचा' : 'Baramaticha'}
                  <span className="block text-[#ffc933] drop-shadow-sm">
                    {isMarathi ? 'डबेवाला' : 'Dabewala'}
                  </span>
                </h1>

                {/* Tagline */}
                <p className="mt-3 text-lg sm:text-xl font-black text-amber-200 tracking-wide font-marathi">
                  "मोजकेच पण, चांगलं जेवण..."
                </p>

                {/* Short Business Introduction */}
                <p className="mt-4 max-w-xl mx-auto lg:mx-0 text-sm sm:text-base text-stone-200 leading-relaxed font-marathi">
                  {isMarathi
                    ? 'घरासारखी अस्सल चव, कडक स्वच्छता आणि वेळेवर गरमागरम डबा. विद्यार्थी, स्पर्धा परीक्षा अभ्यासक आणि नोकरदारांसाठी बारामतीतील विश्वासू मेस व टिफिन सेवा.'
                    : 'Homestyle taste, strict hygiene, and punctual piping-hot meal delivery. Trusted mess and tiffin service for students and professionals in Baramati.'}
                </p>

                {/* Real-time IST Service Status */}
                <div className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-black/40 border border-[#ffc933]/30 px-4 py-2.5 text-stone-200 text-xs sm:text-sm font-bold backdrop-blur-md">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <Clock className="w-4 h-4 text-[#ffc933] shrink-0" />
                  <span className="font-marathi">{serviceStatus}</span>
                </div>

                {/* Supporting Daily Fresh Note */}
                <p className="mt-3 text-xs text-amber-200/90 font-medium font-marathi">
                  {isMarathi
                    ? '✓ दररोज ताजे, घरगुती आणि सकस भोजन • वेळेवर घरपोच व काउंटर सेवा'
                    : '✓ Daily fresh, homestyle & wholesome meals • Punctual delivery & counter service'}
                </p>

                {/* Call-to-Action Buttons */}
                <div className="mt-7 flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start">
                  <a
                    href="#menu"
                    className="group inline-flex items-center justify-center gap-2 rounded-xl bg-[#ffc933] hover:bg-yellow-400 text-[#2B1208] font-black px-7 py-3.5 shadow-xl shadow-yellow-950/20 transition-all hover:-translate-y-0.5 font-marathi text-base cursor-pointer"
                  >
                    <span>{isMarathi ? 'आजचा मेनू पहा' : 'View Today’s Menu'}</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </a>

                  <Link
                    to="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-white font-bold px-7 py-3.5 backdrop-blur-md transition-all font-marathi text-base"
                  >
                    <LogIn className="w-4 h-4 text-[#ffc933]" />
                    <span>{isMarathi ? 'ग्राहक लॉगिन' : 'Customer Login'}</span>
                  </Link>
                </div>

                {/* Direct WhatsApp Contact Line */}
                <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-4 text-xs font-bold font-marathi text-stone-300">
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>{isMarathi ? 'डबा चौकशी व्हॉट्सअ‍ॅप: +91 92091 84035' : 'Inquire on WhatsApp: +91 92091 84035'}</span>
                  </a>
                  <span className="hidden sm:inline text-stone-500">•</span>
                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-pink-400 hover:text-pink-300 transition-colors"
                  >
                    <Instagram className="w-3.5 h-3.5" />
                    <span>@baramaticha_dabewala_mh16</span>
                  </a>
                </div>

              </div>

              {/* Right Column: High-Quality Indian Thali & Tiffin Composition */}
              <div className="lg:col-span-5 relative max-w-md mx-auto w-full">
                <div className="relative rounded-2xl sm:rounded-3xl border-2 border-[#ffc933]/30 bg-black/30 backdrop-blur-md p-3 sm:p-5 shadow-2xl">
                  
                  {/* Food visual container with Dabewala poster & traditional badges */}
                  <div className="relative overflow-hidden rounded-2xl shadow-inner group">
                    <img
                      src="/images/dabewala-poster.jpg"
                      alt="बारामतीचा डबेवाला टिफिन व मेस सेवा"
                      className="w-full h-56 sm:h-80 lg:h-96 object-cover object-top rounded-2xl group-hover:scale-102 transition-transform duration-500"
                    />

                    {/* Gradient overlay for readability */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 pointer-events-none" />

                    {/* Badge on food visual */}
                    <div className="absolute top-3 left-3 bg-[#d6112b] text-white text-xs font-black px-3 py-1.5 rounded-lg shadow-md border border-[#ffc933]/50 font-marathi">
                      शाखा नं. १९ • बारामती
                    </div>

                    <div className="absolute bottom-3 left-3 right-3 p-3 bg-black/60 backdrop-blur-md rounded-xl border border-white/10 text-white">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs text-amber-200 font-bold font-marathi">
                            घरपोच डबा व मेस सुविधा
                          </p>
                          <p className="text-sm font-black text-white font-marathi">
                            ताजे, रुचकर व वेळेवर
                          </p>
                        </div>
                        <div className="w-10 h-10 rounded-xl bg-[#ffc933] text-[#2B1208] flex items-center justify-center font-black">
                          <ChefHat className="w-6 h-6 text-[#2B1208]" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3 Core Quality Badges */}
                  <div className="grid grid-cols-3 gap-2 mt-3.5 text-center">
                    <div className="rounded-xl bg-white/10 backdrop-blur-xs p-2.5 border border-white/10">
                      <Leaf className="w-4 h-4 mx-auto text-emerald-400" />
                      <p className="mt-1 text-[11px] font-bold text-amber-100 font-marathi">
                        {isMarathi ? '१००% ताजे' : '100% Fresh'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/10 backdrop-blur-xs p-2.5 border border-white/10">
                      <Heart className="w-4 h-4 mx-auto text-red-400" />
                      <p className="mt-1 text-[11px] font-bold text-amber-100 font-marathi">
                        {isMarathi ? 'घरगुती चव' : 'Homestyle'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/10 backdrop-blur-xs p-2.5 border border-white/10">
                      <ShieldCheck className="w-4 h-4 mx-auto text-amber-400" />
                      <p className="mt-1 text-[11px] font-bold text-amber-100 font-marathi">
                        {isMarathi ? 'कडक स्वच्छता' : 'Hygienic'}
                      </p>
                    </div>
                  </div>

                </div>
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          2. OUR FOOD SECTION - Today's Real Menu from API
          ======================================================== */}
      <section id="menu" className="relative z-10 px-4 sm:px-6 py-12 bg-[#FAF6ED] dark:bg-[#1A0C06] border-y border-[#E8DFD0] dark:border-[#381E11]">
        <div className="max-w-7xl mx-auto">
          
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-black uppercase tracking-widest text-[#d6112b] dark:text-[#ffc933] font-marathi">
                {isMarathi ? 'आमचा मेनू' : 'OUR FOOD & DAILY MENU'}
              </span>
              <h2 className="text-2xl sm:text-4xl font-black mt-1 text-[#2B1208] dark:text-amber-100 font-marathi">
                {isMarathi ? 'आजचे ताजे व रुचकर भोजन' : "Today's Fresh Meals"}
              </h2>
              <p className="text-sm text-stone-600 dark:text-stone-300 mt-1 font-marathi">
                📅 {todayFormatted} • {isMarathi ? 'शाखा नं. १९, बारामती' : 'Branch No. 19, Baramati'}
              </p>
            </div>

            <Link
              to="/menu"
              className="inline-flex items-center gap-2 text-sm font-black text-[#d6112b] dark:text-[#ffc933] hover:underline font-marathi"
            >
              <span>{isMarathi ? 'आठवड्याचा संपूर्ण मेनू पहा' : 'View Full Weekly Menu'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* 4 Authentic Meal Category Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            
            {/* 1. Breakfast Card */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 text-[11px] font-black bg-amber-100 text-amber-900 rounded-md font-marathi">
                    सकाळचा नाश्ता
                  </span>
                  <span className="text-xs text-stone-500 font-bold">07:30 - 10:00 AM</span>
                </div>
                <h3 className="font-black text-lg text-stone-900 dark:text-white mt-3 font-marathi">
                  {breakfastMenu?.title || (isMarathi ? 'गरमागरम पौष्टिक नाश्ता' : 'Daily Fresh Breakfast')}
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 mt-2 leading-relaxed font-marathi">
                  {formatItemsString(
                    breakfastMenu?.items,
                    isMarathi ? 'कांदे पोहे, उपमा, शिरा, मिसळ पाव, गरमागरम चहा' : 'Poha, Upma, Sheera, Misal Pav, Hot Tea'
                  )}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-amber-700 dark:text-amber-400 font-marathi">
                ✓ दररोज ताजे व वाफाळलेले
              </div>
            </div>

            {/* 2. Lunch Card (From Database) */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl border-2 border-emerald-500/40 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between relative">
              <div className="absolute -top-3 right-4 px-2.5 py-0.5 bg-emerald-600 text-white text-[10px] font-black rounded-full font-marathi">
                {lunchMenu ? 'आजचा मेनू उपलब्ध' : 'नियमित थाळी'}
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 text-[11px] font-black bg-emerald-100 text-emerald-900 rounded-md font-marathi">
                    दुपारचे जेवण (Lunch)
                  </span>
                  <span className="text-xs text-stone-500 font-bold">12:00 - 03:00 PM</span>
                </div>
                <h3 className="font-black text-lg text-stone-900 dark:text-white mt-3 font-marathi">
                  {lunchMenu?.title || (isMarathi ? 'घरगुती दुपारची थाळी' : 'Homestyle Lunch Thali')}
                </h3>
                {loadingMenu ? (
                  <p className="text-xs text-stone-400 mt-2 font-marathi">मेनू माहिती लोड होत आहे...</p>
                ) : (
                  <p className="text-sm text-stone-700 dark:text-stone-200 mt-2 leading-relaxed font-semibold font-marathi">
                    {formatItemsString(
                      lunchMenu?.items,
                      isMarathi ? '४ चपात्या / ज्वारी भाकरी, सुकी भाजी, रस्सा भाजी, वरण, भात, कोशिंबीर' : '4 Chapatis / Bhakri, 2 Sabzis, Dal, Rice, Salad'
                    )}
                  </p>
                )}
                {lunchMenu?.specialNote && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5 font-bold font-marathi">
                    टीप: {lunchMenu.specialNote}
                  </p>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-emerald-700 dark:text-emerald-400 font-marathi">
                ✓ वेळेवर डबा व काउंटर सेवा
              </div>
            </div>

            {/* 3. Dinner Card (From Database) */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl border-2 border-amber-500/40 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between relative">
              <div className="absolute -top-3 right-4 px-2.5 py-0.5 bg-amber-600 text-white text-[10px] font-black rounded-full font-marathi">
                {dinnerMenu ? 'आजचा मेनू उपलब्ध' : 'नियमित थाळी'}
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 text-[11px] font-black bg-amber-100 text-amber-900 rounded-md font-marathi">
                    रात्रीचे जेवण (Dinner)
                  </span>
                  <span className="text-xs text-stone-500 font-bold">07:30 - 10:30 PM</span>
                </div>
                <h3 className="font-black text-lg text-stone-900 dark:text-white mt-3 font-marathi">
                  {dinnerMenu?.title || (isMarathi ? 'गरमागरम रात्रीचे जेवण' : 'Fresh Dinner Thali')}
                </h3>
                {loadingMenu ? (
                  <p className="text-xs text-stone-400 mt-2 font-marathi">मेनू माहिती लोड होत आहे...</p>
                ) : (
                  <p className="text-sm text-stone-700 dark:text-stone-200 mt-2 leading-relaxed font-semibold font-marathi">
                    {formatItemsString(
                      dinnerMenu?.items,
                      isMarathi ? 'गरम चपाती / भाकरी, स्पेशल भाजी, डाळ तडका, जिरा राईस, लोणचे' : 'Hot Chapati / Bhakri, Special Sabzi, Dal Tadka, Jeera Rice'
                    )}
                  </p>
                )}
                {dinnerMenu?.specialNote && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-1.5 font-bold font-marathi">
                    टीप: {dinnerMenu.specialNote}
                  </p>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-amber-700 dark:text-amber-400 font-marathi">
                ✓ रात्री १०:३० पर्यंत गरम उपलब्ध
              </div>
            </div>

            {/* 4. Special Items Card */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-red-200 dark:border-red-950 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 text-[11px] font-black bg-red-100 text-red-900 rounded-md font-marathi">
                    विशेष मेजवानी
                  </span>
                  <span className="text-xs text-stone-500 font-bold">रविवार / सण</span>
                </div>
                <h3 className="font-black text-lg text-stone-900 dark:text-white mt-3 font-marathi">
                  {specialMenu?.title || (isMarathi ? 'रविवार खास मेजवानी' : 'Sunday Feast Special')}
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-300 mt-2 leading-relaxed font-marathi">
                  {formatItemsString(
                    specialMenu?.items,
                    isMarathi ? 'स्पेशल गोड पदार्थ (गुलाब जामुन / श्रीखंड), पुरी, पनीर मसाला, पुलाव' : 'Sweet Dish (Gulab Jamun / Shrikhand), Puri, Paneer Masala, Pulao'
                  )}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-red-700 dark:text-red-400 font-marathi">
                ✓ आठवड्याची खास गोड मेजवानी
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ========================================================
          3. SUBSCRIPTION PLANS - Connected to Real Database API
          ======================================================== */}
      <section id="plans" className="relative z-10 px-4 sm:px-6 py-14">
        <div className="max-w-7xl mx-auto">
          
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-black uppercase tracking-widest text-[#d6112b] dark:text-[#ffc933] font-marathi">
              {isMarathi ? 'आमचे प्लॅन्स' : 'REAL SUBSCRIPTION PLANS'}
            </span>
            <h2 className="text-2xl sm:text-4xl font-black mt-2 text-[#2B1208] dark:text-amber-100 font-marathi">
              {isMarathi ? 'सभासद मेस व डबा योजना' : 'Choose Your Monthly Meal Plan'}
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 mt-2 font-marathi">
              {isMarathi
                ? 'विद्यार्थी व नोकरदारांसाठी सोयीस्कर, पारदर्शक आणि परवडणारे प्लॅन्स.'
                : 'Affordable, flexible and transparent meal plans for students and working professionals.'}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {loadingPlans ? (
              [1, 2, 3].map((n) => (
                <div key={n} className="rounded-3xl bg-white dark:bg-stone-900 p-5 sm:p-6 lg:p-7 border border-stone-200 dark:border-stone-800 animate-pulse">
                  <div className="h-6 w-32 bg-stone-200 dark:bg-stone-700 rounded" />
                  <div className="h-10 w-28 bg-stone-200 dark:bg-stone-700 rounded mt-5" />
                  <div className="h-4 w-full bg-stone-100 dark:bg-stone-800 rounded mt-5" />
                  <div className="h-12 w-full bg-stone-200 dark:bg-stone-700 rounded-xl mt-8" />
                </div>
              ))
            ) : plans.length > 0 ? (
              plans.map((plan, index) => {
                const meals = Array.isArray(plan.includedMeals) ? plan.includedMeals : [];
                const isFeatured = index === 0 || plan.code === 'M-BOTH';

                return (
                  <div
                    key={plan.id || index}
                    className={`relative bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 lg:p-7 border flex flex-col justify-between transition-all hover:-translate-y-1 ${
                      isFeatured
                        ? 'border-[#d6112b] ring-2 ring-red-600/20 shadow-xl shadow-red-950/10'
                        : 'border-stone-200 dark:border-stone-800 shadow-md'
                    }`}
                  >
                    {isFeatured && (
                      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-[#d6112b] text-white px-4 py-1 text-xs font-black shadow-md flex items-center gap-1.5 whitespace-nowrap font-marathi">
                        <Star className="w-3.5 h-3.5 fill-[#ffc933] text-[#ffc933]" />
                        <span>{isMarathi ? 'सर्वात लोकप्रिय प्लॅन' : 'MOST POPULAR'}</span>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mt-1">
                        <h3 className="text-xl font-black text-stone-900 dark:text-white font-marathi">
                          {plan.name}
                        </h3>
                      </div>

                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-2 min-h-[32px] font-marathi">
                        {plan.description || (isMarathi ? 'नियमित घरगुती जेवण सेवा' : 'Regular homestyle meal service')}
                      </p>

                      <div className="mt-5 pb-5 border-b border-stone-100 dark:border-stone-800">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl sm:text-4xl font-black text-[#d6112b] dark:text-[#ffc933]">
                            ₹{Number(plan.price || 0).toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs font-bold text-stone-500 font-marathi">
                            / {plan.durationDays} {isMarathi ? 'दिवस' : 'Days'}
                          </span>
                        </div>
                      </div>

                      {/* Plan Inclusions */}
                      <div className="mt-5 space-y-3 font-marathi">
                        <p className="text-[11px] font-black text-stone-400 uppercase tracking-wider">
                          {isMarathi ? 'प्लॅनमध्ये काय समाविष्ट आहे:' : 'PLAN INCLUDES:'}
                        </p>

                        {meals.map((meal, mIdx) => (
                          <div key={mIdx} className="flex items-center gap-2.5 text-sm font-semibold text-stone-700 dark:text-stone-300">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{getMealLabel(meal)}</span>
                          </div>
                        ))}

                        <div className="flex items-center gap-2.5 text-sm font-semibold text-stone-700 dark:text-stone-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{isMarathi ? 'वैयक्तिक QR हजेरी' : 'Personal QR Code Attendance'}</span>
                        </div>

                        <div className="flex items-center gap-2.5 text-sm font-semibold text-stone-700 dark:text-stone-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{isMarathi ? 'मील स्किप सुट्टी नोंद (कटऑफ वेळेनुसार)' : 'Meal Skip Request Feature'}</span>
                        </div>

                        <div className="flex items-center gap-2.5 text-sm font-semibold text-stone-700 dark:text-stone-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{isMarathi ? 'पारदर्शक ऑनलाईन बिल व पावती' : 'Digital Monthly Invoicing'}</span>
                        </div>
                      </div>
                    </div>

                    {/* CTA: Register / Login */}
                    <div className="mt-7 pt-4">
                      <Link
                        to="/register"
                        className={`w-full flex items-center justify-center gap-2 rounded-xl py-3.5 px-4 font-black text-sm transition-all font-marathi shadow-sm ${
                          isFeatured
                            ? 'bg-[#d6112b] hover:bg-[#b50e24] text-white shadow-red-900/20'
                            : 'bg-[#2B1208] hover:bg-[#3E1B0D] text-white'
                        }`}
                      >
                        <span>{isMarathi ? 'नोंदणी करा व प्लॅन निवडा' : 'Register for this Plan'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>

                  </div>
                );
              })
            ) : (
              <div className="md:col-span-3 text-center bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-10">
                <Utensils className="w-10 h-10 mx-auto text-stone-400" />
                <p className="font-bold text-stone-700 dark:text-stone-300 mt-3 font-marathi">
                  {isMarathi ? 'सध्या नवीन प्लॅन्स जोडण्याचे काम सुरू आहे. चौकशीसाठी व्हॉट्सअ‍ॅपवर संपर्क करा.' : 'Subscription plans are being updated. Inquire via WhatsApp.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ========================================================
          4. WHY CHOOSE US - Real Mess & Tiffin Services
          ======================================================== */}
      <section className="relative z-10 px-4 sm:px-6 py-14 bg-[#FAF6ED] dark:bg-[#1A0C06] border-y border-[#E8DFD0] dark:border-[#381E11]">
        <div className="max-w-7xl mx-auto">
          
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-black uppercase tracking-widest text-[#d6112b] dark:text-[#ffc933] font-marathi">
              {isMarathi ? 'आमची वैशिष्ट्ये' : 'WHY CHOOSE US'}
            </span>
            <h2 className="text-2xl sm:text-4xl font-black mt-2 text-[#2B1208] dark:text-amber-100 font-marathi">
              {isMarathi ? 'आम्हालाच का निवडावे?' : 'Taste, Punctuality & Modern Convenience'}
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 mt-2 font-marathi">
              {isMarathi
                ? 'पारंपरिक घरगुती चव आणि आधुनिक डिजिटल तंत्रज्ञानाचा सुंदर संगम.'
                : 'Traditional Maharashtrian taste paired with smart digital mess management.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            
            {/* 1. ताजे आणि घरगुती जेवण */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-red-100 dark:bg-red-950/50 flex items-center justify-center text-[#d6112b]">
                <ChefHat className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                ताजे आणि घरगुती जेवण
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                रोज ताजे किराणा साहित्य, दर्जेदार मसाले व शुद्ध वातावरणात बनवलेले पौष्टिक जेवण.
              </p>
            </div>

            {/* 2. नियमित भोजन व डबा सेवा */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-950/50 flex items-center justify-center text-amber-700">
                <Clock className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                नियमित भोजन सेवा
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                दुपार व रात्री ठरावीक वेळेत गरमागरम डबा पोहोचवणे आणि काउंटरवर तत्पर सेवा.
              </p>
            </div>

            {/* 3. QR आधारित उपस्थिती */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-700">
                <QrCode className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                QR आधारित उपस्थिती
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                संपर्कविरहित व सोपी व्यवस्था; वैयक्तिक QR स्कॅन करून त्वरित हजेरी नोंदवा.
              </p>
            </div>

            {/* 4. ऑनलाइन बिलिंग व पारदर्शकता */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-950/50 flex items-center justify-center text-blue-700">
                <Receipt className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                ऑनलाइन बिलिंग व पारदर्शकता
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                खाल्लेल्या जेवणाचा, घेतलेल्या सुट्ट्यांचा (Meal Skip) आणि बिलाचा संपूर्ण हिशोब थेट मोबाईलवर.
              </p>
            </div>

            {/* 5. डिजिटल पेमेंट सुविधा */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-950/50 flex items-center justify-center text-purple-700">
                <CreditCard className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                डिजिटल पेमेंट सुविधा
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                PhonePe, Google Pay, BHIM UPI आणि कॅश पेमेंटची पूर्ण सोय उपलब्ध.
              </p>
            </div>

            {/* 6. ग्राहक डॅशबोर्ड */}
            <div className="bg-white dark:bg-stone-900 rounded-2xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-teal-100 dark:bg-teal-950/50 flex items-center justify-center text-teal-700">
                <UserCheck className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-lg font-black text-stone-900 dark:text-white font-marathi">
                ग्राहक डॅशबोर्ड
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-marathi">
                सुट्टीची नोंद करणे (Meal Skip), खात्यातील शिल्लक पाहणे आणि अतिरिक्त जेवणाची विनंती एका क्लिकवर.
              </p>
            </div>

          </div>
        </div>
      </section>

      {/* ========================================================
          5. BUSINESS INFORMATION - Verified Contact Section
          ======================================================== */}
      <section className="relative z-10 px-4 sm:px-6 py-14">
        <div className="max-w-6xl mx-auto rounded-3xl bg-gradient-to-br from-[#2B1208] via-[#4A1E0E] to-[#6A3216] border border-amber-900/40 p-5 sm:p-8 lg:p-12 text-white shadow-2xl">
          <div className="grid md:grid-cols-2 gap-8 items-center">
            
            <div>
              <span className="px-3 py-1 bg-[#ffc933] text-[#2B1208] text-xs font-black rounded-md font-marathi uppercase">
                शाखा नं. १९ • बारामती
              </span>
              <h2 className="text-2xl sm:text-4xl font-black mt-3 font-marathi">
                {settings?.businessName || 'बारामतीचा डबेवाला'}
              </h2>
              <p className="text-amber-200 font-bold text-sm mt-1 font-marathi">
                "{settings?.tagline || 'मोजकेच पण, चांगलं जेवण...'}"
              </p>

              <div className="mt-6 space-y-3.5 text-sm font-marathi">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#ffc933] shrink-0 mt-0.5" />
                  <span className="text-stone-200 leading-relaxed">
                    {settings?.address || 'शाखा नं. १९, श्रीराम चौक, पाईपलाईन रोड, अहिल्यानगर / बारामती, महाराष्ट्र'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-[#ffc933] shrink-0" />
                  <a href={`tel:${settings?.phone || '+919209184035'}`} className="text-stone-200 hover:text-[#ffc933]">
                    {settings?.phone || '+91 92091 84035'}
                  </a>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#ffc933] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-stone-200">
                      नाश्ता: ०७:३० - १०:०० AM | दुपार: १२:०० - ०३:०० PM | रात्र: ०७:३० - १०:३० PM
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Direct Connect Actions */}
            <div className="bg-black/35 backdrop-blur-md rounded-2xl p-6 border border-white/10 flex flex-col gap-3.5">
              <h3 className="text-base font-black text-[#ffc933] font-marathi">
                डबा किंवा मेससाठी संपर्क करा:
              </h3>
              
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2.5 w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl font-marathi text-sm shadow-md transition-all"
              >
                <PhoneCall className="w-4 h-4" />
                <span>व्हॉट्सअ‍ॅपवर मेसेज करा (+91 9209184035)</span>
              </a>

              <Link
                to="/register"
                className="flex items-center justify-center gap-2.5 w-full py-3.5 bg-[#ffc933] hover:bg-yellow-400 text-[#2B1208] font-black rounded-xl font-marathi text-sm shadow-md transition-all"
              >
                <ArrowRight className="w-4 h-4" />
                <span>नवीन ग्राहकांसाठी ऑनलाईन नोंदणी</span>
              </Link>

              <Link
                to="/login"
                className="flex items-center justify-center gap-2.5 w-full py-3.5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl font-marathi text-sm border border-white/20 transition-all"
              >
                <LogIn className="w-4 h-4 text-[#ffc933]" />
                <span>विद्यमान ग्राहक लॉगिन करा</span>
              </Link>
            </div>

          </div>
        </div>
      </section>

      {/* ========================================================
          DOWNLOAD MESSMATE ANDROID APP SECTION
          ======================================================== */}
      <section id="download-app" className="relative z-10 px-4 sm:px-6 py-12 bg-[#FAF6ED]">
        <div className="max-w-5xl mx-auto rounded-3xl bg-white border border-[#EAE3D2] shadow-md p-6 sm:p-8">
          {(() => {
            const apkUrl = (import.meta.env.VITE_APK_DOWNLOAD_URL || '').trim();
            const isVerifiedHttpsUrl = apkUrl.startsWith('https://');
            const apkVersion = (import.meta.env.VITE_APK_VERSION || '1.0').trim();
            const apkSize = (import.meta.env.VITE_APK_SIZE || '').trim();

            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                <div className="md:col-span-2 space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F6F2] text-[#205D48] text-xs font-extrabold border border-[#CCE6D8]">
                    <Smartphone className="w-4 h-4" />
                    <span>Android App • v{apkVersion}{apkSize ? ` • ${apkSize}` : ''}</span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-black text-[#123F30] tracking-tight">
                    Download MessMate Android App
                  </h2>

                  <p className="text-sm text-stone-600 leading-relaxed">
                    Manage your meals, attendance, subscriptions and payments conveniently using the MessMate mobile application.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {isVerifiedHttpsUrl ? (
                      <a
                        href={apkUrl}
                        download
                        className="min-h-[48px] px-5 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-colors"
                      >
                        <Download className="w-4 h-4 text-[#FFC94A]" />
                        <span>Download MessMate App</span>
                      </a>
                    ) : (
                      <Link
                        to="/download"
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-2 transition-colors"
                      >
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Download MessMate App (APK Required First)</span>
                      </Link>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-4 space-y-1.5 text-xs text-stone-700">
                    <p className="font-extrabold text-[#123F30]">How to Install on Android:</p>
                    <ol className="list-decimal list-inside space-y-1 text-stone-600">
                      <li>Scan the download QR code or tap <strong>Download Android App</strong>.</li>
                      <li>Open the downloaded <code className="font-mono">.apk</code> file and allow browser install permission if prompted.</li>
                      <li>Tap <strong>Install</strong>, open MessMate, and log in with your mobile number and password.</li>
                    </ol>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-5 text-center space-y-2.5">
                  {isVerifiedHttpsUrl ? (
                    <>
                      <div className="bg-white p-3 rounded-2xl border border-[#EAE3D2] shadow-xs">
                        <QRCodeSVG value={apkUrl} size={168} level="H" includeMargin />
                      </div>
                      <p className="text-xs font-extrabold text-[#123F30]">
                        Scan to Download MessMate
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Direct HTTPS APK Download
                      </p>
                    </>
                  ) : (
                    <div className="py-6 px-3 space-y-2">
                      <QrCode className="w-12 h-12 text-[#205D48]/50 mx-auto" />
                      <p className="text-xs font-bold text-[#123F30]">
                        QR Code Ready After Signed APK Release
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Generated automatically once the verified HTTPS APK URL is published.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </section>

    </main>
  );
};

export default HomePage;
