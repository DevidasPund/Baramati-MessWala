import React, { useState, useEffect, useCallback } from 'react';
import {
  CalendarOff,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Calendar,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const STATUS_BADGE_MAP = {
  APPROVED: {
    mr: 'मंजूर',
    en: 'Approved',
    cls: 'bg-emerald-50 text-[#1A6B48] border-emerald-300',
  },
  PENDING: {
    mr: 'प्रलंबित',
    en: 'Pending',
    cls: 'bg-amber-50 text-[#78350F] border-amber-300',
  },
  REJECTED: {
    mr: 'नाकारले',
    en: 'Rejected',
    cls: 'bg-rose-50 text-[#B8322C] border-rose-300',
  },
};

export const OneTapMealSkipCard = ({ onUpdated }) => {
  const { isMarathi } = useLanguage();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [confirmTarget, setConfirmTarget] = useState(null); // { mealType, dateKey, isFuture, reason }
  const [submitting, setSubmitting] = useState(false);
  const [futureDate, setFutureDate] = useState('');
  const [futureMeal, setFutureMeal] = useState('LUNCH');
  const [futureReason, setFutureReason] = useState('');
  const [lastResultBanner, setLastResultBanner] = useState(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get('/customer/skip-status');
      const payload = res?.data?.data || res?.data || null;
      setOverview(payload);
      if (payload?.minFutureDateIST) {
        setFutureDate((prev) => (prev && prev >= payload.minFutureDateIST ? prev : payload.minFutureDateIST));
      }
      const inc = payload?.subscription?.includedMeals || [];
      if (inc.length > 0 && !inc.includes(futureMeal)) {
        setFutureMeal(inc[0]);
      }
    } catch (err) {
      setLoadError(
        err?.response?.data?.message ||
          err?.message ||
          (isMarathi ? 'जेवण स्किप माहिती लोड होऊ शकली नाही.' : 'Could not load meal skip status.')
      );
    } finally {
      setLoading(false);
    }
  }, [isMarathi]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleConfirmSkip = async () => {
    if (!confirmTarget || submitting) return;
    setSubmitting(true);
    try {
      const res = await api.post('/customer/skip', {
        mealType: confirmTarget.mealType,
        date: confirmTarget.dateKey,
        reason: confirmTarget.reason || undefined,
      });
      const payload = res?.data?.data || res?.data || {};
      const ext = payload?.extension || {};
      const msg = res?.data?.message || res?.message || (isMarathi ? 'विनंती नोंदवली गेली.' : 'Request recorded.');

      toast.success(msg);
      setLastResultBanner({
        type: 'success',
        message: msg,
        updatedEndDate: ext.subscriptionEndDateDisplay || null,
        daysExtended: ext.daysExtended || 0,
        monthlyLimitReached: Boolean(ext.monthlyLimitReached),
      });
      setConfirmTarget(null);
      if (confirmTarget.isFuture) {
        setFutureReason('');
      }
      await fetchOverview();
      if (typeof onUpdated === 'function') {
        onUpdated(payload);
      }
    } catch (err) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        (isMarathi ? 'जेवण स्किप विनंती नाकारली गेली.' : 'Meal skip request was rejected.');
      toast.error(errMsg);
      setLastResultBanner({ type: 'error', message: errMsg });
      setConfirmTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !overview) {
    return (
      <section className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs">
        <div className="h-24 bg-[#F4F6F1] rounded-xl animate-pulse" />
      </section>
    );
  }

  if (loadError && !overview) {
    return (
      <section className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-2">
        <p className="text-xs font-bold text-[#B8322C]">{loadError}</p>
        <button
          type="button"
          onClick={fetchOverview}
          className="px-3 py-1.5 rounded-lg bg-[#FAF6ED] border border-[#EAE3D2] text-xs font-bold text-[#205D48] cursor-pointer"
        >
          {isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}
        </button>
      </section>
    );
  }

  const sub = overview?.subscription;
  const includedMeals = sub?.includedMeals || [];
  const includesLunch = includedMeals.includes('LUNCH');
  const includesDinner = includedMeals.includes('DINNER');
  const isTwoMealPlan = includedMeals.length >= 2;

  const monthly = overview?.monthlyExtension || {
    usedDays: 0,
    limit: 4,
    remainingDays: 4,
    limitReached: false,
  };
  const cutoff = overview?.cutoff || { lunchCutoffTime: '10:00', dinnerCutoffTime: '17:00' };
  const todayMeals = overview?.todayMeals || {};
  const requests = overview?.requests || [];

  const renderMealStatusLabel = (mealState) => {
    if (!mealState) return isMarathi ? 'पात्र नाही' : 'Not eligible';
    switch (mealState.status) {
      case 'ELIGIBLE':
        return isMarathi ? 'स्किपसाठी उपलब्ध' : 'Eligible to skip';
      case 'SKIPPED_APPROVED':
        return isMarathi ? 'मंजूर (Skipped)' : 'Approved';
      case 'SKIPPED_PENDING':
        return isMarathi ? 'प्रलंबित (Pending)' : 'Pending';
      case 'ALREADY_ATTENDED':
        return isMarathi ? 'हजेरी नोंदवली (पात्र नाही)' : 'Already attended (Not eligible)';
      case 'CUTOFF_PASSED':
        return isMarathi ? 'अंतिम वेळ संपली (पात्र नाही)' : 'Cutoff passed (Not eligible)';
      case 'NOT_INCLUDED':
        return isMarathi ? 'प्लॅनमध्ये समाविष्ट नाही (पात्र नाही)' : 'Not in plan (Not eligible)';
      default:
        return isMarathi ? 'सक्रिय सबस्क्रिप्शन नाही (पात्र नाही)' : 'Not eligible (Inactive subscription)';
    }
  };

  return (
    <section
      aria-label={isMarathi ? 'वन-टॅप जेवण स्किप' : 'One-Tap Meal Skip'}
      className="rounded-2xl bg-white border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-4"
    >
      {/* Header + Monthly Extension Counter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-extrabold text-[#24352D] flex items-center gap-2">
            <CalendarOff className="w-5 h-5 text-[#205D48]" />
            <span>{isMarathi ? 'वन-टॅप जेवण स्किप व मुदतवाढ' : 'One-Tap Meal Skip & Plan Extension'}</span>
          </h2>
          <p className="text-xs text-[#556159] font-medium">
            {isMarathi
              ? `आजची अंतिम वेळ: दुपार ${cutoff.lunchCutoffTime} • रात्र ${cutoff.dinnerCutoffTime} IST | मुदत समाप्ती: ${sub?.endDateDisplay || '—'}`
              : `Same-day cutoff: Lunch ${cutoff.lunchCutoffTime} • Dinner ${cutoff.dinnerCutoffTime} IST | Plan ends: ${sub?.endDateDisplay || '—'}`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold ${
              monthly.limitReached
                ? 'bg-amber-50 text-[#78350F] border-amber-300'
                : 'bg-[#FAF6ED] text-[#205D48] border-[#EAE3D2]'
            }`}
          >
            {isMarathi
              ? `${monthly.usedDays} पैकी ${monthly.limit} दिवस मुदतवाढ वापरली`
              : `${monthly.usedDays} of ${monthly.limit} days used`}
          </div>
          <button
            type="button"
            onClick={fetchOverview}
            disabled={loading}
            aria-label={isMarathi ? 'ताजे करा' : 'Refresh skip status'}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] text-[#24352D] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Monthly Extension Limit Reached Notice */}
      {monthly.limitReached && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-[#78350F] flex items-start gap-2 font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            {isMarathi
              ? 'या महिन्याची कमाल ४ दिवस मुदतवाढ मर्यादा पूर्ण झाली आहे. आपण पात्र जेवण स्किप करू शकता, पण यापुढे सबस्क्रिप्शन मुदतवाढ किंवा बिल सवलत लागू होणार नाही.'
              : 'Monthly extension limit (4 of 4 days) reached. You may still submit eligible skips, but no further subscription extension or billing rebate will apply.'}
          </span>
        </div>
      )}

      {/* Plan Extension Policy Hint */}
      {sub && (
        <div className="rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] px-3 py-2 text-xs text-[#24352D] font-medium">
          {isTwoMealPlan
            ? isMarathi
              ? '२ वेळच्या प्लॅनसाठी: एकाच तारखेचे दुपार आणि रात्र दोन्ही जेवण स्किप केल्यावरच +१ दिवस मुदतवाढ मिळते (एका जेवणावर ० दिवस).'
              : '2-Meal Plan rule: Skipping only Lunch or only Dinner gives 0 days; skipping both Lunch & Dinner on the same date adds +1 subscription day.'
            : isMarathi
            ? '१ वेळच्या प्लॅनसाठी: पात्र दुपारचे जेवण स्किप केल्यावर +१ दिवस मुदतवाढ मिळते (महिन्यात कमाल ४ दिवस).'
            : '1-Meal Plan rule: Each eligible Lunch skip adds +1 subscription day (up to 4 days per month).'}
        </div>
      )}

      {/* Action Outcome Banner */}
      {lastResultBanner && (
        <div
          className={`rounded-xl border p-3 text-xs font-bold flex items-start gap-2 ${
            lastResultBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-[#1A6B48]'
              : 'bg-rose-50 border-rose-300 text-[#B8322C]'
          }`}
        >
          {lastResultBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <p>{lastResultBanner.message}</p>
            {lastResultBanner.updatedEndDate && lastResultBanner.daysExtended > 0 && (
              <p className="text-[11px] font-extrabold">
                {isMarathi
                  ? `नवीन सबस्क्रिप्शन समाप्ती तारीख: ${lastResultBanner.updatedEndDate}`
                  : `Updated subscription end date: ${lastResultBanner.updatedEndDate}`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Same-Day One-Tap Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Lunch Card */}
        <div className="rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-extrabold text-[#24352D]">
                {isMarathi ? 'आजचे दुपारचे जेवण (Lunch)' : "Today's Lunch"}
              </div>
              <div className="text-[11px] font-semibold text-[#556159] flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>
                  {isMarathi
                    ? `अंतिम वेळ: सकाळी ${cutoff.lunchCutoffTime} IST`
                    : `Cutoff: ${cutoff.lunchCutoffTime} AM IST`}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#EAE3D2] text-[#24352D]">
              {renderMealStatusLabel(todayMeals.LUNCH)}
            </span>
          </div>

          <button
            type="button"
            disabled={!todayMeals.LUNCH?.eligible || submitting || !includesLunch}
            onClick={() =>
              setConfirmTarget({
                mealType: 'LUNCH',
                dateKey: overview.todayIST,
                isFuture: false,
                reason: '',
              })
            }
            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer bg-[#205D48] text-white hover:bg-[#123F30] disabled:bg-stone-200 disabled:text-stone-600 disabled:cursor-not-allowed"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'दुपारचे जेवण स्किप करा' : 'Skip Today Lunch'}</span>
          </button>
        </div>

        {/* Dinner Card (Action shown where plan includes Dinner) */}
        {includesDinner ? (
          <div className="rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-[#24352D]">
                  {isMarathi ? 'आजचे रात्रीचे जेवण (Dinner)' : "Today's Dinner"}
                </div>
                <div className="text-[11px] font-semibold text-[#556159] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>
                    {isMarathi
                      ? `अंतिम वेळ: संध्याकाळी ${cutoff.dinnerCutoffTime} IST`
                      : `Cutoff: ${cutoff.dinnerCutoffTime} IST`}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#EAE3D2] text-[#24352D]">
                {renderMealStatusLabel(todayMeals.DINNER)}
              </span>
            </div>

            <button
              type="button"
              disabled={!todayMeals.DINNER?.eligible || submitting}
              onClick={() =>
                setConfirmTarget({
                  mealType: 'DINNER',
                  dateKey: overview.todayIST,
                  isFuture: false,
                  reason: '',
                })
              }
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer bg-[#205D48] text-white hover:bg-[#123F30] disabled:bg-stone-200 disabled:text-stone-600 disabled:cursor-not-allowed"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'रात्रीचे जेवण स्किप करा' : 'Skip Today Dinner'}</span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#EAE3D2] bg-stone-50 p-3.5 flex flex-col justify-center space-y-1">
            <div className="text-xs font-extrabold text-[#24352D]">
              {isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner'}
            </div>
            <p className="text-xs font-medium text-[#556159]">
              {isMarathi
                ? 'पात्र नाही — आपल्या १-वेळच्या प्लॅनमध्ये फक्त दुपारचे जेवण समाविष्ट आहे.'
                : 'Not eligible — Dinner is not included in your 1-Time Meal Plan.'}
            </p>
          </div>
        )}
      </div>

      {/* Inline Confirmation Step */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-label={isMarathi ? 'जेवण स्किप पुष्टी' : 'Confirm Meal Skip'}
          className="rounded-xl border-2 border-[#205D48] bg-[#FAF6ED] p-3.5 space-y-2.5"
        >
          <p className="text-xs font-extrabold text-[#24352D]">
            {isMarathi
              ? `पुष्टी करा: ${confirmTarget.dateKey} रोजीचे ${
                  confirmTarget.mealType === 'LUNCH' ? 'दुपारचे जेवण (Lunch)' : 'रात्रीचे जेवण (Dinner)'
                } स्किप करायचे का?`
              : `Confirm: Skip ${confirmTarget.mealType === 'LUNCH' ? 'Lunch' : 'Dinner'} on ${confirmTarget.dateKey}?`}
          </p>
          <p className="text-[11px] font-semibold text-[#556159]">
            {confirmTarget.isFuture
              ? isMarathi
                ? 'पुढील तारखेची विनंती प्रलंबित (Pending) राहील आणि ॲडमिन मंजुरीनंतरच मुदतवाढ लागू होईल.'
                : 'Future-date requests are saved as Pending and extend your plan only after Admin approval.'
              : isMarathi
              ? 'कटऑफ वेळेपूर्वीची आजची विनंती लगेच मंजूर होईल (बिल कपात लागू नाही, नियमानुसार मुदतवाढ).'
              : 'Valid same-day skips are approved immediately (extension policy applies, no billing rebate).'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmSkip}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? isMarathi
                  ? 'नोंद होत आहे...'
                  : 'Submitting...'
                : isMarathi
                ? 'होय, स्किप करा'
                : 'Confirm Skip'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmTarget(null)}
              className="px-3 py-2 min-h-[40px] rounded-xl bg-white border border-stone-300 text-[#24352D] text-xs font-bold cursor-pointer"
            >
              {isMarathi ? 'रद्द करा' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      {/* Future-Date Request Option (24-Hour Advance Notice + Admin Approval) */}
      {sub && (
        <div className="rounded-xl border border-[#EAE3D2] bg-white p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#24352D] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#205D48]" />
              <span>
                {isMarathi
                  ? 'पुढील तारखेसाठी स्किप विनंती (किमान २४ तास आधी)'
                  : 'Future-Date Meal Skip (24-Hour Advance Notice)'}
              </span>
            </h3>
            <span className="text-[11px] font-bold text-[#78350F] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              {isMarathi ? 'ॲडमिन मंजुरी आवश्यक' : 'Admin Approval'}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!futureDate || submitting) return;
              setConfirmTarget({
                mealType: futureMeal,
                dateKey: futureDate,
                isFuture: true,
                reason: futureReason.trim(),
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold text-[#24352D] mb-1">
                {isMarathi ? 'तारीख' : 'Meal Date'}
              </label>
              <input
                type="date"
                required
                min={overview.minFutureDateIST}
                max={sub.endDateKey || undefined}
                value={futureDate}
                onChange={(e) => setFutureDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] font-bold text-[#24352D]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-[#24352D] mb-1">
                {isMarathi ? 'जेवण' : 'Meal'}
              </label>
              <select
                value={futureMeal}
                onChange={(e) => setFutureMeal(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] font-bold text-[#24352D]"
              >
                {includesLunch && <option value="LUNCH">{isMarathi ? 'दुपारचे (Lunch)' : 'Lunch'}</option>}
                {includesDinner && <option value="DINNER">{isMarathi ? 'रात्रीचे (Dinner)' : 'Dinner'}</option>}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-[#24352D] mb-1">
                {isMarathi ? 'कारण (पर्यायी)' : 'Reason (Optional)'}
              </label>
              <input
                type="text"
                value={futureReason}
                onChange={(e) => setFutureReason(e.target.value)}
                placeholder={isMarathi ? 'उदा. गावी जाणे' : 'e.g. Travelling'}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] text-[#24352D]"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={submitting || !futureDate}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isMarathi ? 'पाठवा' : 'Request'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Recent Skip Requests History */}
      {requests.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-extrabold text-[#24352D]">
            {isMarathi ? 'अलीकडील जेवण स्किप नोंदी' : 'Recent Meal Skip Requests'}
          </h3>
          <div className="space-y-1.5">
            {requests.slice(0, 6).map((req) => {
              const badge = STATUS_BADGE_MAP[req.status] || STATUS_BADGE_MAP.PENDING;
              return (
                <div
                  key={req.id}
                  className="rounded-xl bg-[#F4F6F1] border border-[#EAE3D2] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#24352D]">
                      {req.targetDateDisplay || req.targetDate} •{' '}
                      {req.mealType === 'LUNCH'
                        ? isMarathi
                          ? 'दुपारचे जेवण (Lunch)'
                          : 'Lunch'
                        : isMarathi
                        ? 'रात्रीचे जेवण (Dinner)'
                        : 'Dinner'}
                    </div>
                    <div className="text-[11px] font-medium text-[#556159]">
                      {req.extensionDaysApplied > 0
                        ? isMarathi
                          ? `+${req.extensionDaysApplied} दिवस मुदतवाढ लागू`
                          : `+${req.extensionDaysApplied} day extended`
                        : req.monthlyCapReached
                        ? isMarathi
                          ? 'महिना मर्यादा पूर्ण (० दिवस मुदतवाढ)'
                          : 'Monthly cap reached (0 days extended)'
                        : req.status === 'APPROVED'
                        ? isMarathi
                          ? '० दिवस मुदतवाढ'
                          : '0 days extended'
                        : req.reason || '—'}
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${badge.cls}`}>
                    {isMarathi ? badge.mr : badge.en}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
