import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import { ReportsAnalyticsCharts } from '../../components/admin/ReportsAnalyticsCharts';
import { useLanguage } from '../../context/LanguageContext';

const REPORT_CATALOG = [
  { id: 'daily-collection', labelMr: 'दैनिक वसुली (Daily Collection)', labelEn: 'Daily Collection' },
  { id: 'monthly-revenue', labelMr: 'मासिक महसूल (Monthly Revenue)', labelEn: 'Monthly Revenue' },
  { id: 'outstanding-payments', labelMr: 'थकबाकी अहवाल (Outstanding)', labelEn: 'Outstanding Payments' },
  { id: 'payment-verification', labelMr: 'पेमेंट पडताळणी (Verification)', labelEn: 'Payment Verification' },
  { id: 'customers', labelMr: 'ग्राहक अहवाल (Customers)', labelEn: 'Customers Report' },
  { id: 'daily-attendance', labelMr: 'दैनिक हजेरी (Daily Attendance)', labelEn: 'Daily Attendance' },
  { id: 'meal-attendance', labelMr: 'जेवणनिहाय हजेरी (Meal Attendance)', labelEn: 'Meal Attendance' },
  { id: 'subscriptions', labelMr: 'सबस्क्रिप्शन (Subscriptions)', labelEn: 'Subscriptions' },
  { id: 'subscription-expiry', labelMr: 'सबस्क्रिप्शन समाप्ती (Expiry)', labelEn: 'Subscription Expiry' },
  { id: 'extra-meals', labelMr: 'अतिरिक्त जेवण (Extra Meals)', labelEn: 'Extra Meals' },
  { id: 'meal-skips', labelMr: 'जेवण सुट्टी (Meal Skips)', labelEn: 'Meal Skips' },
  { id: 'feedback-complaints', labelMr: 'तक्रारी व अभिप्राय (Feedback)', labelEn: 'Feedback & Complaints' },
];

const DATE_PRESETS = [
  { id: 'today', labelMr: 'आज', labelEn: 'Today' },
  { id: 'yesterday', labelMr: 'काल', labelEn: 'Yesterday' },
  { id: 'last_7_days', labelMr: 'मागील ७ दिवस', labelEn: 'Last 7 Days' },
  { id: 'current_month', labelMr: 'हा महिना', labelEn: 'This Month' },
  { id: 'previous_month', labelMr: 'मागील महिना', labelEn: 'Last Month' },
  { id: 'last_6_months', labelMr: 'मागील ६ महिने', labelEn: 'Last 6 Months' },
  { id: 'custom', labelMr: 'कस्टम', labelEn: 'Custom' },
];

