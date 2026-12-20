import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Receipt,
  Utensils,
  CreditCard,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { DashboardSkeleton, ErrorState } from '../../components/common/StatePrimitives';
import { PullToRefresh, LastUpdatedBar } from '../../components/common/PullToRefresh';
import { formatDateDDMMYYYY, getTodayISTInputValue } from '../../utils/date';
import {
  classifySubscriptionState,
  selectCurrentValidSubscription,
  selectUpcomingSubscription,
} from '../../utils/subscriptionValidity';
import { OneTapMealSkipCard } from '../../components/customer/OneTapMealSkipCard';
import { useLanguage } from '../../context/LanguageContext';

const SUBSCRIPTION_BADGE_MAP = {
  ACTIVE: {
    labelMr: 'सक्रिय सबस्क्रिप्शन',
    labelEn: 'Active Subscription',
    className: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30',
    Icon: CheckCircle2,
  },
  UPCOMING: {
    labelMr: 'येणारे सबस्क्रिप्शन (Upcoming)',
    labelEn: 'Upcoming Subscription',
    className: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
    Icon: Clock,
  },
  PENDING: {
    labelMr: 'मंजुरीच्या प्रतीक्षेत (Pending)',
    labelEn: 'Pending Approval',
    className: 'bg-sky-500/20 text-sky-200 border-sky-400/30',
    Icon: Clock,
  },
  PAUSED: {
    labelMr: 'तात्पुरते थांबवलेले (Paused)',
    labelEn: 'Paused',
    className: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
    Icon: AlertTriangle,
  },
  EXPIRED: {
    labelMr: 'मुदत संपलेले (Expired)',
    labelEn: 'Expired',
    className: 'bg-rose-500/20 text-rose-200 border-rose-400/30',
    Icon: AlertTriangle,
  },
  CANCELLED: {
    labelMr: 'रद्द केलेले (Cancelled)',
    labelEn: 'Cancelled',
    className: 'bg-rose-500/20 text-rose-200 border-rose-400/30',
    Icon: AlertTriangle,
  },
};

