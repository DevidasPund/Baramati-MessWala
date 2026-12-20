import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, ArrowRight, HelpCircle, PhoneCall } from 'lucide-react';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { ListSkeleton, ErrorState, EmptyState } from '../../components/common/StatePrimitives';

export const SubscriptionPlansPage = () => {
  const { isMarathi } = useLanguage();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/subscriptions/plans');
      if (res?.data?.plans) setPlans(res.data.plans);
    } catch (err) {
      setError(
        err?.message ||
          (isMarathi
            ? 'सबस्क्रिप्शन योजना लोड करता आल्या नाहीत. कृपया पुन्हा प्रयत्न करा.'
            : 'Unable to load subscription plans. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  }, [isMarathi]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  return (
    <div className="space-y-16 pb-20">
      {/* Header Banner */}
      <section className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
          <span className="text-xs font-bold text-emerald-300 uppercase tracking-widest bg-emerald-700/50 px-3.5 py-1 rounded-full">
            {isMarathi ? 'पारदर्शक दर' : 'Transparent Pricing'}
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
            {isMarathi ? 'मेस सबस्क्रिप्शन योजना' : 'Mess Subscription Plans'}
          </h1>
          <p className="text-emerald-100 max-w-xl mx-auto text-sm sm:text-base">
            {isMarathi
              ? 'कोणतेही छुपे शुल्क नसलेल्या परवडणाऱ्या मासिक योजना.'
              : 'Affordable monthly packages with zero hidden charges.'}
          </p>
        </div>
      </section>

      {/* Plans Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {loading ? (
          <ListSkeleton rows={3} />
        ) : error && plans.length === 0 ? (
          <ErrorState
            title={isMarathi ? 'योजना लोड होऊ शकल्या नाहीत' : 'Could not load plans'}
            description={error}
            onRetry={fetchPlans}
            retrying={loading}
          />
        ) : plans.length === 0 ? (
          <EmptyState
            title={isMarathi ? 'सध्या कोणतीही योजना उपलब्ध नाही.' : 'No subscription plans available right now.'}
            actionLabel={isMarathi ? 'पुन्हा तपासा' : 'Refresh'}
            onAction={fetchPlans}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {plans.map((p, idx) => {
              const isPopular = p.code.includes('FULL') || idx === 0;
              return (
                <div
                  key={p.id}
                  className={`bg-white rounded-3xl p-5 sm:p-6 lg:p-8 border flex flex-col justify-between transition-all ${
                    isPopular
                      ? 'border-emerald-500 shadow-xl shadow-emerald-500/10 ring-2 ring-emerald-500/20 relative'
                      : 'border-slate-200 shadow-sm hover:shadow-md'
                  }`}
                >
                  {isPopular && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-xs font-black uppercase tracking-wider px-3.5 py-1 rounded-full">
                      {isMarathi ? 'लोकप्रिय' : 'Recommended'}
                    </span>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-md">
                        {p.planType} {isMarathi ? 'योजना' : 'Plan'}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        {p.durationDays} {isMarathi ? 'दिवस' : 'Days'}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-slate-900 mt-2">{p.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 mb-6 leading-relaxed">{p.description}</p>

                    <div className="flex items-baseline gap-1 mb-6 pb-6 border-b border-slate-100">
                      <span className="text-4xl font-extrabold text-slate-900">₹{Number(p.price).toFixed(0)}</span>
                      <span className="text-sm font-semibold text-slate-500">
                        / {p.durationDays} {isMarathi ? 'दिवस' : 'days'}
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        {isMarathi ? 'समाविष्ट जेवणे:' : 'Included Meals:'}
                      </div>
                      {p.includedMeals.map((meal) => (
                        <div key={meal} className="flex items-center gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800">
                            {isMarathi
                              ? meal === 'LUNCH' ? 'दुपारचे जेवण' : meal === 'DINNER' ? 'रात्रीचे जेवण' : 'नाश्ता'
                              : `Daily ${meal.charAt(0) + meal.slice(1).toLowerCase()}`}
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>{isMarathi ? 'वैयक्तिक डायनॅमिक QR कोड' : 'Personal Dynamic QR Code'}</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>{isMarathi ? 'रविवार विशेष गोड मेजवानी' : 'Sunday Special Sweet Feast'}</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>{isMarathi ? 'मील स्किप व वैधता वाढ सुविधा' : 'Meal Skip & Extension Support'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col gap-3">
                    <Link
                      to={`/register?planId=${p.id}`}
                      className={`w-full py-3.5 text-center text-sm font-bold rounded-xl transition-all ${
                        isPopular
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/30'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {isMarathi ? 'नोंदणी करा' : 'Subscribe & Join'}
                    </Link>
                    <a
                      href={`https://wa.me/919209184035?text=नमस्कार%20बारामती%20मेसवाला%2C%20मला%20${encodeURIComponent(p.name)}%20प्लॅनबद्दल%20माहिती%20हवी%20आहे.`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 text-center text-xs font-bold rounded-xl text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition-colors border border-emerald-300 flex items-center justify-center gap-1.5 font-marathi min-h-[44px]"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{isMarathi ? 'व्हॉट्सअ‍ॅपवर माहिती मिळवा' : 'Enquire on WhatsApp'}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* FAQ Section */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-slate-100/70 rounded-3xl p-5 sm:p-6 lg:p-8 border border-slate-200 space-y-6">
          <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
            <HelpCircle className="w-4 h-4" />
            <span>{isMarathi ? 'वारंवार विचारले जाणारे प्रश्न (FAQ)' : 'Frequently Asked Questions'}</span>
          </div>

          <div className="space-y-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">
                {isMarathi
                  ? 'सुट्टीत गावी जाताना मी माझे सबस्क्रिप्शन तात्पुरते थांबवू शकतो का?'
                  : 'Can I pause my subscription when going home for holidays?'}
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {isMarathi
                  ? 'होय! तुमच्या MessMate ग्राहक डॅशबोर्डवरून तुम्ही सबस्क्रिप्शन स्किप किंवा मुदतवाढीची विनंती करू शकता. पात्र दिवसांची मुदत तुमच्या प्लॅनमध्ये वाढवली जाते.'
                  : 'Yes! Through your MessMate customer dashboard, you can request a subscription pause. The paused days are added to your plan expiry so you never lose your hard-earned money.'}
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">
                {isMarathi
                  ? 'मी पाहुण्यांना किंवा मित्रांना जेवणासाठी आणू शकतो का?'
                  : 'Can I bring a guest or friend for a meal?'}
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {isMarathi
                  ? 'नक्कीच! तुम्ही तुमच्या डॅशबोर्डवरून माफक दरात (₹110) अतिरिक्त गेस्ट मील बुक करू शकता.'
                  : 'Absolutely. You can book an extra guest meal directly through your customer dashboard at a nominal price (₹110), which gets added to your monthly bill or paid on spot.'}
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">
                {isMarathi ? 'कोणकोणत्या पेमेंट पद्धती उपलब्ध आहेत?' : 'What payment methods are supported?'}
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {isMarathi
                  ? 'आम्ही आमच्या अधिकृत UPI QR कोडद्वारे सर्व UPI अॅप्स (PhonePe, Google Pay, Paytm, BHIM) तसेच काऊंटरवरील रोख पेमेंट स्वीकारतो.'
                  : 'We support all UPI payment apps (PhonePe, Google Pay, Paytm, BHIM) via our official dynamic QR code, as well as cash payments at our counter.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
