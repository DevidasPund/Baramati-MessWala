import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Utensils, CheckCircle2, QrCode, ShieldCheck, Sparkles, 
  ArrowRight, Star, Clock, ChefHat, Calendar, Smartphone, 
  PhoneCall, Instagram, LogIn, Award, MapPin 
} from 'lucide-react';
import api from '../../services/api';

export const HomePage = () => {
  const [todayMenu, setTodayMenu] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [menuRes, plansRes] = await Promise.all([
          api.get('/menu/today'),
          api.get('/subscriptions/plans'),
        ]);
        if (menuRes?.data?.menus) setTodayMenu(menuRes.data.menus);
        if (plansRes?.data?.plans) setPlans(plansRes.data.plans.slice(0, 3));
      } catch (err) {
        console.error('Home page data error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  return (
    <div className="space-y-20 pb-20 dark:bg-slate-950 font-marathi transition-colors">
      {/* Hero Section with Poster Background & Signboard Red Box */}
      <section 
        className="relative overflow-hidden pt-10 pb-20 sm:pt-16 sm:pb-28 border-b border-slate-200 dark:border-slate-800 bg-slate-950 text-white"
        style={{
          backgroundImage: `linear-gradient(to bottom, rgba(15, 23, 42, 0.88), rgba(15, 23, 42, 0.94)), url('/images/dabewala-poster.jpg')`,
          backgroundPosition: 'center top',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          {/* Main Red Signboard Hero Box */}
          <div className="mx-auto max-w-4xl bg-signboard-red text-white rounded-3xl p-6 sm:p-10 md:p-12 shadow-2xl border-4 border-signboard-yellow text-center space-y-6 relative overflow-hidden">
            {/* Subtle corner badge for branch */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-signboard-yellow text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider shadow-md">
              <Award className="w-4 h-4 text-signboard-red fill-signboard-red" />
              <span>शाखा नं. १९ | बारामती</span>
            </div>

            {/* Main Brand Title */}
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-none drop-shadow-md">
              बारामतीचा डबेवाला
            </h1>

            {/* Signature Tagline */}
            <div className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-signboard-yellow tracking-wide drop-shadow">
              "मोजकेच पण, चांगलं जेवण..."
            </div>

            {/* Description */}
            <p className="text-base sm:text-lg text-red-50 max-w-2xl mx-auto font-medium leading-relaxed">
              घरपोच रुचकर डबा व स्वच्छ मेस व्यवस्था. विद्यार्थ्यांना व नोकरदारांना वेळेवर गरम जेवण, 
              स्मार्ट डिजिटल QR हजेरी आणि सुलभ मासिक बिलिंग!
            </p>

            {/* 3 Prominent Large-Target CTAs */}
            <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 max-w-2xl mx-auto">
              {/* WhatsApp Button */}
              <a
                href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%2Fमेससाठी%20नोंदणी%20करायची%20आहे."
                target="_blank"
                rel="noreferrer"
                className="min-h-[52px] px-6 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base rounded-2xl shadow-lg shadow-emerald-900/40 hover:shadow-xl transition-all flex items-center justify-center gap-2.5 group"
              >
                <PhoneCall className="w-5 h-5 group-hover:scale-110 transition-transform" />
                <span>व्हॉट्सअ‍ॅपवर नोंदवा</span>
              </a>

              {/* Instagram Button */}
              <a
                href="https://www.instagram.com/baramaticha_dabewala_mh16"
                target="_blank"
                rel="noreferrer"
                className="min-h-[52px] px-6 py-3.5 bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 hover:opacity-95 text-white font-bold text-base rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2.5 group"
              >
                <Instagram className="w-5 h-5 group-hover:scale-110 transition-transform" />
                <span>Instagram (@mh16)</span>
              </a>

              {/* Login Button */}
              <Link
                to="/login"
                className="min-h-[52px] px-6 py-3.5 bg-slate-900 hover:bg-slate-800 text-signboard-yellow hover:text-white font-black text-base rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2.5 border border-signboard-yellow/30"
              >
                <LogIn className="w-5 h-5" />
                <span>लॉगिन करा</span>
              </Link>
            </div>

            {/* Highlights row */}
            <div className="pt-6 border-t border-red-700/60 grid grid-cols-3 gap-2 sm:gap-4 text-center">
              <div>
                <div className="text-xl sm:text-2xl font-black text-signboard-yellow">१००% ताजे</div>
                <div className="text-[11px] sm:text-xs text-red-100">घरगुती मसाले व भाजी</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">वेळेवर डबा</div>
                <div className="text-[11px] sm:text-xs text-red-100">हॉस्टेल व रूमवर डिलिव्हरी</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-signboard-yellow">स्मार्ट QR</div>
                <div className="text-[11px] sm:text-xs text-red-100">कागदमुक्त हजेरी</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Services & Highlights Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-black text-signboard-red dark:text-signboard-yellow uppercase tracking-widest bg-red-50 dark:bg-red-950/40 px-3.5 py-1.5 rounded-full border border-red-200 dark:border-red-900/50">
            आमची वैशिष्ट्ये व सेवा
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            आरोग्यदायी व चवदार जेवणाची हमी
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-base">
            विद्या प्रतिष्ठान, ॲग्रिकल्चर कॉलेज, विद्यानगरी व बारामती परिसरातील सर्व विद्यार्थी व नोकरदारांसाठी खास सोय.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 hover:border-signboard-red transition-all space-y-3 group">
            <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/60 text-signboard-red flex items-center justify-center group-hover:bg-signboard-red group-hover:text-white transition-colors">
              <ChefHat className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">आईच्या हातची अस्सल चव</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              पारंपरिक महाराष्ट्रीयन चव, शुद्ध शेंगदाणा/सोयाबीन तेल व कृत्रिम रंगांशिवाय बनवलेले सात्त्विक जेवण.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 hover:border-signboard-red transition-all space-y-3 group">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">स्वच्छता व RO पाणी</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              दररोज सॅनिटाईझ केलेला किचन परिसर, स्टेनलेस स्टील थाळ्या आणि पिण्यासाठी १००% शुद्ध RO पाणी.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 hover:border-signboard-red transition-all space-y-3 group">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
              <QrCode className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">स्मार्ट QR हजेरी</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              कोणतीही वही किंवा कागद नको! तुमच्या मोबाईलवरील QR कोड फक्त १ सेकंदात स्कॅन करून जेवणाचा आनंद घ्या.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 hover:border-signboard-red transition-all space-y-3 group">
            <div className="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 flex items-center justify-center group-hover:bg-purple-600 group-hover:text-white transition-colors">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">सुट्टी (Leave) सूट</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              गावी जाताना ॲपमधून थेट सुट्टी नोंदवा; मंजूर सुट्टीचे पैसे मासिक बिलातून आपोआप वजा केले जातात.
            </p>
          </div>
        </div>
      </section>

      {/* Today's Food Menu Section (Live Data from DB + Skeletons) */}
      <section className="bg-slate-50 dark:bg-slate-900/50 py-16 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-black text-signboard-red uppercase tracking-widest">दैनिक स्वयंपाक वेळापत्रक</span>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">आजचा रुचकर मेनू</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">बारामतीचा डबेवाला स्वयंपाकघरात दररोज ताजे अन्न तयार होते.</p>
            </div>
            <Link
              to="/menu"
              className="inline-flex items-center gap-2 text-sm font-bold text-signboard-red hover:text-signboard-darkRed bg-white dark:bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm"
            >
              <span>संपूर्ण आठवड्याचा मेनू पहा</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {loading ? (
              // Loading Skeletons
              [1, 2, 3].map((n) => (
                <div key={n} className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-700 animate-pulse space-y-4">
                  <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-full" />
                  <div className="h-5 w-48 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="space-y-2 pt-2">
                    <div className="h-4 w-full bg-slate-100 dark:bg-slate-700/60 rounded" />
                    <div className="h-4 w-5/6 bg-slate-100 dark:bg-slate-700/60 rounded" />
                    <div className="h-4 w-4/6 bg-slate-100 dark:bg-slate-700/60 rounded" />
                  </div>
                  <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded pt-2" />
                </div>
              ))
            ) : todayMenu.length > 0 ? (
              todayMenu.map((m) => (
                <div key={m.id} className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-black uppercase ${
                        m.mealType === 'BREAKFAST' ? 'bg-orange-100 text-orange-800' :
                        m.mealType === 'LUNCH' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {m.mealType === 'BREAKFAST' ? 'सकाळचा नाश्ता' : m.mealType === 'LUNCH' ? 'दुपारचे जेवण' : 'रात्रीचे जेवण'}
                      </span>
                      {m.isSpecial && (
                        <span className="px-2.5 py-1 bg-amber-100 text-amber-900 text-xs font-bold rounded-md flex items-center gap-1">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          खास बेत
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{m.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{m.description}</p>
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                      {Array.isArray(m.items) ? m.items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>{item}</span>
                        </div>
                      )) : (
                        <div className="text-xs text-slate-700 dark:text-slate-300">{m.items}</div>
                      )}
                    </div>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {m.mealType === 'BREAKFAST' ? '07:30 - 10:00' : m.mealType === 'LUNCH' ? '12:00 - 15:00' : '19:30 - 22:30'}
                    </span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">गरमागरम व ताजे</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-3 text-center py-12 bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                <Utensils className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">आजचा मेनू शेफकडून अपडेट होत आहे!</p>
                <Link to="/menu" className="mt-3 inline-block text-xs font-bold text-signboard-red hover:underline">
                  आठवड्याचे मेनू वेळापत्रक पहा →
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Subscription Plans Section (Live Data + Skeletons) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-12">
          <span className="text-xs font-black text-signboard-red dark:text-signboard-yellow uppercase tracking-widest bg-red-50 dark:bg-red-950/40 px-3.5 py-1.5 rounded-full border border-red-200 dark:border-red-900/50">
            परवडणारे मासिक प्लॅन्स
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            विद्यार्थी व कर्मचाऱ्यांसाठी पारदर्शक दर
          </h2>
          <p className="text-slate-600 dark:text-slate-400 text-base">
            कोणतेही लपलेले शुल्क नाही. गरमागरम चपात्या, रविवारी गोड बेत आणि सोयीस्कर ऑनलाईन पेमेंट.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {loading ? (
            // Plan Skeletons
            [1, 2, 3].map((n) => (
              <div key={n} className="bg-white dark:bg-slate-800 rounded-3xl p-8 border border-slate-200 dark:border-slate-700 animate-pulse space-y-6">
                <div className="h-6 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-10 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="space-y-3">
                  <div className="h-4 w-full bg-slate-100 dark:bg-slate-700/60 rounded" />
                  <div className="h-4 w-5/6 bg-slate-100 dark:bg-slate-700/60 rounded" />
                  <div className="h-4 w-4/6 bg-slate-100 dark:bg-slate-700/60 rounded" />
                </div>
                <div className="h-12 w-full bg-slate-200 dark:bg-slate-700 rounded-xl" />
              </div>
            ))
          ) : (
            plans.map((p, index) => (
              <div
                key={p.id}
                className={`bg-white dark:bg-slate-800 rounded-3xl p-7 sm:p-8 border flex flex-col justify-between transition-all ${
                  index === 0
                    ? 'border-signboard-red shadow-xl shadow-red-900/10 ring-2 ring-signboard-red/30 relative'
                    : 'border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-md'
                }`}
              >
                {index === 0 && (
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-signboard-red text-signboard-yellow text-xs font-black uppercase tracking-wider px-4 py-1 rounded-full shadow-md">
                    सर्वात लोकप्रिय प्लॅन
                  </span>
                )}
                <div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">{p.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 mb-6 min-h-[32px]">{p.description}</p>
                  <div className="flex items-baseline gap-1 mb-6 pb-6 border-b border-slate-100 dark:border-slate-700">
                    <span className="text-4xl font-black text-slate-900 dark:text-white">₹{Number(p.price).toFixed(0)}</span>
                    <span className="text-sm font-bold text-slate-500 dark:text-slate-400">/ {p.durationDays} दिवस</span>
                  </div>

                  <div className="space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">समाविष्ट फायदे:</div>
                    {p.includedMeals.map((meal) => (
                      <div key={meal} className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span className="font-semibold">दररोज {meal === 'LUNCH' ? 'दुपारचे जेवण' : meal === 'DINNER' ? 'रात्रीचे जेवण' : 'नाश्ता'}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="font-medium">डिजिटल QR कोड व पर्सनल डॅशबोर्ड</span>
                    </div>
                    <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="font-medium">रविवारी खास गोड बेत (Sweet Feast)</span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-700">
                  <Link
                    to="/register"
                    className={`w-full py-3.5 text-center text-sm font-bold rounded-xl block transition-all min-h-[48px] flex items-center justify-center ${
                      index === 0
                        ? 'bg-signboard-red hover:bg-signboard-darkRed text-white shadow-md shadow-red-900/30'
                        : 'bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white'
                    }`}
                  >
                    प्लॅन निवडा / नोंदणी करा
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Customer Testimonials in Marathi */}
      <section className="bg-slate-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto space-y-2 mb-12">
            <span className="text-xs font-black text-signboard-yellow uppercase tracking-widest">विद्यार्थी व ग्राहकांचे अनुभव</span>
            <h2 className="text-3xl font-black tracking-tight">ग्राहकांचा विश्वास हीच आमची ताकद</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-800/80 p-6 rounded-2xl border border-slate-700 space-y-3">
              <div className="flex text-signboard-yellow">
                {'★'.repeat(5)}
              </div>
              <p className="text-sm text-slate-300 italic leading-relaxed">
                "हॉस्टेलवर राहताना घरच्या जेवणाची खूप आठवण यायची. 'बारामतीचा डबेवाला' मुळे गरमागरम चपात्या आणि घरगुती डाळ-भाताची सोय झाली. QR कोड स्कॅनिंग खूप फास्ट आहे!"
              </p>
              <div>
                <h4 className="text-sm font-bold text-white">अमित पाटील</h4>
                <p className="text-xs text-slate-400">विद्या प्रतिष्ठान अभियांत्रिकी कॉलेज</p>
              </div>
            </div>

            <div className="bg-slate-800/80 p-6 rounded-2xl border border-slate-700 space-y-3">
              <div className="flex text-signboard-yellow">
                {'★'.repeat(5)}
              </div>
              <p className="text-sm text-slate-300 italic leading-relaxed">
                "डबा वेळेवर रूमवर पोहोचतो. गावी जाताना ॲपवरून सुट्टी टाकली की बिलातून पैसे आपोआप कट होतात. खूप प्रामाणिक आणि पारदर्शक कारभार आहे."
              </p>
              <div>
                <h4 className="text-sm font-bold text-white">रोहित देशमुख</h4>
                <p className="text-xs text-slate-400">ॲग्रिकल्चर कॉलेज विद्यार्थी</p>
              </div>
            </div>

            <div className="bg-slate-800/80 p-6 rounded-2xl border border-slate-700 space-y-3">
              <div className="flex text-signboard-yellow">
                {'★'.repeat(5)}
              </div>
              <p className="text-sm text-slate-300 italic leading-relaxed">
                "स्वच्छता आणि चव दोन्ही नंबर १ आहेत. मेसची जागा अगदी स्वच्छ असते आणि पिण्याचे पाणी RO चे आहे. बारामतीमधील सर्वोत्तम डबेवाला!"
              </p>
              <div>
                <h4 className="text-sm font-bold text-white">प्रिया कुलकर्णी</h4>
                <p className="text-xs text-slate-400">विद्यानगरी, बारामती</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Direct Contact Callout */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-signboard-red rounded-3xl p-8 sm:p-12 text-white shadow-2xl border-2 border-signboard-yellow flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="space-y-3 text-center md:text-left">
            <span className="px-3.5 py-1 bg-signboard-yellow text-slate-950 font-black text-xs rounded-full uppercase">
              शाखा नं. १९ | बारामती
            </span>
            <h3 className="text-2xl sm:text-3xl font-black tracking-tight">आजच रुचकर घरगुती डब्याची नोंदणी करा!</h3>
            <p className="text-red-100 max-w-xl text-sm leading-relaxed">
              थेट व्हॉट्सअ‍ॅपवर संपर्क साधा किंवा ऑनलाईन नोंदणी करून तुमची मेस सुरू करा.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3.5 shrink-0 w-full sm:w-auto">
            <a
              href="https://wa.me/919209184035?text=नमस्कार%20बारामतीचा%20डबेवाला%2C%20मला%20डब्यासाठी%20नोंदणी%20करायची%20आहे."
              target="_blank"
              rel="noreferrer"
              className="min-h-[48px] px-6 py-3.5 bg-signboard-yellow text-slate-950 font-black rounded-xl shadow-lg hover:bg-yellow-400 transition-colors flex items-center justify-center gap-2 text-sm"
            >
              <PhoneCall className="w-4 h-4 text-slate-950" />
              <span>व्हॉट्सअ‍ॅप: +91 92091 84035</span>
            </a>
            <Link
              to="/register"
              className="min-h-[48px] px-6 py-3.5 bg-slate-950 hover:bg-slate-900 text-white font-bold rounded-xl border border-signboard-yellow/40 transition-colors flex items-center justify-center text-sm"
            >
              नवीन ग्राहक नोंदणी
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};