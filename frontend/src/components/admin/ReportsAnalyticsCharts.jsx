import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Utensils, IndianRupee, PieChart as PieIcon, AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const ChartEmptyState = ({ icon: Icon, title, subtitle }) => (
  <div className="h-64 flex flex-col items-center justify-center text-center px-4 rounded-2xl bg-[#F4F6F1] border border-dashed border-[#EAE3D2] space-y-1.5">
    <Icon className="w-7 h-7 text-[#556159]" />
    <p className="text-xs font-extrabold text-[#24352D]">{title}</p>
    <p className="text-[11px] font-medium text-[#556159] max-w-xs">{subtitle}</p>
  </div>
);

export const ReportsAnalyticsCharts = ({
  report,
  loading,
  error,
  onRetry,
  onSelectSixMonths,
}) => {
  const { isMarathi } = useLanguage();

  if (loading && !report) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse motion-reduce:animate-none">
        <div className="lg:col-span-7 h-80 rounded-2xl bg-white border border-stone-200 p-5" />
        <div className="lg:col-span-5 h-80 rounded-2xl bg-white border border-stone-200 p-5" />
        <div className="lg:col-span-12 h-80 rounded-2xl bg-white border border-stone-200 p-5" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-[#B8322C] font-bold">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
        {typeof onRetry === 'function' && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-rose-300 text-xs font-extrabold text-[#B8322C] hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
          </button>
        )}
      </div>
    );
  }

  const dailyMeals = Array.isArray(report?.dailyMeals) ? report.dailyMeals : [];
  const monthlyRevenueRaw = Array.isArray(report?.monthlyRevenue) ? report.monthlyRevenue : [];
  const monthlyRevenue = monthlyRevenueRaw.map((m) => ({
    ...m,
    displayLabel: isMarathi ? m.labelMr || m.label : m.label,
  }));

  const lunchVsDinner = report?.lunchVsDinner || {
    lunchCount: 0,
    dinnerCount: 0,
    totalCount: 0,
    lunchPercentage: 0,
    dinnerPercentage: 0,
  };

  const totalServedMealsInDaily = dailyMeals.reduce((sum, d) => sum + Number(d.total || 0), 0);
  const totalRevenueInMonths = monthlyRevenue.reduce((sum, m) => sum + Number(m.revenue || 0), 0);
  const lvdChartData = [
    {
      name: isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch',
      value: Number(lunchVsDinner.lunchCount || 0),
      percentage: Number(lunchVsDinner.lunchPercentage || 0),
      color: '#205D48',
    },
    {
      name: isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner',
      value: Number(lunchVsDinner.dinnerCount || 0),
      percentage: Number(lunchVsDinner.dinnerPercentage || 0),
      color: '#E8A33A',
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0 max-w-full">
      {/* 1. Meals Per Day (Bar Chart) */}
      <section
        aria-label={isMarathi ? 'दैनिक जेवण संख्या' : 'Meals per Day'}
        className="lg:col-span-7 bg-white rounded-3xl p-4 sm:p-5 border border-[#EAE3D2] shadow-2xs space-y-3 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#24352D] flex items-center gap-2">
              <Utensils className="w-4 h-4 text-[#205D48]" />
              <span>{isMarathi ? 'दररोज दिलेली जेवणे (Meals per Day)' : 'Meals Served per Day'}</span>
            </h2>
            <p className="text-[11px] font-medium text-[#556159]">
              {isMarathi
                ? 'प्रत्यक्ष प्रमाणित हजेरी (IST) • स्किप व रद्द जेवणे वगळलेली'
                : 'Verified served attendance (IST) • Skipped & unverified excluded'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#EAE3D2] text-xs font-extrabold text-[#205D48] font-mono">
            {isMarathi ? `एकूण: ${totalServedMealsInDaily}` : `Total: ${totalServedMealsInDaily}`}
          </span>
        </div>

        {dailyMeals.length === 0 || totalServedMealsInDaily === 0 ? (
          <ChartEmptyState
            icon={Utensils}
            title={isMarathi ? 'निवडलेल्या तारखांत जेवण नोंद नाही' : 'No meals served in selected range'}
            subtitle={
              isMarathi
                ? 'या कालावधीत दुपार किंवा रात्रीच्या जेवणाची प्रमाणित हजेरी आढळली नाही.'
                : 'No verified Lunch or Dinner attendance records found for this date range.'
            }
          />
        ) : (
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyMeals} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE3D2" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#556159', fontWeight: 600 }}
                  axisLine={{ stroke: '#EAE3D2' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#556159', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #EAE3D2',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                <Bar
                  dataKey="lunch"
                  name={isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch'}
                  stackId="meals"
                  fill="#205D48"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="dinner"
                  name={isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner'}
                  stackId="meals"
                  fill="#E8A33A"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 3. Lunch vs Dinner Comparison */}
      <section
        aria-label={isMarathi ? 'दुपार विरुद्ध रात्रीचे जेवण' : 'Lunch vs Dinner Comparison'}
        className="lg:col-span-5 bg-white rounded-3xl p-4 sm:p-5 border border-[#EAE3D2] shadow-2xs space-y-3 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#24352D] flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-[#205D48]" />
              <span>{isMarathi ? 'दुपार वि. रात्र तुलना (Lunch vs Dinner)' : 'Lunch vs Dinner Share'}</span>
            </h2>
            <p className="text-[11px] font-medium text-[#556159]">
              {isMarathi
                ? 'निवडलेल्या कालावधीतील प्रमाणित जेवण विभागणी'
                : 'Served meal share in selected date range'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#EAE3D2] text-xs font-extrabold text-[#24352D] font-mono">
            {lunchVsDinner.totalCount}
          </span>
        </div>

        {lunchVsDinner.totalCount === 0 ? (
          <ChartEmptyState
            icon={PieIcon}
            title={isMarathi ? 'तुलना माहिती उपलब्ध नाही' : 'No Lunch/Dinner data'}
            subtitle={
              isMarathi
                ? 'तुलना पाहण्यासाठी प्रमाणित जेवण हजेरी असलेला कालावधी निवडा.'
                : 'Select a date range with verified Lunch or Dinner attendance.'
            }
          />
        ) : (
          <div className="space-y-3">
            <div className="h-44 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={lvdChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {lvdChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name, item) => [
                      `${val} (${item?.payload?.percentage ?? 0}%)`,
                      name,
                    ]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #EAE3D2',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#F0F6F2] border border-[#CCE6D8] p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold text-[#1A6B48]">
                  {isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch'}
                </div>
                <div className="text-base font-black text-[#123F30] font-mono">
                  {lunchVsDinner.lunchCount}{' '}
                  <span className="text-xs font-extrabold">({lunchVsDinner.lunchPercentage}%)</span>
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold text-[#78350F]">
                  {isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner'}
                </div>
                <div className="text-base font-black text-[#78350F] font-mono">
                  {lunchVsDinner.dinnerCount}{' '}
                  <span className="text-xs font-extrabold">({lunchVsDinner.dinnerPercentage}%)</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Monthly Revenue Trend */}
      <section
        aria-label={isMarathi ? 'मासिक प्रमाणित महसूल' : 'Monthly Revenue Trend'}
        className="lg:col-span-12 bg-white rounded-3xl p-4 sm:p-5 border border-[#EAE3D2] shadow-2xs space-y-3 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#24352D] flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-[#1A6B48]" />
              <span>{isMarathi ? 'मासिक प्रमाणित महसूल कल (Monthly Revenue)' : 'Monthly Confirmed Revenue Trend'}</span>
            </h2>
            <p className="text-[11px] font-medium text-[#556159]">
              {isMarathi
                ? 'फक्त प्रमाणित (VERIFIED) रोख + UPI पेमेंट्स • प्रलंबित व नाकारलेले पेमेंट वगळलेले (दुहेरी मोजणी नाही)'
                : 'VERIFIED Cash + UPI payments only • Pending, rejected & invoice totals excluded'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {monthlyRevenue.length <= 1 && typeof onSelectSixMonths === 'function' && (
              <button
                type="button"
                onClick={onSelectSixMonths}
                className="px-2.5 py-1.5 rounded-lg bg-[#FAF6ED] border border-[#EAE3D2] text-[11px] font-extrabold text-[#205D48] hover:bg-[#EAE3D2] cursor-pointer"
              >
                {isMarathi ? '६ महिन्यांचा कल पहा' : 'Show 6-Month Trend'}
              </button>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-[#F0F6F2] border border-[#CCE6D8] text-xs font-extrabold text-[#1A6B48] font-mono">
              {formatINR(totalRevenueInMonths)}
            </span>
          </div>
        </div>

        {monthlyRevenue.length === 0 || totalRevenueInMonths === 0 ? (
          <ChartEmptyState
            icon={IndianRupee}
            title={isMarathi ? 'या कालावधीत प्रमाणित महसूल नाही' : 'No verified revenue in selected range'}
            subtitle={
              isMarathi
                ? 'निवडलेल्या तारखांत प्रमाणित (Verified) पेमेंट नोंदी आढळल्या नाहीत.'
                : 'No VERIFIED payment collections were recorded in this date range.'
            }
          />
        ) : (
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyRevenue} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE3D2" vertical={false} />
                <XAxis
                  dataKey="displayLabel"
                  tick={{ fontSize: 11, fill: '#556159', fontWeight: 600 }}
                  axisLine={{ stroke: '#EAE3D2' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                  tick={{ fontSize: 11, fill: '#556159', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  formatter={(value) => [formatINR(value), isMarathi ? 'प्रमाणित महसूल' : 'Verified Revenue']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #EAE3D2',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name={isMarathi ? 'प्रमाणित महसूल (₹)' : 'Verified Revenue (₹)'}
                  stroke="#1A6B48"
                  strokeWidth={2.5}
                  fill="#205D48"
                  fillOpacity={0.14}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
};
