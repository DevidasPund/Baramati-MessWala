import React from 'react';
import { Utensils, Award, ShieldCheck, Heart, Sparkles, Clock, Users, MapPin, ChefHat } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const AboutPage = () => {
  const { isMarathi } = useLanguage();
  return (
    <div className="space-y-20 pb-20">
      {/* Header Banner */}
      <section className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <span className="text-xs font-bold text-emerald-300 uppercase tracking-widest bg-emerald-700/50 px-3.5 py-1 rounded-full">
            {isMarathi ? 'आमची कथा व बांधिलकी' : 'Our Story & Commitment'}
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
            {isMarathi ? 'बारामती मेसवाला विषयी' : 'About Baramati Messwala'}
          </h1>
          <p className="text-emerald-100 max-w-2xl mx-auto text-base">
            {isMarathi
              ? 'बारामतीतील विद्यार्थी व नोकरदार वर्गाला पौष्टिक, स्वच्छ आणि अस्सल घरगुती महाराष्ट्रीयन जेवण देणारी विश्वसनीय मेस सेवा.'
              : 'Providing nutritious, hygienic, and authentic Maharashtrian meals to students and working professionals in Baramati.'}
          </p>
        </div>
      </section>

      {/* Main Story & Values */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <span className="text-xs font-extrabold text-emerald-600 uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
              {isMarathi ? 'आमच्या जेवणामागील आपुलकी' : 'The Heart Behind Our Food'}
            </span>
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              {isMarathi ? 'शुद्ध घरगुती जेवणाच्या ध्यासातून सुरुवात' : 'Started With A Passion For Pure Home-Cooked Food'}
            </h2>
            <p className="text-slate-600 leading-relaxed">
              {isMarathi
                ? 'उच्च शिक्षणासाठी बाहेरगावाहून येणाऱ्या हजारो विद्यार्थ्यांना परवडणाऱ्या दरात स्वच्छ, आरोग्यदायी आणि घरच्यासारखे जेवण मिळावे या उद्देशाने बारामती मेसवालाची स्थापना झाली.'
                : 'Baramati Messwala was established to solve a critical issue faced by thousands of students moving to Baramati for higher education: access to healthy, clean, homestyle food at an affordable cost.'}
            </p>
            <p className="text-slate-600 leading-relaxed">
              {isMarathi
                ? 'दररोज सकाळी स्थानिक शेतकऱ्यांकडून ताज्या भाज्या, शुद्ध शेंगदाणा तेल आणि घरगुती मसाले वापरून ताज्या गरम चपात्यांसह जेवण तयार केले जाते.'
                : 'We handpick fresh vegetables every morning from local farmers, use pure groundnut oil and homestyle spice blends, and serve soft hot chapatis.'}
            </p>
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-emerald-900">
                  {isMarathi ? 'आधुनिक डिजिटल प्रणाली (MessMate)' : 'Modern Digital Transformation'}
                </h4>
                <p className="text-xs text-emerald-700 mt-0.5">
                  {isMarathi
                    ? 'MessMate द्वारे स्वयंचलित QR हजेरी, पारदर्शक डिजिटल बिलिंग आणि अचूक नियोजन केले जाते.'
                    : 'Powered by MessMate, featuring automated QR attendance, transparent digital billing, and smart meal planning.'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <ChefHat className="w-8 h-8 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-lg">{isMarathi ? 'शुद्ध शाकाहारी स्वयंपाकघर' : 'Pure Veg Kitchen'}</h3>
              <p className="text-xs text-slate-500">
                {isMarathi ? 'दररोज बदलणारा वैविध्यपूर्ण शुद्ध शाकाहारी मेनू.' : '100% vegetarian culinary tradition with daily changing varieties.'}
              </p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <ShieldCheck className="w-8 h-8 text-teal-600" />
              <h3 className="font-bold text-slate-900 text-lg">{isMarathi ? 'सर्वोत्तम स्वच्छता' : '5-Star Hygiene'}</h3>
              <p className="text-xs text-slate-500">
                {isMarathi ? 'स्वच्छ स्टेनलेस स्टील भांडी आणि शुद्ध पिण्याचे पाणी.' : 'Sanitized stainless steel utensils, hairnets, and purified water.'}
              </p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <Heart className="w-8 h-8 text-rose-500" />
              <h3 className="font-bold text-slate-900 text-lg">{isMarathi ? 'विद्यार्थी-स्नेही सेवा' : 'Student Friendly'}</h3>
              <p className="text-xs text-slate-500">
                {isMarathi ? 'परीक्षा व सुट्टीच्या काळात लवचिक मील स्किप सुविधा.' : 'Flexible meal skip and extension rules for student schedules.'}
              </p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <Award className="w-8 h-8 text-amber-500" />
              <h3 className="font-bold text-slate-900 text-lg">{isMarathi ? 'रविवार विशेष मेजवानी' : 'Sunday Feast'}</h3>
              <p className="text-xs text-slate-500">
                {isMarathi ? 'दर रविवारी गुलाबजाम, जिलेबी किंवा खास गोड पदार्थ.' : 'Special sweet feasts every Sunday.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Routine & Kitchen Schedule */}
      <section className="bg-slate-100/70 py-16 border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl font-bold text-slate-900">
              {isMarathi ? 'आमचे दैनंदिन वेळापत्रक व दर्जा' : 'Our Daily Routine & Quality Standards'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {isMarathi ? 'वेळेचे काटेकोर पालन आणि सातत्यपूर्ण चव हेच आमचे वैशिष्ट्य.' : 'Consistency and punctuality are at the core of our service.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-white p-6 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm mb-2">
                <Clock className="w-4 h-4" />
                <span>{isMarathi ? '०६:०० AM – ताजी खरेदी व तयारी' : '06:00 AM – Sourcing & Prep'}</span>
              </div>
              <h3 className="font-bold text-slate-900 mb-2">{isMarathi ? 'ताज्या भाज्यांची निवड' : 'Fresh Procurement'}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isMarathi
                  ? 'सकाळच्या बाजारातून थेट ताज्या पालेभाज्या व फळभाज्या आणून स्वच्छ धुऊन वापरल्या जातात.'
                  : 'Fresh leafy greens, tomatoes, and vegetables arrive directly from the morning market and are washed thoroughly.'}
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm mb-2">
                <Clock className="w-4 h-4" />
                <span>{isMarathi ? '११:३० AM – दुपारचे जेवण तयारी' : '11:30 AM – Lunch Cooking'}</span>
              </div>
              <h3 className="font-bold text-slate-900 mb-2">{isMarathi ? 'अस्सल घरगुती चव' : 'Slow-Cooked Flavors'}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isMarathi
                  ? 'दुपारी १२:०० ते ३:०० या वेळेत गरम चपात्या, डाळ तडका व भाजी वाढली जाते.'
                  : 'Dal tadka is tempered fresh and warm chapatis are served as students arrive between 12:00 PM and 3:00 PM.'}
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm mb-2">
                <Clock className="w-4 h-4" />
                <span>{isMarathi ? '०७:०० PM – रात्रीचे जेवण' : '07:00 PM – Comfort Dinner'}</span>
              </div>
              <h3 className="font-bold text-slate-900 mb-2">{isMarathi ? 'हलके व पौष्टिक रात्रीचे जेवण' : 'Light & Wholesome Night Meal'}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isMarathi
                  ? 'रात्री ७:३० ते १०:३० दरम्यान पचायला हलकी भाजी, गरम पोळ्या व ताक दिले जाते.'
                  : 'Nutritious light curries paired with hot chapatis and cooling buttermilk.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