export const CustomerSubscriptionPage = () => {
  const { user } = useAuth();
  const { isMarathi } = useLanguage();
  const [subscription, setSubscription] = useState(null);
  const [upcomingSubscription, setUpcomingSubscription] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const customer = user?.customer;

  const fetchSubData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const [custRes, plansRes] = await Promise.allSettled([
        customer?.id ? api.get(`/customers/${customer.id}`) : api.get('/customers/me/dashboard'),
        api.get('/subscriptions/plans'),
      ]);

      if (custRes.status === 'fulfilled' && custRes.value?.data) {
        const custObj = custRes.value.data.customer;
        const subsList = Array.isArray(custObj?.subscriptions)
          ? custObj.subscriptions
          : custObj?.subscription
          ? [custObj.subscription]
          : [];
        const todayIST = getTodayISTInputValue();
        const validSub = selectCurrentValidSubscription(subsList, todayIST);
        const upcomingSub = selectUpcomingSubscription(subsList, todayIST);

        setSubscription(validSub || upcomingSub || subsList[0] || null);
        setUpcomingSubscription(validSub && upcomingSub ? upcomingSub : null);
      } else if (custRes.status === 'rejected') {
        const errMsg =
          custRes.reason?.message ||
          (isMarathi
            ? 'सबस्क्रिप्शन माहिती लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
            : 'Unable to load your subscription details. Please try again.');
        setError(errMsg);
      }
      if (plansRes.status === 'fulfilled' && plansRes.value?.data?.plans) {
        setPlans(plansRes.value.data.plans);
      }
      if (custRes.status === 'fulfilled') {
        setLastUpdated(new Date());
      }
    } catch (err) {
      setError(
        err?.message ||
          (isMarathi
            ? 'सबस्क्रिप्शन माहिती लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
            : 'Unable to load your subscription details. Please try again.')
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [customer?.id, isMarathi]);

  useEffect(() => {
    fetchSubData();
  }, [fetchSubData]);

  const calculateDaysLeft = (endDate) => {
    if (!endDate) return 0;
    const end = new Date(endDate);
    const now = new Date();
    const diffTime = end - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  const effectiveState = subscription ? classifySubscriptionState(subscription) : 'NONE';
  const badgeConfig = SUBSCRIPTION_BADGE_MAP[effectiveState] || SUBSCRIPTION_BADGE_MAP.EXPIRED;
  const BadgeIcon = badgeConfig.Icon;
  const daysLeft = subscription && effectiveState === 'ACTIVE' ? calculateDaysLeft(subscription.endDate) : 0;

  return (
    <PullToRefresh onRefresh={() => fetchSubData(true)} refreshing={refreshing}>
      <div className="max-w-4xl mx-auto space-y-6">
        {lastUpdated && (
          <LastUpdatedBar
            lastUpdated={lastUpdated}
            onRefresh={() => fetchSubData(true)}
            refreshing={refreshing}
          />
        )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-indigo-600" />
            <span>{isMarathi ? 'माझे मेस सबस्क्रिप्शन' : 'My Mess Subscription'}</span>
          </h1>
          <p className="text-xs text-slate-600 font-medium">
            {isMarathi
              ? 'आपल्या चालू मेस योजनेचा तपशील, समाप्ती तारीख आणि नूतनीकरण'
              : 'Details, expiry date, and renewal of your active mess plan'}
          </p>
        </div>

        <Link
          to="/customer/bills"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
        >
          <CreditCard className="w-4 h-4" />
          <span>{isMarathi ? 'योजना नूतनीकरण / पेमेंट' : 'Renew Plan / Pay'}</span>
        </Link>
      </div>

      {loading ? (
        <DashboardSkeleton variant="customer" />
      ) : error && !subscription ? (
        <ErrorState
          title={isMarathi ? 'सबस्क्रिप्शन लोड होऊ शकले नाही' : 'Could not load subscription'}
          description={error}
          onRetry={() => fetchSubData(false)}
          retrying={loading}
        />
      ) : subscription ? (
        <div className="space-y-6">
          {/* Active Plan Card */}
          <div className="bg-gradient-to-br from-indigo-900 via-blue-900 to-slate-900 text-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 shadow-xl relative overflow-hidden">
            <div className="absolute right-0 top-0 translate-x-10 -translate-y-10 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-white/10 relative z-10">
              <div>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 border rounded-full text-[11px] font-bold tracking-wide uppercase mb-3 ${badgeConfig.className}`}>
                  <BadgeIcon className="w-3.5 h-3.5" />
                  {isMarathi ? badgeConfig.labelMr : badgeConfig.labelEn}
                </span>
                <h2 className="text-2xl font-black tracking-tight text-white">
                  {subscription?.plan?.name || (isMarathi ? 'मासिक संपूर्ण मेस योजना' : 'Monthly Full Mess Plan')}
                </h2>
                <p className="text-xs text-blue-200 mt-1">
                  {isMarathi ? 'बारामती मेसवाला • ग्राहक कोड:' : 'Baramati Messwala • Customer Code:'}{' '}
                  <span className="font-mono font-bold text-white">{customer?.customerCode}</span>
                </p>
              </div>

              <div className="text-left sm:text-right">
                <div className="text-xs text-blue-200 font-medium">
                  {isMarathi ? 'मासिक शुल्क' : 'Monthly Fee'}
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white">
                  ₹{Number(subscription?.plan?.price ?? subscription?.amount ?? 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* Dates & Validity Highlights */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-6 relative z-10 text-xs mobile-cards-scroll mobile-cards-scroll-compact">
              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                <div className="text-blue-200 text-[11px] flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-300" />
                  {isMarathi ? 'सुरुवात तारीख' : 'Start Date'}
                </div>
                <div className="font-bold text-white">
                  {subscription?.startDate ? formatDateDDMMYYYY(subscription.startDate) : (isMarathi ? 'सक्रिय' : 'Active')}
                </div>
              </div>

              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                <div className="text-blue-200 text-[11px] flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-amber-300" />
                  {isMarathi ? 'समाप्ती तारीख' : 'End Date'}
                </div>
                <div className="font-bold text-white">
                  {subscription?.endDate ? formatDateDDMMYYYY(subscription.endDate) : (isMarathi ? 'लागू नाही' : 'N/A')}
                </div>
              </div>

              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                <div className="text-blue-200 text-[11px] flex items-center gap-1 mb-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-300" />
                  {isMarathi ? 'शिल्लक दिवस' : 'Days Left'}
                </div>
                <div className="font-bold text-emerald-300 text-sm">
                  {isMarathi ? `${daysLeft} दिवस शिल्लक` : `${daysLeft} days left`}
                </div>
              </div>

              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                <div className="text-blue-200 text-[11px] flex items-center gap-1 mb-1">
                  <Utensils className="w-3.5 h-3.5 text-purple-300" />
                  {isMarathi ? 'जेवणाचा प्रकार' : 'Meal Type'}
                </div>
                <div className="font-bold text-white">
                  {subscription?.plan?.includedMeals?.length === 1
                    ? (isMarathi ? '१ वेळचे जेवण (दुपार)' : '1 Meal (Lunch)')
                    : (isMarathi ? '२ वेळचे जेवण (दुपार + रात्र)' : '2 Meals (Lunch + Dinner)')}
                </div>
              </div>
            </div>
          </div>

          {/* Upcoming Scheduled Renewal Notice */}
          {upcomingSubscription && (
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-start gap-3">
              <Clock className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-emerald-900">
                  {isMarathi ? 'पुढील नूतनीकरण योजना रांगेत आहे (Upcoming Renewal)' : 'Upcoming Renewal Scheduled'}
                </div>
                <p className="text-emerald-800 mt-0.5">
                  {upcomingSubscription?.plan?.name || (isMarathi ? 'मेस योजना' : 'Mess Plan')} •{' '}
                  {formatDateDDMMYYYY(upcomingSubscription.startDate)} {isMarathi ? 'ते' : 'to'}{' '}
                  {formatDateDDMMYYYY(upcomingSubscription.endDate)}{isMarathi ? ' या कालावधीत सुरू होईल.' : '.'}
                </p>
              </div>
            </div>
          )}

          {/* Quick Notice if Expiring Soon */}
          {effectiveState === 'ACTIVE' && daysLeft <= 5 && !upcomingSubscription && (
            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-amber-900">
                  {isMarathi ? 'आपले सबस्क्रिप्शन लवकरच संपणार आहे!' : 'Your subscription is expiring soon!'}
                </div>
                <p className="text-amber-700 mt-0.5">
                  {isMarathi
                    ? 'अखंड मेस सेवेसाठी कृपया पुढील महिन्याचे शुल्क PhonePe / UPI द्वारे जमा करून नूतनीकरण करा.'
                    : 'For uninterrupted mess service, please pay next month’s fee via PhonePe / UPI to renew.'}
                </p>
                <Link
                  to="/customer/bills"
                  className="inline-flex items-center gap-1 mt-2 text-indigo-700 font-bold hover:underline"
                >
                  <span>{isMarathi ? 'आताच बिल भरा' : 'Pay Bill Now'}</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          )}

          {/* One-Tap Meal Skip Card */}
          <OneTapMealSkipCard onUpdated={fetchSubData} />

          {/* Timings & Rules Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xs space-y-3 sm:space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                <span>{isMarathi ? 'मेस जेवणाच्या वेळा' : 'Mess Meal Timings'}</span>
              </h3>
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="font-bold text-slate-700">{isMarathi ? 'सकाळचा नाश्ता:' : 'Breakfast:'}</span>
                  <span className="font-semibold text-slate-600">{isMarathi ? 'सकाळी ८:०० ते १०:००' : '8:00 AM – 10:00 AM'}</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="font-bold text-slate-700">{isMarathi ? 'दुपारचे जेवण:' : 'Lunch:'}</span>
                  <span className="font-semibold text-slate-600">{isMarathi ? 'दुपारी १२:०० ते ०३:००' : '12:00 PM – 3:00 PM'}</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="font-bold text-slate-700">{isMarathi ? 'रात्रीचे जेवण:' : 'Dinner:'}</span>
                  <span className="font-semibold text-slate-600">{isMarathi ? 'संध्याकाळी ०७:३० ते १०:३०' : '7:30 PM – 10:30 PM'}</span>
                </div>
              </div>
            </div>

            <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xs space-y-3 sm:space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{isMarathi ? 'नियम व सुट्टी धोरण' : 'Rules & Leave Policy'}</span>
              </h3>
              <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {isMarathi ? (
                  <>
                    <p>• जेवणापूर्वी स्वतःचा वैयक्तिक QR कोड काऊंटरवर स्कॅन करणे अनिवार्य आहे.</p>
                    <p>• आजचे जेवण स्किप करण्यासाठी ठरलेल्या कटऑफ वेळेपूर्वी (दुपार १०:०० वा. / रात्र ५:०० वा. IST) वन-टॅप स्किप उपलब्ध आहे.</p>
                    <p>• पुढील तारखेचे जेवण स्किप करण्यासाठी किमान २४ तास आधी विनंती पाठवणे आवश्यक असून, ती ॲडमिन मंजुरीनंतर लागू होते.</p>
                    <p>• १-वेळच्या प्लॅनसाठी १ पात्र स्किप = +१ दिवस मुदतवाढ; २-वेळच्या प्लॅनसाठी एकाच दिवशी दुपार व रात्र दोन्ही स्किप केल्यास +१ दिवस मुदतवाढ (महिन्यात कमाल ४ दिवस; बिल सवलत लागू नाही).</p>
                    <p>• इतर कोणत्याही मदतीसाठी संपर्क साधा: <span className="font-bold text-slate-900">९२०९१ ८४०३५</span>.</p>
                  </>
                ) : (
                  <>
                    <p>• Scanning your personal QR code at the counter before each meal is mandatory.</p>
                    <p>• One-tap skip for today’s meal is available before the cutoff time (Lunch 10:00 AM / Dinner 5:00 PM IST).</p>
                    <p>• Future-date meal skips require a request at least 24 hours in advance and apply after admin approval.</p>
                    <p>• 1-meal plan: 1 eligible skip = +1 day extension; 2-meal plan: skipping both lunch and dinner on the same day = +1 day extension (max 4 days/month; no bill discount).</p>
                    <p>• For any assistance, contact: <span className="font-bold text-slate-900">92091 84035</span>.</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-4">
          <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
            <Sparkles className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            {isMarathi ? 'कोणतेही सक्रिय सबस्क्रिप्शन आढळले नाही' : 'No Active Subscription Found'}
          </h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {isMarathi
              ? 'आपल्या खात्यावर सध्या चालू मेस योजना सुरू नाही. बारामती मेसवालाच्या स्वादिष्ट घरगुती भोजनाचा लाभ घेण्यासाठी नवीन योजना निवडा.'
              : 'Your account currently has no active mess plan. Choose a plan to enjoy delicious home-style meals from Baramati Messwala.'}
          </p>
          <Link
            to="/customer/bills"
            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs"
          >
            <span>{isMarathi ? 'नवीन योजना सक्रिय करा' : 'Activate New Plan'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Available Monthly Plans (Strictly 2 Canonical Plans from API) */}
      {plans.length > 0 && (
        <div className="space-y-3 pt-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#24352D]">
              {isMarathi ? 'उपलब्ध मासिक मेस योजना (Available Plans)' : 'Available Monthly Mess Plans'}
            </h2>
            <p className="text-xs text-slate-600 font-medium">
              {isMarathi ? 'बारामती मेसवाला • ३० दिवसांची मासिक वैधता' : 'Baramati Messwala • 30-day monthly validity'}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plans.slice(0, 2).map((plan) => (
              <div
                key={plan.id}
                className="bg-white rounded-2xl sm:rounded-3xl p-5 border border-slate-200 shadow-2xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-[#205D48] border border-[#EAE3D2] text-[11px] font-bold">
                      {plan.includedMeals?.length || 1} {isMarathi ? 'वेळ / दिवस' : 'meal(s) / day'}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-600">
                      {plan.durationDays || 30} {isMarathi ? 'दिवस' : 'days'}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#24352D]">{plan.name}</h3>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-black text-[#205D48]">
                      ₹{Number(plan.price).toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-slate-600 font-semibold">{isMarathi ? '/ महिना' : '/ month'}</span>
                  </div>
                  <p className="text-xs text-slate-600">{plan.description}</p>
                </div>

                <Link
                  to={`/customer/bills?planId=${encodeURIComponent(plan.id)}`}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{isMarathi ? 'ही योजना निवडा (Select Plan)' : 'Select Plan'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </PullToRefresh>
  );
};
