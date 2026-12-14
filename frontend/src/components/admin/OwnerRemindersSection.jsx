import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquare,
  ExternalLink,
  CheckCircle2,
  RotateCcw,
  RefreshCw,
  CalendarClock,
  Wallet,
  AlertTriangle,
  Copy,
  Check,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const formatGeneratedIST = (iso) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '—';
  }
};

const formatCurrency = (amount) => {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

export const OwnerRemindersSection = ({ compact = false, limit = 100 }) => {
  const { isMarathi } = useLanguage();
  const [reminders, setReminders] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    pending: 0,
    handled: 0,
    expiry3d: 0,
    paymentDue: 0,
    invalidPhone: 0,
  });
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState(compact ? 'PENDING' : 'ALL');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');

  const fetchReminders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/notifications/reminders', {
        params: { category, status, limit },
      });
      const payload = res.data?.data || {};
      setReminders(Array.isArray(payload.reminders) ? payload.reminders : []);
      setSummary(
        payload.summary || {
          total: 0,
          pending: 0,
          handled: 0,
          expiry3d: 0,
          paymentDue: 0,
          invalidPhone: 0,
        }
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (isMarathi
            ? 'दैनिक WhatsApp स्मरणपत्र यादी लोड होऊ शकली नाही.'
            : 'Could not load daily WhatsApp reminder list.')
      );
    } finally {
      setLoading(false);
    }
  }, [category, status, limit, isMarathi]);

  useEffect(() => {
    fetchReminders();
  }, [fetchReminders]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await api.post('/notifications/reminders/generate');
      const gen = res.data?.data?.generationSummary;
      if (gen) {
        toast.success(
          isMarathi
            ? `${gen.generatedCount} नवीन स्मरणपत्रे तयार (${gen.skippedDuplicatesCount} आधीच अस्तित्वात)`
            : `Prepared ${gen.generatedCount} new reminder(s) (${gen.skippedDuplicatesCount} already existed)`
        );
      } else {
        toast.success(isMarathi ? 'दैनिक स्मरणपत्र यादी अद्यतनित.' : 'Daily reminder list refreshed.');
      }
      await fetchReminders();
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          (isMarathi ? 'स्मरणपत्रे तयार करताना त्रुटी आली.' : 'Failed to prepare reminders.')
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleHandled = async (item) => {
    const nextHandled = !item.handledByOwner;
    setUpdatingId(item.id);
    try {
      const res = await api.put(`/notifications/reminders/${item.id}/handled`, {
        handled: nextHandled,
      });
      const updated = res.data?.data?.reminder;
      if (updated) {
        setReminders((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
        setSummary((prev) => ({
          ...prev,
          pending: Math.max(0, prev.pending + (nextHandled ? -1 : 1)),
          handled: Math.max(0, prev.handled + (nextHandled ? 1 : -1)),
        }));
      }
      toast.success(
        nextHandled
          ? isMarathi
            ? 'मालकाने हाताळलेले म्हणून नोंदवले.'
            : 'Marked as handled by owner.'
          : isMarathi
            ? 'पुन्हा प्रलंबित यादीत हलवले.'
            : 'Moved back to pending list.'
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          (isMarathi ? 'स्थिती अद्यतनित करता आली नाही.' : 'Could not update reminder status.')
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCopyMessage = async (item) => {
    try {
      await navigator.clipboard.writeText(item.message || '');
      setCopiedId(item.id);
      toast.success(isMarathi ? 'मराठी संदेश कॉपी केला.' : 'Marathi message copied.');
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    } catch {
      toast.error(isMarathi ? 'संदेश कॉपी करता आला नाही.' : 'Could not copy message.');
    }
  };

  return (
    <section
      aria-label={isMarathi ? 'दैनिक WhatsApp स्मरणपत्र यादी' : 'Daily WhatsApp Reminder List'}
      className="rounded-2xl bg-white border border-stone-200/90 p-4 sm:p-5 shadow-xs space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-700" />
              <span>
                {isMarathi
                  ? 'दैनिक WhatsApp स्मरणपत्र यादी (मॅन्युअल पाठवण्यासाठी)'
                  : 'Daily WhatsApp Reminder List (Manual Owner Send)'}
              </span>
            </h2>
            {summary.pending > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                {summary.pending} {isMarathi ? 'प्रलंबित' : 'pending'}
              </span>
            )}
          </div>
          <p className="text-xs text-[#556159] font-medium leading-relaxed">
            {isMarathi
              ? '३ दिवसांत संपणारी सदस्यता व बाकी रक्कम असलेल्या ग्राहकांची यादी. कोणतेही संदेश आपोआप पाठवले जात नाहीत — लिंक उघडून खात्री करून स्वतः पाठवा.'
              : 'Prepared daily at 8:00 AM IST for 3-day expiring plans & pending dues. Nothing is auto-sent — open WhatsApp link to review and send manually.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 transition cursor-pointer"
          >
            <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            <span>
              {generating
                ? isMarathi
                  ? 'तयार होत आहे...'
                  : 'Preparing...'
                : isMarathi
                  ? 'आजची यादी तयार करा'
                  : 'Refresh / Prepare Today'}
            </span>
          </button>

          {compact && (
            <Link
              to="/admin/notifications"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-stone-300 text-slate-800 hover:bg-stone-50 transition"
            >
              <span>{isMarathi ? 'संपूर्ण यादी' : 'View All'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Summary & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL', label: isMarathi ? `सर्व (${summary.total})` : `All (${summary.total})` },
            {
              id: 'SUBSCRIPTION_EXPIRY_3D',
              label: isMarathi ? `३ दिवसांत संपणारे (${summary.expiry3d})` : `3-Day Expiry (${summary.expiry3d})`,
            },
            {
              id: 'PENDING_PAYMENT_DUE',
              label: isMarathi ? `बाकी रक्कम (${summary.paymentDue})` : `Pending Dues (${summary.paymentDue})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                category === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-stone-200 hover:bg-stone-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'PENDING', label: isMarathi ? 'प्रलंबित' : 'Pending' },
            { id: 'HANDLED', label: isMarathi ? 'हाताळलेले' : 'Handled' },
            { id: 'ALL', label: isMarathi ? 'सर्व स्थिती' : 'All Status' },
          ].map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatus(st.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                status === st.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white text-slate-700 border border-stone-200 hover:bg-stone-100'
              }`}
            >
              {st.label}
            </button>
          ))}
          <button
            type="button"
            onClick={fetchReminders}
            disabled={loading}
            aria-label={isMarathi ? 'रीफ्रेश करा' : 'Refresh reminders'}
            className="p-1.5 rounded-lg bg-white border border-stone-200 text-slate-700 hover:bg-stone-100 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Body */}
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchReminders}
            className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-800 font-bold hover:bg-red-100 cursor-pointer"
          >
            {isMarathi ? 'पुन्हा प्रयत्न' : 'Retry'}
          </button>
        </div>
      ) : loading ? (
        <div className="py-6 text-center text-xs font-semibold text-[#556159]">
          {isMarathi ? 'स्मरणपत्र यादी लोड होत आहे...' : 'Loading reminder list...'}
        </div>
      ) : reminders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-1">
          <p className="text-sm font-bold text-slate-800">
            {isMarathi ? 'या फिल्टरसाठी कोणतेही स्मरणपत्र नाही.' : 'No reminders match this filter.'}
          </p>
          <p className="text-xs text-[#556159]">
            {isMarathi
              ? 'नवीन दैनिक यादी तपासण्यासाठी वरच्या "आजची यादी तयार करा" बटणावर क्लिक करा.'
              : 'Click "Refresh / Prepare Today" above to check for 3-day expiries and pending dues.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reminders.map((item) => {
            const isExpiry = item.category === 'SUBSCRIPTION_EXPIRY_3D';
            return (
              <article
                key={item.id}
                className={`rounded-xl border p-3.5 sm:p-4 transition ${
                  item.handledByOwner
                    ? 'bg-stone-50 border-stone-200'
                    : 'bg-white border-stone-200 shadow-2xs'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  {/* Left: Customer + Metadata + Marathi Preview */}
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          isExpiry
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                      >
                        {isExpiry ? (
                          <CalendarClock className="w-3 h-3" />
                        ) : (
                          <Wallet className="w-3 h-3" />
                        )}
                        {isExpiry
                          ? isMarathi
                            ? 'सदस्यता ३ दिवसांत संपणार'
                            : 'Expires in 3 Days'
                          : isMarathi
                            ? 'बाकी पेमेंट'
                            : 'Pending Due'}
                      </span>

                      <span className="text-sm font-extrabold text-slate-900">
                        {item.customerName}
                      </span>

                      {item.customerCode && (
                        <span className="text-[11px] font-mono font-bold text-[#556159] bg-stone-100 px-2 py-0.5 rounded">
                          {item.customerCode}
                        </span>
                      )}

                      <span className="text-xs font-mono font-semibold text-slate-700">
                        {item.phone || (isMarathi ? 'मोबाईल उपलब्ध नाही' : 'No phone')}
                      </span>

                      {item.handledByOwner && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          {isMarathi ? 'हाताळलेले' : 'Handled'}
                        </span>
                      )}
                    </div>

                    {/* Key Metric Row */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
                      {isExpiry ? (
                        <>
                          <span>
                            {isMarathi ? 'अंतिम तारीख:' : 'Expiry Date:'}{' '}
                            <strong className="text-slate-900">{item.expiryDateDisplay || '—'}</strong>
                          </span>
                          {item.planName && (
                            <span>
                              {isMarathi ? 'प्लॅन:' : 'Plan:'}{' '}
                              <strong className="text-slate-900">{item.planName}</strong>
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span>
                            {isMarathi ? 'बाकी रक्कम:' : 'Amount Due:'}{' '}
                            <strong className="text-rose-800">{formatCurrency(item.pendingAmount)}</strong>
                          </span>
                          {Array.isArray(item.invoiceNumbers) && item.invoiceNumbers.length > 0 && (
                            <span className="text-[#556159]">
                              {isMarathi ? 'बिल क्र.:' : 'Invoices:'} {item.invoiceNumbers.join(', ')}
                            </span>
                          )}
                        </>
                      )}
                      <span className="text-[#556159]">
                        {isMarathi ? 'तयार वेळ:' : 'Prepared:'} {formatGeneratedIST(item.generatedAt)}
                      </span>
                    </div>

                    {/* Marathi Message Preview */}
                    <div className="rounded-lg bg-stone-50 border border-stone-200 p-2.5 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {item.message}
                    </div>
                  </div>

                  {/* Right: Manual Actions */}
                  <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-52">
                    {item.phoneValid && item.waUrl ? (
                      <a
                        href={item.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isMarathi ? 'WhatsApp वर पाठवा' : 'Open WhatsApp Link'}</span>
                      </a>
                    ) : (
                      <div
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300"
                        title={
                          isMarathi
                            ? 'वैध १०-अंकी भारतीय मोबाईल नंबर नसल्याने लिंक उपलब्ध नाही.'
                            : 'Valid 10-digit Indian mobile number missing; link disabled.'
                        }
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{isMarathi ? 'अवैध / अपूर्ण नंबर' : 'Invalid Phone'}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-stone-300 text-slate-800 hover:bg-stone-100 transition cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === item.id ? (isMarathi ? 'कॉपी!' : 'Copied') : isMarathi ? 'कॉपी' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleHandled(item)}
                        disabled={updatingId === item.id}
                        className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-60 ${
                          item.handledByOwner
                            ? 'bg-stone-100 border-stone-300 text-slate-800 hover:bg-stone-200'
                            : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {item.handledByOwner ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isMarathi ? 'पुन्हा उघडा' : 'Reopen'}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isMarathi ? 'हाताळले' : 'Mark Handled'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
