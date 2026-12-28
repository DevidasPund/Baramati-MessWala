import React, { useState, useEffect, useCallback } from 'react';
import { CalendarCheck, Search, Filter } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { AttendanceSkeleton, EmptyState, ErrorState } from '../../components/common/StatePrimitives';

export const StaffAttendancePage = () => {
  const { isMarathi } = useLanguage();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mealType, setMealType] = useState('ALL');
  const [search, setSearch] = useState('');

  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/attendance', {
        params: {
          date: todayStr,
          mealType: mealType !== 'ALL' ? mealType : undefined,
          search: search || undefined,
          limit: 50,
        },
      });
      if (res?.data?.records) {
        setRecords(res.data.records);
      }
    } catch (err) {
      const msg = isMarathi ? 'हजेरी लोड करता आली नाही' : 'Failed to load attendance';
      setError(err?.message || msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [todayStr, mealType, search, isMarathi]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  const hasActiveFilters = mealType !== 'ALL' || Boolean(search.trim());
  const clearFilters = () => {
    setMealType('ALL');
    setSearch('');
  };

  const getMealLabel = (type) =>
    type === 'BREAKFAST'
      ? isMarathi
        ? 'नाश्ता'
        : 'Breakfast'
      : type === 'LUNCH'
      ? isMarathi
        ? 'दुपारचे जेवण'
        : 'Lunch'
      : isMarathi
      ? 'रात्रीचे जेवण'
      : 'Dinner';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isMarathi ? 'आजची जेवण हजेरी' : "Today's Meal Attendance"}
          </h2>
          <p className="text-xs text-slate-500">
            {isMarathi
              ? `${new Date().toLocaleDateString(isMarathi ? 'mr-IN' : 'en-IN')} साठी रिअल-टाइम स्कॅन नोंदी`
              : `Real-time scan logs for ${new Date().toLocaleDateString('en-IN')}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {['ALL', 'BREAKFAST', 'LUNCH', 'DINNER'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMealType(tab)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                mealType === tab
                  ? 'bg-[#205D48] text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {tab === 'ALL'
                ? isMarathi
                  ? 'सर्व'
                  : 'All'
                : tab === 'BREAKFAST'
                ? isMarathi
                  ? 'नाश्ता'
                  : 'Breakfast'
                : tab === 'LUNCH'
                ? isMarathi
                  ? 'दुपार'
                  : 'Lunch'
                : isMarathi
                ? 'रात्र'
                : 'Dinner'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <AttendanceSkeleton />
      ) : error && records.length === 0 ? (
        <ErrorState
          title={isMarathi ? 'हजेरी लोड होऊ शकली नाही' : 'Could not load attendance'}
          description={error}
          onRetry={fetchAttendance}
          retrying={loading}
        />
      ) : records.length > 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          {/* Mobile Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {records.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 truncate">{r.customer?.name}</div>
                  <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                    {r.customer?.customerCode} • {getMealLabel(r.mealType)}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-block px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-[#205D48] font-bold text-xs">
                    {new Date(r.scanTime).toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">{r.method}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-5">{isMarathi ? 'कोड' : 'Code'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'सभासदाचे नाव' : 'Member Name'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'जेवण' : 'Meal'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'वेळ' : 'Time'}</th>
                  <th className="py-3 px-5">{isMarathi ? 'पद्धत' : 'Method'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-5 font-bold text-blue-600">{r.customer?.customerCode}</td>
                    <td className="py-3.5 px-5 font-bold text-slate-900">{r.customer?.name}</td>
                    <td className="py-3.5 px-5">
                      <span className="font-bold text-emerald-700">{getMealLabel(r.mealType)}</span>
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {new Date(r.scanTime).toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-5 text-slate-500 font-mono text-[11px]">{r.method}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={CalendarCheck}
          title={
            hasActiveFilters
              ? isMarathi
                ? 'निवडलेल्या फिल्टरसाठी कोणतीही हजेरी नोंद आढळली नाही.'
                : 'No attendance records match the selected filter.'
              : isMarathi
              ? 'आज अद्याप कोणतीही हजेरी नोंदवली नाही.'
              : 'No attendance marked yet today.'
          }
          actionLabel={hasActiveFilters ? (isMarathi ? 'फिल्टर साफ करा' : 'Clear Filters') : undefined}
          onAction={hasActiveFilters ? clearFilters : undefined}
        />
      )}
    </div>
  );
};
