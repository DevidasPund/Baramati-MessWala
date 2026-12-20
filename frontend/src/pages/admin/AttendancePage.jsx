import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarCheck,
  Calendar,
  Filter,
  Download,
  Plus,
  Trash2,
  Search,
  Scan,
  Coffee,
  Utensils,
  Moon,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import { AttendanceSkeleton, EmptyState } from '../../components/common/StatePrimitives';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';
import { useLanguage } from '../../context/LanguageContext';

const getDefaultMealIST = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 12);
  if (hour >= 6 && hour < 11) return 'BREAKFAST';
  if (hour >= 11 && hour < 16) return 'LUNCH';
  return 'DINNER';
};

export const AttendancePage = () => {
  const { isMarathi } = useLanguage();
  const [searchParams] = useSearchParams();
  const [selectedDate, setSelectedDate] = useState(
    () => searchParams.get('date') || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  );
  const [mealType, setMealType] = useState(() => getDefaultMealIST());
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);

  // Active customers & inline manual marking state
  const [customersList, setCustomersList] = useState([]);
  const [markingId, setMarkingId] = useState(null);

  // Manual Attendance Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualData, setManualData] = useState({
    customerId: '',
    mealType: 'LUNCH',
    date: new Date().toISOString().split('T')[0],
    notes: 'प्रशासकाद्वारे मॅन्युअल नोंद',
  });
  const [submittingManual, setSubmittingManual] = useState(false);

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const [attRes, custRes] = await Promise.all([
        api.get('/attendance', {
          params: {
            date: selectedDate,
            mealType: mealType !== 'ALL' ? mealType : undefined,
            search: search || undefined,
            page,
            limit: 50,
          },
        }),
        customersList.length === 0
          ? api.get('/customers', { params: { status: 'ACTIVE', limit: 100 } }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (attRes?.data) {
        setRecords(attRes.data.records);
        setPagination(attRes.data.pagination);
      }
      if (custRes?.data?.customers) {
        setCustomersList(custRes.data.customers);
        if (custRes.data.customers.length > 0) {
          setManualData((prev) => ({ ...prev, customerId: prev.customerId || custRes.data.customers[0].id }));
        }
      }
    } catch (err) {
      toast.error(isMarathi ? 'हजेरी नोंदी लोड करण्यात अडचण आली' : 'Failed to load attendance records');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, mealType, search, page, isMarathi, customersList.length]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  const { isLive } = useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback(() => {
      fetchAttendance();
    }, [fetchAttendance]),
    onReconnect: useCallback(() => {
      fetchAttendance();
    }, [fetchAttendance]),
  });

  const handleQuickMarkPresent = async (customer) => {
    const targetMeal = mealType === 'ALL' ? getDefaultMealIST() : mealType;
    setMarkingId(customer.id);
    try {
      const res = await api.post('/attendance/manual', {
        customerId: customer.id,
        mealType: targetMeal,
        date: selectedDate,
        notes: isMarathi ? 'मॅन्युअल हजेरी (डॅशबोर्ड)' : 'Manual attendance mark',
      });
      toast.success(
        res?.message ||
          (isMarathi
            ? `${customer.name} यांची हजेरी नोंदवली!`
            : `Marked ${customer.name} present!`)
      );
      fetchAttendance();
    } catch (err) {
      toast.error(
        err?.message ||
          (isMarathi ? 'हजेरी नोंदवता आली नाही' : 'Failed to mark attendance')
      );
    } finally {
      setMarkingId(null);
    }
  };

  const activeMealForCard = mealType === 'ALL' ? getDefaultMealIST() : mealType;
  const markedCustomerIds = new Set(
    records
      .filter((r) => mealType === 'ALL' || r.mealType === activeMealForCard)
      .map((r) => r.customer?.id || r.customerId)
      .filter(Boolean)
  );
  const expectedCount = customersList.length;
  const scannedCount =
    mealType === 'ALL'
      ? records.length
      : records.filter((r) => r.mealType === activeMealForCard).length;
  const notMarkedCount = Math.max(0, expectedCount - scannedCount);
  const attendancePct =
    expectedCount > 0 ? Math.min(100, Math.round((scannedCount / expectedCount) * 100)) : 0;

  const activeMealLabel =
    activeMealForCard === 'BREAKFAST'
      ? isMarathi
        ? 'नाश्ता'
        : 'Breakfast'
      : activeMealForCard === 'LUNCH'
      ? isMarathi
        ? 'दुपारचे जेवण'
        : 'Lunch'
      : isMarathi
      ? 'रात्रीचे जेवण'
      : 'Dinner';

  const manualCandidates = customersList
    .filter((c) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        c.name?.toLowerCase().includes(q) ||
        c.customerCode?.toLowerCase().includes(q) ||
        c.phone?.includes(q)
      );
    })
    .sort((a, b) => {
      const aMarked = markedCustomerIds.has(a.id) ? 1 : 0;
      const bMarked = markedCustomerIds.has(b.id) ? 1 : 0;
      return aMarked - bMarked;
    })
    .slice(0, 12);

  // Load customers for manual entry modal
  useEffect(() => {
    if (manualModalOpen && customersList.length === 0) {
      api.get('/customers?limit=100').then((res) => {
        if (res?.data?.customers) {
          setCustomersList(res.data.customers);
          if (res.data.customers.length > 0) {
            setManualData((prev) => ({ ...prev, customerId: res.data.customers[0].id }));
          }
        }
      });
    }
  }, [manualModalOpen]);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!manualData.customerId) {
      toast.error(isMarathi ? 'कृपया ग्राहक निवडा' : 'Please select a customer');
      return;
    }

    setSubmittingManual(true);
    try {
      const res = await api.post('/attendance/manual', manualData);
      toast.success(res.message || (isMarathi ? 'हजेरी यशस्वीरित्या नोंदवली गेली!' : 'Attendance recorded successfully!'));
      setManualModalOpen(false);
      fetchAttendance();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'हजेरी नोंदवता आली नाही' : 'Failed to record attendance'));
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleDelete = async (id, name, meal) => {
    if (!window.confirm(isMarathi ? `${name} (${meal}) ची हजेरी नोंद हटवायची आहे का?` : `Delete attendance for ${name} (${meal})?`)) return;
    try {
      await api.delete(`/attendance/${id}`);
      toast.success(isMarathi ? 'हजेरी नोंद हटवण्यात आली' : 'Attendance record deleted');
      fetchAttendance();
    } catch (err) {
      toast.error(isMarathi ? 'हजेरी हटवता आली नाही' : 'Failed to delete attendance');
    }
  };

  const handleExportExcel = async () => {
    try {
      const apiPath = `/attendance/export/excel?date=${selectedDate}${mealType !== 'ALL' ? `&mealType=${mealType}` : ''}`;
      await downloadProtectedFile(apiPath, `Attendance_${selectedDate}.xlsx`);
      toast.success(isMarathi ? 'हजेरी Excel डाउनलोड सुरू झाले!' : 'Attendance Excel download started!');
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'Excel डाउनलोड करता आले नाही.' : 'Failed to export Excel.'));
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Page Title & Main Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#24352D] tracking-tight flex items-center gap-2">
            <CalendarCheck className="w-6 h-6 text-[#205D48]" />
            <span>{isMarathi ? 'दैनिक हजेरी व्यवस्थापन' : 'Daily Attendance Management'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium flex items-center gap-2 flex-wrap">
            <span>
              {isMarathi
                ? 'बारामती मेसवाला • रियल-टाइम QR स्कॅन व हजेरी नोंदी (डुप्लिकेट स्कॅन प्रतिबंधक)'
                : 'Baramati Messwala • Real-time QR scan & attendance logs'}
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {isLive ? (isMarathi ? 'थेट सिंक (Live)' : 'Live Sync') : (isMarathi ? 'कनेक्ट होत आहे' : 'Connecting')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Link
            to="/admin/qr-scanner"
            className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'QR स्कॅनर उघडा' : 'Open QR Scanner'}</span>
          </Link>

          <button
            onClick={() => setManualModalOpen(true)}
            className="min-h-[44px] px-3.5 py-2 bg-[#FAF6ED] hover:bg-[#F4F6F1] text-[#24352D] text-xs font-bold rounded-xl border border-[#EAE3D2] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'मॅन्युअल हजेरी' : 'Manual Entry'}</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-[#FAF6ED] text-[#24352D] text-xs font-bold rounded-xl border border-[#EAE3D2] flex items-center gap-1.5 transition-colors cursor-pointer"
            title={isMarathi ? 'Excel अहवाल डाउनलोड करा' : 'Export Excel report'}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isMarathi ? 'Excel निर्यात' : 'Export Excel'}</span>
          </button>
        </div>
      </div>

      {/* Meal Segmented Tabs (Breakfast | Lunch | Dinner | All) */}
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-white border border-[#EAE3D2] rounded-2xl shadow-2xs">
        {[
          { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast' },
          { id: 'LUNCH', label: isMarathi ? 'दुपार' : 'Lunch' },
          { id: 'DINNER', label: isMarathi ? 'रात्र' : 'Dinner' },
          { id: 'ALL', label: isMarathi ? 'सर्व' : 'All' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setMealType(tab.id);
              setPage(1);
            }}
            className={`min-h-[40px] px-2 py-1.5 text-xs font-extrabold rounded-xl transition-all cursor-pointer ${
              mealType === tab.id
                ? 'bg-[#1F5C3D] text-white shadow-xs'
                : 'text-[#556159] hover:text-[#25352D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Reference Screen 4: Dark Green Attendance Progress Hero Card */}
      <div className="rounded-3xl bg-[#1F5C3D] text-white p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-emerald-100/90">
              {isMarathi ? `${activeMealLabel} हजेरी` : `${activeMealLabel} served`}
            </p>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-3xl sm:text-4xl font-black tracking-tight">{scannedCount}</span>
              <span className="text-lg font-bold text-emerald-200/80">/ {expectedCount}</span>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-100 bg-white/10 px-3 py-1.5 rounded-full">
            {isMarathi ? `${notMarkedCount} बाकी` : `${notMarkedCount} not yet marked`}
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#F2B632] transition-all duration-300"
            style={{ width: `${attendancePct}%` }}
          />
        </div>

        <Link
          to="/admin/qr-scanner"
          className="w-full min-h-[46px] px-4 py-2.5 bg-[#F2B632] hover:bg-[#e5a825] text-[#123F30] text-sm font-black rounded-2xl shadow-xs flex items-center justify-center gap-2 transition-colors"
        >
          <Scan className="w-4 h-4" />
          <span>{isMarathi ? 'QR स्कॅनर उघडा' : 'Open QR Scanner'}</span>
        </Link>
      </div>

      {/* Date & Search Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-[#EAE3D2] shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Date Selector */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Calendar className="w-4 h-4 text-[#1F5C3D] shrink-0" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => { setSelectedDate(e.target.value); setPage(1); }}
            className="min-w-0 flex-1 sm:flex-none px-3 py-1.5 min-h-[42px] bg-[#F6F4EE] border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#25352D] focus:outline-none focus:border-[#1F5C3D] font-mono"
          />
          <button
            type="button"
            onClick={() => { setSelectedDate(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })); setPage(1); }}
            className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-[#1F5C3D] bg-[#FAF6ED] hover:bg-[#F6F4EE] border border-[#EAE3D2] rounded-xl transition-colors cursor-pointer"
          >
            {isMarathi ? 'आज' : 'Today'}
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={isMarathi ? 'नाव किंवा कोडने शोधा...' : 'Search by name or code...'}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full min-h-[42px] pl-10 pr-3 py-1.5 bg-[#F6F4EE] border border-[#EAE3D2] rounded-xl text-xs focus:outline-none focus:border-[#1F5C3D] font-medium text-[#25352D]"
          />
        </div>
      </div>

      {/* Mark Manually Quick Card List (Not marked first) */}
      {manualCandidates.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-black text-[#25352D]">
              {isMarathi ? 'मॅन्युअल हजेरी नोंदवा' : 'Mark manually'}
            </h2>
            <span className="text-[11px] font-bold text-[#556159]">
              {isMarathi ? 'प्रलंबित ग्राहक प्रथम' : 'Not marked first'}
            </span>
          </div>

          <div className="bg-white rounded-3xl border border-[#EAE3D2] divide-y divide-[#F3EFE6] overflow-hidden shadow-2xs">
            {manualCandidates.map((c) => {
              const isMarked = markedCustomerIds.has(c.id);
              const isBusy = markingId === c.id;
              return (
                <div key={c.id} className="p-3.5 sm:px-5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#EAF4EE] text-[#1F5C3D] font-black text-sm flex items-center justify-center shrink-0">
                      {c.name?.charAt(0)?.toUpperCase() || 'C'}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#25352D] truncate">{c.name}</div>
                      <div className="text-[11px] font-mono text-[#556159] truncate">{c.customerCode}</div>
                    </div>
                  </div>
                  {isMarked ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-extrabold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isMarathi ? 'उपस्थित' : 'Present'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleQuickMarkPresent(c)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1F5C3D] hover:bg-[#17482f] text-white text-xs font-extrabold shrink-0 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isBusy ? '...' : isMarathi ? 'उपस्थित नोंदवा' : 'Mark present'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Attendance Records Table & Mobile Cards */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-4">
            <AttendanceSkeleton />
          </div>
        ) : records.length > 0 ? (
          <>
            {/* Mobile Cards View (sm:hidden) */}
            <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
              {records.map((r) => (
                <div key={r.id} className="pt-3 first:pt-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{r.customer?.name}</div>
                      <Link
                        to={`/admin/customers/${r.customer?.id}`}
                        className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded inline-block mt-0.5"
                      >
                        {r.customer?.customerCode}
                      </Link>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                        r.mealType === 'BREAKFAST'
                          ? 'bg-orange-50 text-orange-700'
                          : r.mealType === 'LUNCH'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      {r.mealType === 'BREAKFAST' && <Coffee className="w-3 h-3" />}
                      {r.mealType === 'LUNCH' && <Utensils className="w-3 h-3" />}
                      {r.mealType === 'DINNER' && <Moon className="w-3 h-3" />}
                      {r.mealType === 'BREAKFAST' ? (isMarathi ? 'नाश्ता' : 'Breakfast') : r.mealType === 'LUNCH' ? (isMarathi ? 'दुपार' : 'Lunch') : (isMarathi ? 'रात्र' : 'Dinner')}
                    </span>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs flex items-center justify-between text-slate-500">
                    <span className="font-mono font-semibold">
                      {new Date(r.scanTime).toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                    <span className="text-[11px]">
                      {r.method === 'CUSTOMER_SCANS_MESS' ? (isMarathi ? 'मेस QR' : 'Mess QR') : r.method === 'STAFF_SCANS_CUSTOMER' ? (isMarathi ? 'काउंटर स्कॅन' : 'Counter Scan') : (isMarathi ? 'मॅन्युअल' : 'Manual')}
                    </span>
                    <button
                      onClick={() => handleDelete(r.id, r.customer?.name, r.mealType)}
                      className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                      title={isMarathi ? 'हटवा' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View (hidden sm:block) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-5">{isMarathi ? 'ग्राहक कोड' : 'Customer Code'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'सभासदाचे नाव' : 'Member Name'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'जेवणाचा प्रकार' : 'Meal Type'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'स्कॅन वेळ' : 'Scan Time'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'पद्धत' : 'Method'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'नोंदणीकर्ता' : 'Recorded By'}</th>
                    <th className="py-3 px-5 text-right">{isMarathi ? 'कृती' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5 font-bold font-mono text-blue-700">
                        <Link to={`/admin/customers/${r.customer?.id}`} className="hover:underline">
                          {r.customer?.customerCode}
                        </Link>
                      </td>
                      <td className="py-3.5 px-5 font-bold text-slate-900">
                        {r.customer?.name}
                      </td>
                      <td className="py-3.5 px-5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          r.mealType === 'BREAKFAST'
                            ? 'bg-orange-50 text-orange-700'
                            : r.mealType === 'LUNCH'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}>
                          {r.mealType === 'BREAKFAST' && <Coffee className="w-3 h-3" />}
                          {r.mealType === 'LUNCH' && <Utensils className="w-3 h-3" />}
                          {r.mealType === 'DINNER' && <Moon className="w-3 h-3" />}
                          {r.mealType === 'BREAKFAST' ? (isMarathi ? 'नाश्ता' : 'Breakfast') : r.mealType === 'LUNCH' ? (isMarathi ? 'दुपार' : 'Lunch') : (isMarathi ? 'रात्र' : 'Dinner')}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 font-mono">
                        {new Date(r.scanTime).toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                      <td className="py-3.5 px-5 text-slate-500 text-[11px]">
                        {r.method === 'CUSTOMER_SCANS_MESS' ? (isMarathi ? 'मेस QR स्कॅन' : 'Mess QR Scan') : r.method === 'STAFF_SCANS_CUSTOMER' ? (isMarathi ? 'काउंटर स्कॅन' : 'Counter Scan') : (isMarathi ? 'मॅन्युअल नोंद' : 'Manual Entry')}
                      </td>
                      <td className="py-3.5 px-5 text-slate-500">
                        {r.scannedByStaff ? `${r.scannedByStaff.name}` : (isMarathi ? 'स्वयं / सिस्टीम' : 'Self / System')}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          onClick={() => handleDelete(r.id, r.customer?.name, r.mealType)}
                          className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title={isMarathi ? 'हजेरी नोंद हटवा' : 'Delete attendance record'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="text-center py-16 space-y-2">
            <CalendarCheck className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-500">
              {isMarathi
                ? `${selectedDate} रोजीच्या (${mealType}) हजेरी नोंदी आढळल्या नाहीत.`
                : `No attendance records found for ${selectedDate} (${mealType}).`}
            </p>
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{isMarathi ? `पान ${page} / ${pagination.totalPages}` : `Page ${page} / ${pagination.totalPages}`}</span>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg font-semibold"
              >
                {isMarathi ? 'मागे' : 'Prev'}
              </button>
              <button
                disabled={page >= pagination.totalPages}
                onClick={() => setPage(page + 1)}
                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg font-semibold"
              >
                {isMarathi ? 'पुढे' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manual Attendance Modal */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isMarathi ? 'मॅन्युअल हजेरी नोंदवा' : 'Record Manual Attendance'}
              </h3>
              <button onClick={() => setManualModalOpen(false)} aria-label={isMarathi ? 'बंद करा' : 'Close'} className="text-slate-600 hover:text-slate-800 cursor-pointer">✕</button>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'ग्राहक निवडा *' : 'Select Customer *'}
                </label>
                <select
                  value={manualData.customerId}
                  onChange={(e) => setManualData({ ...manualData, customerId: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-semibold"
                >
                  {customersList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customerCode}) — {c.phone}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">{isMarathi ? 'जेवणाचा प्रकार' : 'Meal Type'}</label>
                  <select
                    value={manualData.mealType}
                    onChange={(e) => setManualData({ ...manualData, mealType: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-semibold"
                  >
                    <option value="BREAKFAST">{isMarathi ? 'सकाळचा नाश्ता' : 'Breakfast'}</option>
                    <option value="LUNCH">{isMarathi ? 'दुपारचे जेवण' : 'Lunch'}</option>
                    <option value="DINNER">{isMarathi ? 'रात्रीचे जेवण' : 'Dinner'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">{isMarathi ? 'तारीख' : 'Date'}</label>
                  <input
                    type="date"
                    value={manualData.date}
                    onChange={(e) => setManualData({ ...manualData, date: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">{isMarathi ? 'नोंद / कारण' : 'Notes / Reason'}</label>
                <input
                  type="text"
                  placeholder={isMarathi ? 'उदा. फोन बंद होता, व्यवस्थापकाने प्रत्यक्ष नोंदवले' : 'e.g. Marked manually by admin'}
                  value={manualData.notes}
                  onChange={(e) => setManualData({ ...manualData, notes: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setManualModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700"
                >
                  {isMarathi ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submittingManual}
                  className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl font-bold shadow-xs disabled:opacity-75"
                >
                  {submittingManual ? (isMarathi ? 'नोंद होत आहे...' : 'Saving...') : (isMarathi ? 'हजेरी जतन करा' : 'Save Attendance')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
