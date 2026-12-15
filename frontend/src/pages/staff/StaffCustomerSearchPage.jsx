import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Search, AlertCircle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const STAFF_PAGE_LIMIT = 20;

export const StaffCustomerSearchPage = () => {
  const { isMarathi } = useLanguage();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: STAFF_PAGE_LIMIT, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchStaffCustomers = useCallback(async (searchValue = debouncedQuery, targetPage = page) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setFetchError(null);
    try {
      const res = await api.get('/staff/customers-search', {
        signal: controller.signal,
        params: {
          search: searchValue || undefined,
          page: targetPage,
          limit: STAFF_PAGE_LIMIT,
        },
      });
      if (controller.signal.aborted) return;
      setResults(res?.data?.customers || []);
      if (res?.data?.pagination) {
        setPagination(res.data.pagination);
      }
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || controller.signal.aborted) {
        return;
      }
      const msg = isMarathi
        ? 'ग्राहक यादी शोधण्यात अडचण आली. कृपया पुन्हा प्रयत्न करा.'
        : 'Failed to search customer directory. Please try again.';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [debouncedQuery, page]);

  useEffect(() => {
    fetchStaffCustomers(debouncedQuery, page);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchStaffCustomers, debouncedQuery, page]);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    setPage(1);
    setDebouncedQuery(trimmed);
    fetchStaffCustomers(trimmed, 1);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {isMarathi ? 'ग्राहक यादी शोध' : 'Customer Directory Search'}
        </h2>
        <p className="text-xs text-slate-600">
          {isMarathi
            ? 'सक्रिय मेस प्लॅन, मोबाईल नंबर आणि स्थिती त्वरित तपासा'
            : 'Quickly verify active meal plan, phone number, and status'}
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-600 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder={
              isMarathi
                ? 'ग्राहकाचे नाव, मोबाईल नंबर किंवा BMW-2026-... ने शोधा'
                : 'Search by customer name, phone number, or BMW-2026-...'
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            aria-label={isMarathi ? 'ग्राहक शोधा' : 'Search customer directory'}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-600 focus:outline-none focus:border-blue-600 shadow-2xs"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer"
        >
          {loading ? (isMarathi ? 'शोधत आहे...' : 'Searching...') : (isMarathi ? 'शोधा' : 'Search')}
        </button>
      </form>

      {/* Results */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-700 bg-white rounded-2xl border border-slate-200">
            {isMarathi ? 'ग्राहक यादी लोड होत आहे...' : 'Loading customer directory...'}
          </div>
        ) : fetchError ? (
          <div className="p-8 text-center space-y-3 bg-white rounded-2xl border border-rose-200">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <p className="text-xs font-bold text-slate-800">{fetchError}</p>
            <button
              type="button"
              onClick={() => fetchStaffCustomers(debouncedQuery, page)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          </div>
        ) : results.length > 0 ? (
          results.map((c) => {
            const activeSub = c.subscriptions?.[0];
            return (
              <div key={c.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                      {c.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-slate-900">{c.name}</div>
                      <div className="text-[11px] font-mono font-semibold text-emerald-700">{c.customerCode} • {c.phone}</div>
                    </div>
                  </div>

                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    c.status === 'ACTIVE' || c.status === 'APPROVED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : c.status === 'PAUSED'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-rose-50 text-rose-700'
                  }`}>
                    {c.status}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl text-xs space-y-1">
                  {activeSub ? (
                    <>
                      <div className="font-bold text-slate-800">
                        {isMarathi ? 'प्लॅन:' : 'Plan:'} {activeSub.plan.name}
                      </div>
                      <div className="text-slate-600 text-[11px]">
                        {isMarathi ? 'वैधता:' : 'Valid till:'}{' '}
                        <strong>{new Date(activeSub.endDate).toLocaleDateString('en-IN')}</strong> |{' '}
                        {isMarathi ? 'समाविष्ट:' : 'Included:'} {activeSub.plan.includedMeals.join(', ')}
                      </div>
                    </>
                  ) : (
                    <div className="text-slate-600 italic">
                      {isMarathi ? 'सक्रिय सबस्क्रिप्शन नाही.' : 'No active subscription found. Cannot dine.'}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-10 text-center text-xs text-slate-700 bg-white rounded-2xl border border-slate-200">
            {debouncedQuery
              ? (isMarathi
                ? `"${debouncedQuery}" साठी कोणताही ग्राहक आढळला नाही.`
                : `No matching customers found for "${debouncedQuery}".`)
              : (isMarathi ? 'यादीत कोणताही ग्राहक आढळला नाही.' : 'No customers found in directory.')}
          </div>
        )}
      </div>

      {!loading && !fetchError && pagination.total > 0 && (
        <div className="px-4 py-3 bg-white rounded-2xl border border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
          <span>
            {isMarathi
              ? `पृष्ठ ${page} / ${Math.max(1, pagination.totalPages)} (एकूण ${pagination.total})`
              : `Page ${page} of ${Math.max(1, pagination.totalPages)} (${pagination.total} total)`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isMarathi ? 'मागे' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={page >= Math.max(1, pagination.totalPages)}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isMarathi ? 'पुढे' : 'Next'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
