import React, { useState, useEffect, useCallback } from 'react';
import { Utensils, Filter, AlertCircle, RefreshCw, UtensilsCrossed } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateDDMMYYYY } from '../../utils/date';
import { ListSkeleton, ErrorState } from '../../components/common/StatePrimitives';
import { getStatusLabel } from '../../components/admin/DashboardSections';

export const ExtraMealsPage = () => {
  const { isMarathi } = useLanguage();
  const [activeTab, setActiveTab] = useState('skips'); // 'skips' | 'extra'
  const [extraMeals, setExtraMeals] = useState([]);
  const [skipRequests, setSkipRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [decisionModal, setDecisionModal] = useState({
    open: false,
    kind: 'extra', // 'extra' | 'skip'
    id: null,
    status: null,
    notes: '',
  });
  const [savingDecision, setSavingDecision] = useState(false);

  const fetchExtraMeals = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = { status: statusFilter !== 'ALL' ? statusFilter : undefined };
      const [emRes, skipRes] = await Promise.all([
        api.get('/extra-meals', { params }),
        api.get('/extra-meals/requests', {
          params: { ...params, requestType: 'MEAL_SKIP', limit: 100 },
        }),
      ]);
      setExtraMeals(Array.isArray(emRes?.data?.extraMeals) ? emRes.data.extraMeals : []);
      setSkipRequests(Array.isArray(skipRes?.data?.requests) ? skipRes.data.requests : []);
    } catch (err) {
      const msg = isMarathi
        ? 'अतिरिक्त जेवण व सुट्टी नोंदी लोड करता आल्या नाहीत.'
        : 'Failed to load extra meal and skip requests.';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, isMarathi]);

  useEffect(() => {
    fetchExtraMeals();
  }, [fetchExtraMeals]);

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    if (!decisionModal.id || !decisionModal.status) return;
    setSavingDecision(true);
    try {
      const endpoint =
        decisionModal.kind === 'skip'
          ? `/extra-meals/requests/${decisionModal.id}/status`
          : `/extra-meals/${decisionModal.id}/status`;
      const res = await api.put(endpoint, {
        status: decisionModal.status,
        adminNotes: decisionModal.notes.trim(),
      });
      toast.success(
        res?.data?.message ||
          res?.message ||
          (isMarathi
            ? `विनंती यशस्वीरित्या '${getStatusLabel(decisionModal.status, true)}' केली!`
            : `Request ${getStatusLabel(decisionModal.status, false).toLowerCase()} successfully!`)
      );
      setDecisionModal({ open: false, kind: 'extra', id: null, status: null, notes: '' });
      fetchExtraMeals();
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          (isMarathi ? 'कृती अयशस्वी झाली.' : 'Action failed.')
      );
    } finally {
      setSavingDecision(false);
    }
  };

  const getMealTypeLabel = (mealType) => {
    if (mealType === 'LUNCH') return isMarathi ? 'दुपारचे जेवण' : 'Lunch';
    if (mealType === 'DINNER') return isMarathi ? 'रात्रीचे जेवण' : 'Dinner';
    return isMarathi ? 'नाश्ता' : 'Breakfast';
  };

  const getCategoryLabel = (cat) =>
    cat === 'GUEST_MEAL'
      ? isMarathi
        ? 'पाहुणे जेवण'
        : 'Guest Meal'
      : isMarathi
      ? 'अतिरिक्त जेवण'
      : 'Extra Meal';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-[#205D48] shrink-0" />
            <span>{isMarathi ? 'अतिरिक्त व पाहुणे जेवण विनंत्या' : 'Extra & Guest Meal Requests'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {isMarathi
              ? 'ग्राहकांच्या अतिरिक्त जेवण व पाहुण्यांच्या थाळी विनंत्यांची मंजुरी'
              : 'Approve or reject extra meal and guest plate requests from customers'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto">
          <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('skips')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                activeTab === 'skips' ? 'bg-[#205D48] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isMarathi ? `जेवण स्किप (${skipRequests.length})` : `Meal Skips (${skipRequests.length})`}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('extra')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                activeTab === 'extra' ? 'bg-[#205D48] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isMarathi ? `अतिरिक्त जेवण (${extraMeals.length})` : `Extra Meals (${extraMeals.length})`}
            </button>
          </div>

          <Filter className="w-4 h-4 text-slate-600 shrink-0" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={isMarathi ? 'स्थिती निवडा' : 'Filter by status'}
            className="flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-[#205D48] shadow-2xs"
          >
            <option value="ALL">{isMarathi ? 'सर्व विनंत्या' : 'All Requests'}</option>
            <option value="PENDING">{isMarathi ? 'प्रलंबित विनंत्या' : 'Pending'}</option>
            <option value="APPROVED">{isMarathi ? 'मंजूर विनंत्या' : 'Approved'}</option>
            <option value="REJECTED">{isMarathi ? 'नाकारलेल्या विनंत्या' : 'Rejected'}</option>
          </select>
          <button
            type="button"
            onClick={fetchExtraMeals}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
            title={isMarathi ? 'रिफ्रेश' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {activeTab === 'skips' ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          {loading ? (
            <div className="p-4">
              <ListSkeleton rows={3} />
            </div>
          ) : fetchError ? (
            <div className="p-4">
              <ErrorState
                title={isMarathi ? 'माहिती लोड होऊ शकली नाही' : 'Could not load meal skips'}
                description={fetchError}
                onRetry={fetchExtraMeals}
                retrying={loading}
              />
            </div>
          ) : skipRequests.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-5">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'तारीख व जेवण' : 'Date & Meal'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'कारण / मुदतवाढ' : 'Reason & Extension'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3 px-5 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {skipRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{req.customer?.name || 'Customer'}</div>
                        <div className="text-[11px] font-mono text-slate-600">{req.customer?.customerCode}</div>
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="font-bold text-slate-900 font-mono">
                          {req.targetDateDisplay || formatDateDDMMYYYY(req.startDate)}
                        </span>
                        <div className="text-[11px] font-semibold text-blue-700">
                          {getMealTypeLabel(req.mealType)}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 max-w-xs">
                        <div className="text-slate-800">{req.reason || '—'}</div>
                        {req.extensionDaysApplied > 0 && (
                          <div className="text-[11px] font-bold text-emerald-700">
                            {isMarathi ? '+१ दिवस मुदतवाढ लागू' : '+1 day extended'}
                          </div>
                        )}
                        {req.monthlyCapReached && (
                          <div className="text-[11px] font-bold text-amber-800">
                            {isMarathi ? 'महिना मर्यादा (४ दिवस) पूर्ण' : 'Monthly cap (4 days) reached'}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            req.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : req.status === 'PENDING'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {getStatusLabel(req.status, isMarathi)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {req.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDecisionModal({
                                  open: true,
                                  kind: 'skip',
                                  id: req.id,
                                  status: 'APPROVED',
                                  notes: '',
                                })
                              }
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                            >
                              {isMarathi ? 'मंजूर करा' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecisionModal({
                                  open: true,
                                  kind: 'skip',
                                  id: req.id,
                                  status: 'REJECTED',
                                  notes: '',
                                })
                              }
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold cursor-pointer"
                            >
                              {isMarathi ? 'नाकारा' : 'Reject'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-600 text-[11px] font-medium">
                            {isMarathi ? 'प्रक्रिया पूर्ण' : 'Processed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-16 space-y-2">
              <Utensils className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                {isMarathi ? 'कोणतीही जेवण स्किप विनंती आढळली नाही.' : 'No meal skip requests found.'}
              </p>
            </div>
          )}
        </div>
      ) : (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 bg-slate-100 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : fetchError ? (
          <div className="text-center py-14 px-4 space-y-3">
            <AlertCircle className="w-9 h-9 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-slate-800">{fetchError}</p>
            <button
              type="button"
              onClick={fetchExtraMeals}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          </div>
        ) : extraMeals.length > 0 ? (
          <>
            {/* Mobile Cards (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {extraMeals.map((em) => (
                <div key={em.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {em.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer')}
                      </div>
                      <div className="text-xs font-mono text-slate-600">
                        {em.customer?.customerCode} • {formatDateDDMMYYYY(em.date)}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                        em.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : em.status === 'PENDING'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {getStatusLabel(em.status, isMarathi)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl p-2.5">
                    <div className="space-x-2">
                      <span className="font-bold text-[#205D48]">{getMealTypeLabel(em.mealType)}</span>
                      <span className="text-slate-600">•</span>
                      <span className="font-semibold text-slate-700">{getCategoryLabel(em.mealCategory)}</span>
                      <span className="text-slate-600">•</span>
                      <span className="font-bold font-mono">
                        {em.count} {isMarathi ? 'थाळी' : 'plate(s)'}
                      </span>
                    </div>
                    <div className="font-extrabold text-emerald-700 font-mono">
                      ₹{Number(em.totalAmount || 0).toLocaleString('en-IN')}
                    </div>
                  </div>

                  {em.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setDecisionModal({ open: true, kind: 'extra', id: em.id, status: 'APPROVED', notes: '' })}
                        className="min-h-[40px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {isMarathi ? 'मंजूर करा' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecisionModal({ open: true, kind: 'extra', id: em.id, status: 'REJECTED', notes: '' })}
                        className="min-h-[40px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 cursor-pointer"
                      >
                        {isMarathi ? 'नाकारा' : 'Reject'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-5">{isMarathi ? 'सभासदाचे नाव' : 'Customer'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'तारीख व वेळ' : 'Date & Meal'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'प्रकार' : 'Category'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'संख्या' : 'Count'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'एकूण शुल्क' : 'Total'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3 px-5 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {extraMeals.map((em) => (
                    <tr key={em.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{em.customer?.name}</div>
                        <div className="text-[11px] font-mono text-slate-600">{em.customer?.customerCode}</div>
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="font-bold text-slate-900 font-mono">{formatDateDDMMYYYY(em.date)}</span>
                        <div className="text-[11px] font-semibold text-blue-700">{getMealTypeLabel(em.mealType)}</div>
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                          {getCategoryLabel(em.mealCategory)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 font-bold font-mono text-slate-900">
                        {em.count} {isMarathi ? 'थाळी' : 'plate(s)'}
                      </td>
                      <td className="py-3.5 px-5 font-bold text-emerald-600">
                        ₹{Number(em.totalAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            em.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : em.status === 'PENDING'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {getStatusLabel(em.status, isMarathi)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {em.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDecisionModal({ open: true, kind: 'extra', id: em.id, status: 'APPROVED', notes: '' })
                              }
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isMarathi ? 'मंजूर करा' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecisionModal({ open: true, kind: 'extra', id: em.id, status: 'REJECTED', notes: '' })
                              }
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isMarathi ? 'नाकारा' : 'Reject'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-600 text-[11px] font-medium">
                            {isMarathi ? 'प्रक्रिया पूर्ण' : 'Completed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="text-center py-16 space-y-2">
            <Utensils className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-500">
              {isMarathi ? 'कोणतीही अतिरिक्त जेवण नोंद आढळली नाही.' : 'No extra meal requests found.'}
            </p>
          </div>
        )}
      </div>
      )}

      {/* Inline Decision Note Modal */}
      {decisionModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDecision}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-xl"
          >
            <h3 className="text-sm font-extrabold text-slate-900">
              {decisionModal.status === 'APPROVED'
                ? isMarathi
                  ? 'विनंती मंजूर करा'
                  : 'Approve Extra Meal Request'
                : isMarathi
                ? 'विनंती नाकारा'
                : 'Reject Extra Meal Request'}
            </h3>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {isMarathi ? 'ऐच्छिक शेरा / टीप' : 'Optional Note'}
              </label>
              <input
                type="text"
                value={decisionModal.notes}
                onChange={(e) => setDecisionModal((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder={isMarathi ? 'उदा. अतिरिक्त थाळी तयार ठेवली आहे' : 'Optional comment for customer...'}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-[#205D48]"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDecisionModal({ open: false, kind: 'extra', id: null, status: null, notes: '' })}
                className="flex-1 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl cursor-pointer"
              >
                {isMarathi ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={savingDecision}
                className={`flex-1 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                  decisionModal.status === 'APPROVED'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {savingDecision
                  ? isMarathi
                    ? 'जतन होत आहे...'
                    : 'Saving...'
                  : isMarathi
                  ? 'पुष्टी करा'
                  : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
