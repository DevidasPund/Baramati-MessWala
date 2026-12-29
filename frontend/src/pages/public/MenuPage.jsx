import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Utensils, Clock, CheckCircle2, Star, Calendar, Sparkles } from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { MenuSkeleton, ErrorState } from '../../components/common/StatePrimitives';

export const MenuPage = () => {
  const { isMarathi } = useLanguage();
  const [activeTab, setActiveTab] = useState('ALL');
  const [todayMenu, setTodayMenu] = useState([]);
  const [weeklyMenu, setWeeklyMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const isMarathiRef = useRef(isMarathi);
  isMarathiRef.current = isMarathi;

  const fetchMenus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [todayRes, weeklyRes] = await Promise.all([
        api.get('/menu/today'),
        api.get('/menu/weekly'),
      ]);
      if (todayRes?.data?.menus) setTodayMenu(todayRes.data.menus);
      if (weeklyRes?.data?.menus) setWeeklyMenu(weeklyRes.data.menus);
    } catch (err) {
      setError(
        err?.message ||
          (isMarathiRef.current
            ? 'मेनू माहिती लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
            : 'Unable to load menu details. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMenus();
  }, [fetchMenus]);

  const filteredToday = todayMenu.filter((m) => activeTab === 'ALL' || m.mealType === activeTab);

  return (
    <div className="space-y-16 pb-20">
      {/* Header Banner */}
      <section className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
          <span className="text-xs font-bold text-emerald-300 uppercase tracking-widest bg-emerald-700/50 px-3.5 py-1 rounded-full">
            {isMarathi ? 'घरगुती महाराष्ट्रीयन स्वयंपाक' : 'Wholesome Maharashtrian Cooking'}
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
            {isMarathi ? 'दैनिक व साप्ताहिक जेवण मेनू' : 'Daily & Weekly Food Menu'}
          </h1>
          <p className="text-emerald-100 max-w-xl mx-auto text-sm sm:text-base">
            {isMarathi
              ? 'आजचे ताजे जेवण आणि बारामती मेसवाला येथील साप्ताहिक मेनू पहा.'
              : "Check today's freshly prepared meal items and plan your dining schedule at Baramati Messwala."}
          </p>
        </div>
      </section>

      {/* Today's Live Menu */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-8 border-b border-slate-200">
          <div>
            <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider">
              {isMarathi ? 'आजचे ताजे जेवण' : 'Served Fresh Today'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {isMarathi ? 'आजचा मेनू' : "Today's Meal Spread"}
            </h2>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl">
            {['ALL', 'BREAKFAST', 'LUNCH', 'DINNER'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                  activeTab === tab
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL'
                  ? (isMarathi ? 'सर्व जेवणे' : 'All Meals')
                  : tab === 'BREAKFAST'
                  ? (isMarathi ? 'नाश्ता' : 'Breakfast')
                  : tab === 'LUNCH'
                  ? (isMarathi ? 'दुपारचे जेवण' : 'Lunch')
                  : (isMarathi ? 'रात्रीचे जेवण' : 'Dinner')}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="mt-8">
            <MenuSkeleton />
          </div>
        ) : error && todayMenu.length === 0 && weeklyMenu.length === 0 ? (
          <div className="mt-8">
            <ErrorState
              title={isMarathi ? 'मेनू लोड होऊ शकला नाही' : 'Could not load menu'}
              description={error}
              onRetry={fetchMenus}
              retrying={loading}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 mt-8">
            {filteredToday.length > 0 ? (
              filteredToday.map((m) => (
                <div key={m.id} className="bg-white rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm border border-slate-200 flex flex-col justify-between hover:shadow-md transition-shadow">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                        m.mealType === 'BREAKFAST' ? 'bg-orange-100 text-orange-700' :
                        m.mealType === 'LUNCH' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {m.mealType === 'BREAKFAST' ? (isMarathi ? 'नाश्ता' : 'Breakfast') : m.mealType === 'LUNCH' ? (isMarathi ? 'दुपार' : 'Lunch') : (isMarathi ? 'रात्र' : 'Dinner')}
                      </span>
                      {m.isSpecial && (
                        <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-lg flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          {isMarathi ? 'विशेष' : 'Feast'}
                        </span>
                      )}
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mb-2">{m.title}</h3>
                    <p className="text-xs text-slate-500 leading-relaxed mb-6">{m.description}</p>

                    <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                        {isMarathi ? 'समाविष्ट पदार्थ:' : 'Dishes Included:'}
                      </div>
                      {Array.isArray(m.items) ? m.items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>{item}</span>
                        </div>
                      )) : (
                        <div className="text-xs text-slate-700">{m.items}</div>
                      )}
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Clock className="w-3.5 h-3.5 text-slate-600" />
                      {m.mealType === 'BREAKFAST' ? '07:30 – 10:00 AM' : m.mealType === 'LUNCH' ? '12:00 – 03:00 PM' : '07:30 – 10:30 PM'}
                    </span>
                    <span className="font-bold text-emerald-600">{isMarathi ? 'ताजे बनवलेले' : 'Freshly Cooked'}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-3 text-center py-16 bg-white rounded-2xl border border-dashed border-slate-200">
                <Utensils className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-600">
                  {isMarathi ? 'आज या वेळेसाठी मेनू उपलब्ध नाही.' : 'No menu items published for this filter today.'}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Weekly Menu Schedule Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-3xl p-4 sm:p-6 lg:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {isMarathi ? 'नियमित साप्ताहिक मेनू वेळापत्रक' : 'Standard Weekly Menu Rotation'}
              </h2>
              <p className="text-xs text-slate-500">
                {isMarathi
                  ? 'संतुलित, चविष्ट आणि वैविध्यपूर्ण साप्ताहिक मेस मेनू.'
                  : 'Our carefully balanced weekly menu ensures nutrition, variety, and taste.'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{isMarathi ? 'वार' : 'Day'}</th>
                  <th className="py-3 px-4">{isMarathi ? 'नाश्ता (०७:३० - १०:००)' : 'Breakfast (07:30 - 10:00)'}</th>
                  <th className="py-3 px-4">{isMarathi ? 'दुपारचे जेवण (१२:०० - १५:००)' : 'Lunch (12:00 - 15:00)'}</th>
                  <th className="py-3 px-4">{isMarathi ? 'रात्रीचे जेवण (१९:३० - २२:३०)' : 'Dinner (19:30 - 22:30)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'सोमवार' : 'Monday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'कांदा पोहे / मसाला चहा' : 'Kanda Poha / Masala Chai'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'छोले मसाला, आलू गोबी, चपाती, डाळ तडका, भात' : 'Chole Masala, Aloo Gobi, Chapati, Dal Tadka, Steamed Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'शेव भाजी, मेथी सुकी, फुलके, डाळ फ्राय, जिरा राईस' : 'Sev Bhaji, Methi Sukhi, Phulke, Dal Fry, Jeera Rice'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'मंगळवार' : 'Tuesday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'उपमा व खोबऱ्याची चटणी' : 'Upma with Coconut Chutney'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'पनीर बटर मसाला, भेंडी फ्राय, चपाती, मूग डाळ, भात' : 'Paneer Butter Masala, Bhendi Fry, Chapati, Moong Dal, Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'कढी पकोडा, बटाटा सुकी भाजी, चपाती, खिचडी' : 'Kadhi Pakoda, Batata Sukhi Bhaji, Chapati, Khichdi'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'बुधवार' : 'Wednesday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'मिसळ पाव (तरी व फरसाण)' : 'Misal Pav with Tarri & Farsan'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'मिक्स व्हेज कोल्हापुरी, डाळ मखनी, चपाती / भाकरी, जिरा राईस' : 'Mix Veg Kolhapuri, Dal Makhani, Chapati / Bhakri, Jeera Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'वांग्याचे भरीत, तवा रोटी, वरण भात, भाजलेला पापड' : 'Baingan Bharta, Tawa Roti, Varan Bhat, Roasted Papad'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'गुरुवार' : 'Thursday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'साबुदाणा खिचडी / दही' : 'Sabudana Khichdi / Curd'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'राजमा मसाला, दुधी कोफ्ता, चपाती, डाळ फ्राय, भात' : 'Rajma Masala, Lauki Kofta, Chapati, Dal Fry, Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'मटकी उसळ, चपाती, डाळ फ्राय, भात, ताक' : 'Matki Usal, Chapati, Dal Fry, Steamed Rice, Buttermilk'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'शुक्रवार' : 'Friday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'बटाटा पोहे / गरम चहा' : 'Batata Poha / Hot Tea'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'शाही पनीर, कोबी मटार, चपाती, डाळ तडका, भात' : 'Shahi Paneer, Cabbage Peas, Chapati, Dal Tadka, Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'शेवगा भाजी, फुलके, डाळ, भात' : 'Shevga Bhaji (Drumstick curry), Phulke, Dal, Rice'}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-emerald-700 bg-emerald-50/50">{isMarathi ? 'शनिवार' : 'Saturday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'इडली सांबार / खोबऱ्याची चटणी' : 'Idli Sambar / Coconut Chutney'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'चना मसाला, आलू पालक, चपाती, डाळ फ्राय, भात' : 'Chana Masala, Aloo Palak, Chapati, Dal Fry, Rice'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'पाव भाजी व मसाला भात / हलके रात्रीचे जेवण' : 'Pav Bhaji & Masala Rice / Light Dinner Thali'}</td>
                </tr>
                <tr className="bg-amber-50/60 font-semibold">
                  <td className="py-3 px-4 font-bold text-amber-800">{isMarathi ? 'रविवार' : 'Sunday'}</td>
                  <td className="py-3 px-4">{isMarathi ? 'मसाला डोसा / चहा' : 'Masala Dosa / Chai'}</td>
                  <td className="py-3 px-4 text-emerald-800 font-bold">
                    {isMarathi
                      ? '★ रविवार विशेष मेजवानी: पनीर टिक्का मसाला, व्हेज बिर्याणी, गुलाबजाम / जिलेबी'
                      : '★ Special Feast: Paneer Tikka Masala, Veg Biryani, Gulab Jamun / Jalebi'}
                  </td>
                  <td className="py-3 px-4">{isMarathi ? 'हलकी खिचडी, कढी, पापड, लोणचे' : 'Light Comfort Khichdi, Kadhi, Papad, Pickle'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