const getTodayISTStr = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const ReportsPage = () => {
  const { isMarathi } = useLanguage();
  const [preset, setPreset] = useState('current_month');
  const [startDate, setStartDate] = useState(() => {
    const today = getTodayISTStr();
    return `${today.slice(0, 8)}01`;
  });
  const [endDate, setEndDate] = useState(() => getTodayISTStr());
  const [selectedType, setSelectedType] = useState('daily-collection');
  const [page, setPage] = useState(1);

  const [report, setReport] = useState(null);
  const [tableData, setTableData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState('');
  const [tableLoading, setTableLoading] = useState(true);
  const [exporting, setExporting] = useState(null);

  const isInvalidCustomRange = preset === 'custom' && startDate && endDate && startDate > endDate;

  const fetchAnalytics = useCallback(async () => {
    if (isInvalidCustomRange) {
      setAnalyticsError(
        isMarathi
          ? 'सुरुवात तारीख शेवटच्या तारखेपेक्षा मोठी असू शकत नाही.'
          : 'Start date cannot exceed end date.'
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    setAnalyticsError('');
    try {
      const res = await api.get('/reports/analytics', {
        params: { preset, startDate, endDate },
      });
      if (res?.data) {
        setReport(res.data);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        (isMarathi ? 'अहवाल माहिती लोड करता आली नाही' : 'Failed to load analytics report');
      setAnalyticsError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, isInvalidCustomRange, isMarathi]);

  const fetchBusinessReport = useCallback(async () => {
    if (isInvalidCustomRange) {
      setTableLoading(false);
      return;
    }
    setTableLoading(true);
    try {
      const res = await api.get('/reports/business', {
        params: { type: selectedType, preset, startDate, endDate, page, limit: 20 },
      });
      if (res?.data) {
        setTableData(res.data);
      }
    } catch {
      toast.error(isMarathi ? 'तपशीलवार अहवाल लोड करता आला नाही' : 'Failed to load detailed report');
    } finally {
      setTableLoading(false);
    }
  }, [selectedType, preset, startDate, endDate, page, isInvalidCustomRange, isMarathi]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  useEffect(() => {
    fetchBusinessReport();
  }, [fetchBusinessReport]);

  const handlePresetChange = (newPreset) => {
    setPreset(newPreset);
    setPage(1);
  };

  const handleExport = async (format, typeOverride = selectedType) => {
    const ext = format === 'csv' ? 'csv' : format === 'pdf' ? 'pdf' : 'xlsx';
    const endpoint = format === 'csv' ? 'csv' : format === 'pdf' ? 'pdf' : 'excel';
    setExporting(`${format}-${typeOverride}`);
    try {
      const apiPath = `/reports/export/${endpoint}?type=${encodeURIComponent(typeOverride)}&preset=${encodeURIComponent(preset)}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
      await downloadProtectedFile(apiPath, `MessMate_${typeOverride}_${startDate}_${endDate}.${ext}`);
      toast.success(
        isMarathi
          ? `${ext.toUpperCase()} अहवाल डाउनलोड सुरू झाले!`
          : `${ext.toUpperCase()} report download started!`
      );
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'अहवाल डाउनलोड करता आला नाही.' : 'Failed to download report.'));
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#24352D] tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#205D48] shrink-0" />
            <span>{isMarathi ? 'मेस व्यवसाय अहवाल व ॲनालिटिक्स' : 'Mess Business Reports & Analytics'}</span>
          </h1>
          <p className="text-xs text-[#556159] font-medium">
            {isMarathi
              ? 'बारामती मेसवाला • १२ व्यवसाय अहवाल, अचूक तारीख फिल्टर आणि Excel / CSV / PDF निर्यात'
              : 'Baramati Messwala • 12 business reports, date filters, and Excel / CSV / PDF export'}
          </p>
        </div>

        {/* Date Presets & Custom Picker */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto max-w-full">
          <div className="flex flex-wrap gap-1.5">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetChange(p.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  preset === p.id
                    ? 'bg-[#205D48] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-[#FAF6ED]'
                }`}
              >
                {isMarathi ? p.labelMr : p.labelEn}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs w-full sm:w-auto max-w-full">
            <Calendar className="w-4 h-4 text-[#205D48] shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset('custom');
                setPage(1);
                setStartDate(e.target.value);
              }}
              className="min-w-0 flex-1 sm:flex-none px-2 py-1.5 min-h-[36px] bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-semibold"
            />
            <span className="text-xs text-slate-600 font-semibold">{isMarathi ? 'ते' : 'to'}</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset('custom');
                setPage(1);
                setEndDate(e.target.value);
              }}
              className="min-w-0 flex-1 sm:flex-none px-2 py-1.5 min-h-[36px] bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-semibold"
            />
          </div>
        </div>
      </div>

      {/* Analytics KPI Summary Cards */}
      {loading && !report ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-4 animate-pulse motion-reduce:animate-none">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-stone-200/80 rounded-2xl p-4 space-y-2">
              <div className="h-3 w-20 rounded bg-stone-200" />
              <div className="h-6 w-16 rounded bg-[#FAF6ED]" />
            </div>
          ))}
        </div>
      ) : report?.summary ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-4 min-w-0 max-w-full">
          <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block break-words">
              {isMarathi ? 'एकूण जमा महसूल' : 'Total Collected Revenue'}
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-700 break-words">
              ₹{Number(report.summary.totalRevenue ?? 0).toLocaleString('en-IN')}
            </div>
            <p className="text-[10px] text-slate-600 font-medium">
              {isMarathi ? 'प्रत्यक्ष प्रमाणित रोख + UPI' : 'Verified Cash + UPI payments'}
            </p>
          </div>

          <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block break-words">
              {isMarathi ? 'एकूण हजेरी नोंदी' : 'Total Attendance'}
            </span>
            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
              {Number(report.summary.totalAttendance ?? 0)}
            </div>
            <p className="text-[10px] text-slate-600 font-medium break-words">
              {isMarathi
                ? `नाश्ता: ${Number(report.summary.breakfastCount ?? 0)} | दुपार: ${Number(report.summary.lunchCount ?? 0)} | रात्र: ${Number(report.summary.dinnerCount ?? 0)}`
                : `Breakfast: ${Number(report.summary.breakfastCount ?? 0)} | Lunch: ${Number(report.summary.lunchCount ?? 0)} | Dinner: ${Number(report.summary.dinnerCount ?? 0)}`}
            </p>
          </div>

          <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block break-words">
              {isMarathi ? 'मंजूर अतिरिक्त जेवणे' : 'Approved Extra Meals'}
            </span>
            <div className="text-xl sm:text-2xl font-black text-blue-700 font-mono">
              {Number(report.summary.totalExtraMeals ?? 0)}
            </div>
            <p className="text-[10px] text-slate-600 font-medium">
              {isMarathi ? 'बिलिंगमध्ये समाविष्ट केलेले' : 'Included in billing'}
            </p>
          </div>

          <div className="min-w-0 max-w-full bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block break-words">
              {isMarathi ? 'नवीन ग्राहक नोंदणी' : 'New Customer Registrations'}
            </span>
            <div className="text-xl sm:text-2xl font-black text-indigo-700 font-mono">
              {Number(report.summary.newCustomers ?? 0)}
            </div>
            <p className="text-[10px] text-slate-600 font-medium">
              {isMarathi ? 'या कालावधीत जोडलेले सभासद' : 'Members joined in period'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Recharts Visualizations: Meals per Day, Lunch vs Dinner, Monthly Revenue */}
      <ReportsAnalyticsCharts
        report={report}
        loading={loading}
        error={analyticsError}
        onRetry={fetchAnalytics}
        onSelectSixMonths={() => handlePresetChange('last_6_months')}
      />

      {/* 12 Business Reports Selector + Live Table + Excel/CSV/PDF Export */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-2xs space-y-4 min-w-0 max-w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <label className="text-xs font-bold text-slate-700">
              {isMarathi ? 'अहवाल निवडा:' : 'Select Report:'}
            </label>
            <select
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-[#FAF6ED] border border-[#EAE3D2] rounded-xl text-xs font-bold text-[#205D48] min-h-[40px]"
            >
              {REPORT_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {isMarathi ? item.labelMr : item.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              disabled={Boolean(exporting)}
              className="px-3 py-2 min-h-[40px] bg-[#205D48] hover:bg-[#194b3a] text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-75"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={Boolean(exporting)}
              className="px-3 py-2 min-h-[40px] bg-[#FAF6ED] hover:bg-[#EAE3D2] text-[#205D48] border border-[#EAE3D2] font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-75"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={Boolean(exporting)}
              className="px-3 py-2 min-h-[40px] bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-75"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* Live Data Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          {tableLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>{isMarathi ? 'अहवाल लोड होत आहे...' : 'Loading report...'}</span>
            </div>
          ) : !tableData?.rows?.length ? (
            <div className="p-8 text-center text-xs font-semibold text-slate-500">
              {isMarathi ? 'निवडलेल्या कालावधीत कोणतीही नोंद उपलब्ध नाही.' : 'No records found for the selected period.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF6ED] text-[#24352D] border-b border-slate-200">
                  {tableData.columns.map((col) => (
                    <th key={col} className="px-3 py-2.5 font-extrabold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {tableData.columns.map((col) => (
                      <td key={col} className="px-3 py-2.5 text-slate-700 whitespace-nowrap font-medium">
                        {String(row[col] ?? '-')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {tableData?.pagination && tableData.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
            <span>
              {isMarathi
                ? `एकूण नोंदी: ${tableData.pagination.total} | पृष्ठ ${tableData.pagination.page} / ${tableData.pagination.totalPages}`
                : `Total records: ${tableData.pagination.total} | Page ${tableData.pagination.page} / ${tableData.pagination.totalPages}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-75 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= tableData.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-75 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
