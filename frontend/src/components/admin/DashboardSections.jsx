import React from 'react';
import { Link } from 'react-router-dom';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '../../utils/date';
import {
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Users,
  CalendarCheck,
  IndianRupee,
  Clock,
  QrCode,
  UserPlus,
  CreditCard,
  UtensilsCrossed,
  ClipboardCheck,
  UserCog,
  TrendingUp,
  Sun,
  Moon,
  Search,
  ChevronRight,
  MessageCircle,
  CalendarClock,
  Star,
  CalendarOff,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

export const formatCurrencyIN = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

export const formatDateIST = (dateInput) => {
  return formatDateDDMMYYYY(dateInput, '-');
};

export const formatTimeIST = (dateInput) => {
  return formatDateTimeDDMMYYYY(dateInput, '');
};

export const getStatusBadgeStyle = (status) => {
  switch (status) {
    case 'ACTIVE':
    case 'APPROVED':
    case 'VERIFIED':
      return 'bg-emerald-100 text-[#123F30] border-emerald-200';
    case 'PENDING_APPROVAL':
    case 'PENDING':
    case 'PAUSED':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'EXPIRED':
    case 'INACTIVE':
    case 'REJECTED':
    case 'SUSPENDED':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
};

export const getStatusLabel = (status, isMarathi) => {
  const map = {
    ACTIVE: isMarathi ? 'सक्रिय' : 'Active',
    APPROVED: isMarathi ? 'मंजूर' : 'Approved',
    PENDING_APPROVAL: isMarathi ? 'प्रलंबित' : 'Pending',
    PENDING: isMarathi ? 'प्रलंबित' : 'Pending',
    PAUSED: isMarathi ? 'पॉज' : 'Paused',
    EXPIRED: isMarathi ? 'मुदत संपलेली' : 'Expired',
    INACTIVE: isMarathi ? 'निष्क्रिय' : 'Inactive',
    REJECTED: isMarathi ? 'नाकारले' : 'Rejected',
    VERIFIED: isMarathi ? 'प्रमाणित' : 'Verified',
    SUSPENDED: isMarathi ? 'स्थगित' : 'Suspended',
    CANCELLED: isMarathi ? 'रद्द' : 'Cancelled',
  };
  return map[status] || status;
};

export const getLocalizedPlanName = (planName, isMarathi) => {
  if (!planName) return isMarathi ? 'मेस प्लॅन' : 'Mess Plan';
  const raw = String(planName).trim();
  const normalized = raw.toLowerCase();
  if (normalized === '1 time meal plan') {
    return isMarathi ? '१ वेळचा जेवण प्लॅन' : '1 Time Meal Plan';
  }
  if (normalized === '2 time meal plan') {
    return isMarathi ? '२ वेळचा जेवण प्लॅन' : '2 Time Meal Plan';
  }
  if (normalized === 'weekly trial pack') {
    return isMarathi ? 'साप्ताहिक ट्रायल पॅक' : 'Weekly Trial Pack';
  }
  return raw;
};

/**
 * Section 4: 4 Core Business KPI Cards (Mobile Horizontal Carousel -> Desktop Grid)
 */
export const BusinessKpiCards = ({ kpis, outstandingCount, isMarathi }) => {
  const cards = [
    {
      title: isMarathi ? 'एकूण सक्रिय ग्राहक' : 'Active Customers',
      value: kpis?.activeCustomers ?? kpis?.totalApprovedCustomers ?? 0,
      sub: isMarathi
        ? `मंजूर: ${kpis?.totalApprovedCustomers || 0} • एकूण: ${kpis?.totalCustomers || 0}`
        : `Approved: ${kpis?.totalApprovedCustomers || 0} • Total: ${kpis?.totalCustomers || 0}`,
      cta: isMarathi ? 'ग्राहक यादी' : 'Customers',
      to: '/admin/customers',
      icon: Users,
      cardClass: 'bg-[#F0F6F2] border-[#CCE6D8] hover:border-[#205D48]',
      iconClass: 'bg-[#205D48] text-white',
      valueClass: 'text-[#123F30]',
      ctaClass: 'text-[#205D48]',
    },
    {
      title: isMarathi ? 'आजची हजेरी' : "Today's Attendance",
      value: kpis?.todayAttendance ?? kpis?.todayTotalAttendance ?? 0,
      sub: isMarathi
        ? `दुपार: ${kpis?.todayLunch || 0} | रात्री: ${kpis?.todayDinner || 0}`
        : `Lunch: ${kpis?.todayLunch || 0} | Dinner: ${kpis?.todayDinner || 0}`,
      cta: isMarathi ? 'हजेरी पहा' : 'Attendance',
      to: '/admin/attendance',
      icon: CalendarCheck,
      cardClass: 'bg-white border-[#EAE3D2] hover:border-[#205D48]',
      iconClass: 'bg-[#F0F6F2] text-[#205D48] border border-[#DDF1E7]',
      valueClass: 'text-[#123F30]',
      ctaClass: 'text-[#205D48]',
    },
    {
      title: isMarathi ? 'एकूण बाकी रक्कम' : 'Outstanding Due',
      value: formatCurrencyIN(kpis?.pendingPayments || 0),
      sub: isMarathi
        ? `${kpis?.pendingCustomersCount ?? outstandingCount} ग्राहकांकडे येणे बाकी`
        : `${kpis?.pendingCustomersCount ?? outstandingCount} pending accounts`,
      cta: isMarathi ? 'पेमेंट तपासा' : 'Payments',
      to: '/admin/payment-management',
      icon: IndianRupee,
      cardClass: 'bg-[#FFF7ED] border-[#FED7AA] hover:border-[#C2410C]',
      iconClass: 'bg-[#FDBA74]/40 text-[#9A3412]',
      valueClass: 'text-[#9A3412]',
      ctaClass: 'text-[#9A3412]',
    },
    {
      title: isMarathi ? 'संपणारे सबस्क्रिप्शन' : 'Expiring Plans',
      value: kpis?.expiringSubscriptions ?? 0,
      sub: isMarathi
        ? `पुढील ७ दिवसांत • सक्रिय: ${kpis?.activeSubscriptions || 0}`
        : `Next 7 days • Active: ${kpis?.activeSubscriptions || 0}`,
      cta: isMarathi ? 'सबस्क्रिप्शन' : 'Subscriptions',
      to: '/admin/subscriptions',
      icon: Clock,
      cardClass: 'bg-[#FFFBEB] border-[#FDE68A] hover:border-[#D97706]',
      iconClass: 'bg-[#FFC94A]/45 text-[#123F30]',
      valueClass: 'text-[#78350F]',
      ctaClass: 'text-[#92400E]',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mobile-cards-scroll admin-kpi-carousel">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.to}
            to={card.to}
            className={`rounded-2xl border p-3.5 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between min-h-[124px] sm:min-h-[144px] min-w-0 group ${card.cardClass}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-extrabold text-stone-600 leading-snug">{card.title}</span>
              <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${card.iconClass}`}>
                <Icon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </div>
            </div>
            <div className="mt-2.5">
              <div className={`text-2xl sm:text-3xl font-black tracking-tight leading-none ${card.valueClass}`}>
                {card.value}
              </div>
              <div className="flex items-center justify-between gap-2 mt-2 text-[11px] font-semibold text-stone-500">
                <span className="truncate">{card.sub}</span>
                <span className={`font-extrabold shrink-0 inline-flex items-center gap-0.5 ${card.ctaClass}`}>
                  {card.cta} →
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
};

/**
 * Section 5: 6 Quick Actions (2-col mobile, 3-col tablet, 6-col desktop)
 */
export const QuickActionsGrid = ({ isMarathi }) => {
  const actions = [
    {
      title: isMarathi ? 'नवीन ग्राहक जोडा' : 'Add Customer',
      desc: isMarathi ? 'नवीन सभासद नोंदणी' : 'Register member',
      to: '/admin/customers?action=new',
      icon: UserPlus,
      iconBg: 'bg-[#205D48]/10 text-[#205D48] group-hover:bg-[#205D48] group-hover:text-white',
    },
    {
      title: isMarathi ? 'QR स्कॅन करा' : 'Scan QR',
      desc: isMarathi ? 'तात्काळ हजेरी नोंद' : 'Mark attendance',
      to: '/admin/qr-scanner',
      icon: QrCode,
      iconBg: 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white',
    },
    {
      title: isMarathi ? 'पेमेंट तपासा' : 'Check Payments',
      desc: isMarathi ? 'पावती व थकबाकी' : 'Verify & dues',
      to: '/admin/payment-management',
      icon: CreditCard,
      iconBg: 'bg-amber-50 text-amber-800 group-hover:bg-amber-600 group-hover:text-white',
    },
    {
      title: isMarathi ? 'आजचा मेनू अपडेट करा' : 'Update Menu',
      desc: isMarathi ? 'दुपार व रात्रीचा मेनू' : 'Lunch & dinner dishes',
      to: '/admin/menu',
      icon: UtensilsCrossed,
      iconBg: 'bg-orange-50 text-orange-700 group-hover:bg-orange-600 group-hover:text-white',
    },
    {
      title: isMarathi ? 'हजेरी व्यवस्थापन' : 'Attendance Logs',
      desc: isMarathi ? 'दैनिक हजेरी अहवाल' : 'Daily scan logs',
      to: '/admin/attendance',
      icon: ClipboardCheck,
      iconBg: 'bg-teal-50 text-teal-700 group-hover:bg-teal-700 group-hover:text-white',
    },
    {
      title: isMarathi ? 'ग्राहक व्यवस्थापन' : 'Manage Customers',
      desc: isMarathi ? 'पडताळणी व खाती' : 'Accounts & approval',
      to: '/admin/customers',
      icon: UserCog,
      iconBg: 'bg-stone-100 text-[#123F30] group-hover:bg-[#123F30] group-hover:text-white',
    },
  ];

  return (
    <section aria-label={isMarathi ? 'त्वरित कृती' : 'Quick Actions'} className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm sm:text-base font-extrabold text-[#123F30]">
          {isMarathi ? 'त्वरित कृती' : 'Quick Actions'}
        </h2>
        <span className="text-[11px] font-semibold text-stone-500">
          {isMarathi ? 'एक-क्लिक व्यवस्थापन' : '1-tap shortcuts'}
        </span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <Link
              key={act.to + act.title}
              to={act.to}
              className="p-3 sm:p-3.5 bg-white rounded-2xl border border-[#EAE3D2] shadow-xs hover:border-[#205D48] hover:shadow-md transition-all flex flex-col justify-between gap-2 min-w-0 min-h-[92px] group"
            >
              <div className="flex items-center justify-between">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${act.iconBg}`}>
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-[#205D48] shrink-0 transition-colors" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-[13px] text-[#123F30] leading-snug">
                  {act.title}
                </div>
                <div className="text-[11px] text-stone-500 leading-snug mt-0.5">
                  {act.desc}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
};

/**
 * Section 6: Business Attention Section ("आज लक्ष देण्याची गरज")
 */
export const BusinessAttentionSection = ({ alertsList, isMarathi }) => {
  return (
    <section
      aria-label={isMarathi ? 'आज लक्ष देण्याची गरज' : 'Needs Attention Today'}
      className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-5 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#FFC94A]/30 text-[#123F30] flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-[#B45309]" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#123F30]">
              {isMarathi ? 'आज लक्ष देण्याची गरज' : 'Needs Attention Today'}
            </h2>
            <p className="text-[11px] font-semibold text-stone-500">
              {isMarathi ? 'प्रत्यक्ष व्यवसाय नोंदींवर आधारित सूचना' : 'Live action items from your operations'}
            </p>
          </div>
        </div>
        <span
          className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${
            alertsList.length === 0
              ? 'bg-emerald-50 text-[#205D48] border-emerald-200'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }`}
        >
          {alertsList.length === 0
            ? isMarathi ? 'सर्व सुरळीत' : 'All Healthy'
            : isMarathi ? `${alertsList.length} बाबी प्रलंबित` : `${alertsList.length} Action Items`}
        </span>
      </div>

      {alertsList.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-[#F0F6F2] border border-[#DDF1E7] flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#205D48] shrink-0" />
          <div className="text-xs sm:text-sm font-bold text-[#123F30]">
            {isMarathi
              ? 'आज कोणतीही प्रलंबित अडचण नाही — सर्व मेस कामकाज सुरळीत सुरू आहे.'
              : 'Everything looks healthy today — no urgent approvals, complaints, or dues waiting.'}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {alertsList.map((item) => {
            const isUrgent = item.severity === 'urgent';
            return (
              <div
                key={item.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  isUrgent
                    ? 'bg-rose-50/75 border-rose-200'
                    : 'bg-amber-50/75 border-amber-200'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        isUrgent ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                      }`}
                    >
                      {isUrgent
                        ? isMarathi ? 'तातडीचे' : 'Urgent'
                        : isMarathi ? 'लक्ष द्या' : 'Attention'}
                    </span>
                    <span className={`text-xs sm:text-sm font-extrabold ${isUrgent ? 'text-rose-950' : 'text-amber-950'}`}>
                      {item.title}
                    </span>
                  </div>
                  <p className={`text-[11px] font-medium ${isUrgent ? 'text-rose-800' : 'text-amber-900'}`}>
                    {item.subtitle}
                  </p>
                </div>
                <Link
                  to={item.to}
                  className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-extrabold shrink-0 min-h-[40px] transition-colors ${
                    isUrgent
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-[#123F30] hover:bg-[#205D48] text-white'
                  }`}
                >
                  <span>{item.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

/**
 * Section 7: Revenue Analytics with Week / Month / Last Month / Custom Date Range filters
 */
export const RevenueAnalyticsSection = ({
  revenueFilter,
  setRevenueFilter,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  dailyRevenueData,
  collectedInRange,
  monthlyCollected,
  pendingAmount,
  revenueTrendData,
  paymentDistribution,
  isMarathi,
}) => {
  const filterOptions = [
    { key: 'this_week', label: isMarathi ? 'हा आठवडा' : 'This Week' },
    { key: 'this_month', label: isMarathi ? 'हा महिना' : 'This Month' },
    { key: 'last_month', label: isMarathi ? 'मागील महिना' : 'Last Month' },
    { key: 'custom', label: isMarathi ? 'कस्टम' : 'Custom' },
  ];

  const totalDistCount = paymentDistribution.reduce((s, x) => s + x.count, 0);

  return (
    <section
      aria-label={isMarathi ? 'महसूल व पेमेंट विश्लेषण' : 'Revenue Analytics'}
      className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs space-y-4"
    >
      {/* Header + Date Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#F5EFE6]">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#123F30]">
            {isMarathi ? 'महसूल व पेमेंट विश्लेषण' : 'Revenue & Payment Analytics'}
          </h2>
          <p className="text-xs text-stone-500 font-semibold mt-0.5">
            {isMarathi
              ? 'दैनिक कमाई, मासिक तुलना व पेमेंट स्थिती वितरण'
              : 'Daily collections, 6-month trend & payment verification breakdown'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FAF6ED] rounded-xl border border-[#EAE3D2]">
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRevenueFilter(opt.key)}
                className={`px-2.5 sm:px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  revenueFilter === opt.key
                    ? 'bg-[#205D48] text-white shadow-2xs'
                    : 'text-stone-600 hover:text-[#123F30]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {revenueFilter === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label={isMarathi ? 'सुरुवात तारीख' : 'Start date'}
                className="px-2.5 py-1.5 min-h-[36px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED] font-semibold text-xs text-[#123F30]"
              />
              <span className="text-stone-400 font-bold">–</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label={isMarathi ? 'शेवट तारीख' : 'End date'}
                className="px-2.5 py-1.5 min-h-[36px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED] font-semibold text-xs text-[#123F30]"
              />
            </div>
          )}
        </div>
      </div>

      {/* 3 Mini Metric Summaries */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-[#F0F6F2] border border-[#DDF1E7]">
          <div className="text-[11px] font-bold text-[#205D48]">
            {isMarathi ? 'निवडलेल्या कालावधीत जमा' : 'Collected in Selected Period'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#123F30] mt-1">
            {formatCurrencyIN(collectedInRange)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
          <div className="text-[11px] font-bold text-stone-600">
            {isMarathi ? 'चालू महिन्याची एकूण कमाई' : 'Monthly Verified Revenue'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#205D48] mt-1">
            {formatCurrencyIN(monthlyCollected)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA]">
          <div className="text-[11px] font-bold text-[#9A3412]">
            {isMarathi ? 'एकूण येणे बाकी (Pending)' : 'Total Outstanding Due'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#9A3412] mt-1">
            {formatCurrencyIN(pendingAmount)}
          </div>
        </div>
      </div>

      {/* Charts & Payment Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 pt-1">
        {/* Daily Revenue Area Chart */}
        <div className="lg:col-span-5 p-3.5 rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/40 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-extrabold text-[#123F30]">
              {isMarathi ? 'दैनिक कमाई आलेख' : 'Daily Revenue Trend'}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F0F6F2] text-[#205D48]">
              INR (₹)
            </span>
          </div>
          {dailyRevenueData.length === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center text-center text-xs text-stone-500">
              <IndianRupee className="w-7 h-7 text-stone-300 mb-1.5" />
              <p className="font-bold">{isMarathi ? 'या कालावधीत प्रमाणित पेमेंट नोंदी नाहीत.' : 'No verified payments in this range.'}</p>
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyRevenueData} margin={{ top: 8, right: 6, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dailyRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#205D48" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#205D48" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE3D2" />
                  <XAxis dataKey="label" tick={{ fill: '#57534E', fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#78716C', fontSize: 10 }} tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [formatCurrencyIN(val), isMarathi ? 'जमा रक्कम' : 'Collected']}
                    contentStyle={{ borderRadius: '12px', borderColor: '#EAE3D2', fontSize: '12px', fontWeight: 700 }}
                  />
                  <Area type="monotone" dataKey="amount" stroke="#205D48" strokeWidth={2.5} fill="url(#dailyRevGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Monthly Comparison Chart */}
        <div className="lg:col-span-4 p-3.5 rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/40 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-extrabold text-[#123F30]">
              {isMarathi ? '६ महिने तुलना' : 'Monthly Comparison'}
            </span>
            <div className="flex items-center gap-2 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 text-[#205D48]">
                <span className="w-2 h-2 rounded-xs bg-[#205D48]" />
                {isMarathi ? 'जमा' : 'Paid'}
              </span>
              <span className="inline-flex items-center gap-1 text-[#EA580C]">
                <span className="w-2 h-2 rounded-xs bg-[#EA580C]" />
                {isMarathi ? 'बाकी' : 'Due'}
              </span>
            </div>
          </div>
          {revenueTrendData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-stone-500 font-semibold">
              {isMarathi ? 'तुलना डेटा उपलब्ध नाही.' : 'No monthly comparison data.'}
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueTrendData} margin={{ top: 8, right: 6, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE3D2" />
                  <XAxis dataKey={isMarathi ? 'monthMarathi' : 'month'} tick={{ fill: '#57534E', fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#78716C', fontSize: 10 }} tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val, name) => [
                      formatCurrencyIN(val),
                      name === 'collected' ? (isMarathi ? 'जमा' : 'Collected') : (isMarathi ? 'बाकी' : 'Pending'),
                    ]}
                    contentStyle={{ borderRadius: '12px', borderColor: '#EAE3D2', fontSize: '12px', fontWeight: 700 }}
                  />
                  <Bar dataKey="collected" fill="#205D48" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="pending" fill="#EA580C" radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Payment Status Distribution */}
        <div className="lg:col-span-3 p-3.5 rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/40 flex flex-col justify-between space-y-3">
          <div>
            <span className="text-xs font-extrabold text-[#123F30]">
              {isMarathi ? 'पेमेंट स्थिती वितरण' : 'Payment Status'}
            </span>
            <p className="text-[11px] text-stone-500 font-medium mt-0.5">
              {isMarathi ? 'एकूण व्यवहार स्थिती' : 'All recorded transactions'}
            </p>
          </div>

          {totalDistCount === 0 ? (
            <div className="py-8 text-center text-xs text-stone-500 font-semibold">
              {isMarathi ? 'अद्याप पेमेंट नोंदी नाहीत.' : 'No transactions yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              {paymentDistribution.map((row) => {
                const pct = totalDistCount > 0 ? Math.round((row.count / totalDistCount) * 100) : 0;
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-[#123F30]">{row.label}</span>
                      <span className="text-stone-600 font-mono">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-200 overflow-hidden">
                      <div className={`h-full rounded-full ${row.barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10px] font-semibold text-stone-500">
                      {formatCurrencyIN(row.amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <Link
            to="/admin/payment-management"
            className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-white border border-[#EAE3D2] hover:border-[#205D48] text-xs font-extrabold text-[#205D48] transition-colors min-h-[40px]"
          >
            <span>{isMarathi ? 'पेमेंट मॅनेजमेंट उघडा' : 'Manage Payments'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
};

/**
 * Section 8: Attendance Overview + Today's Menu
 */
export const AttendanceAndMenuSection = ({
  kpis,
  attendanceRange,
  setAttendanceRange,
  attendanceTrendData,
  lunchItems,
  dinnerItems,
  isMarathi,
}) => {
  const approvedCount = Number(kpis?.totalApprovedCustomers || 0);
  const presentToday = Number(kpis?.todayAttendance ?? kpis?.todayTotalAttendance ?? 0);
  const absentToday = Math.max(0, approvedCount - Math.min(approvedCount, presentToday));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
      {/* Dedicated Attendance Overview (8 cols) */}
      <div className="lg:col-span-8 bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F5EFE6]">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-[#123F30]">
                {isMarathi ? 'दैनिक हजेरी आढावा' : 'Attendance Overview'}
              </h2>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#F0F6F2] text-[#205D48] border border-[#DDF1E7]">
                {isMarathi ? 'लाइव्ह' : 'LIVE'}
              </span>
            </div>
            <p className="text-xs text-stone-500 font-semibold mt-0.5">
              {isMarathi
                ? `दुपार व रात्रीच्या जेवणाची तुलना • चालू महिना एकूण: ${kpis?.currentMonthAttendance || 0}`
                : `Lunch vs Dinner turnout • This month total: ${kpis?.currentMonthAttendance || 0}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#FAF6ED] rounded-xl border border-[#EAE3D2]">
              {[
                { key: '7d', label: isMarathi ? '७ दिवस' : '7D' },
                { key: '14d', label: isMarathi ? '१४ दिवस' : '14D' },
                { key: '30d', label: isMarathi ? '३० दिवस' : '30D' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAttendanceRange(tab.key)}
                  className={`px-2.5 py-1 min-h-[34px] text-xs font-bold rounded-lg transition-all cursor-pointer ${
                    attendanceRange === tab.key
                      ? 'bg-[#205D48] text-white shadow-2xs'
                      : 'text-stone-600 hover:text-[#123F30]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <Link
              to="/admin/qr-scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#FFC94A] hover:bg-[#f7bd33] text-[#123F30] text-xs font-extrabold shadow-2xs transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'QR स्कॅन करा' : 'Scan QR'}</span>
            </Link>
          </div>
        </div>

        {/* Owner-friendly KPI Pills for Today's Attendance */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { label: isMarathi ? 'आज एकूण' : 'Total Scans', value: presentToday, tone: 'bg-[#F0F6F2] text-[#123F30]' },
            { label: isMarathi ? 'दुपार (Lunch)' : 'Lunch', value: kpis?.todayLunch || 0, tone: 'bg-emerald-50 text-emerald-900' },
            { label: isMarathi ? 'रात्री (Dinner)' : 'Dinner', value: kpis?.todayDinner || 0, tone: 'bg-teal-50 text-teal-900' },
            { label: isMarathi ? 'हजर ग्राहक' : 'Present', value: presentToday, tone: 'bg-white border border-[#EAE3D2] text-[#205D48]' },
            { label: isMarathi ? 'प्रतीक्षित / गैरहजर' : 'Absent/Pending', value: absentToday, tone: 'bg-[#FAF6ED] text-stone-700' },
          ].map((stat) => (
            <div key={stat.label} className={`p-2.5 rounded-xl ${stat.tone}`}>
              <div className="text-[10px] font-bold opacity-80">{stat.label}</div>
              <div className="text-lg font-black mt-0.5">{stat.value}</div>
            </div>
          ))}
        </div>

        <div className="h-56 sm:h-64 w-full">
          {attendanceTrendData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-stone-500 font-semibold">
              {isMarathi ? 'हजेरी नोंदी उपलब्ध नाहीत.' : 'No attendance records found.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attendanceTrendData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F5EFE6" />
                <XAxis
                  dataKey={isMarathi ? 'dayLabel' : 'day'}
                  axisLine={{ stroke: '#EAE3D2' }}
                  tickLine={false}
                  tick={{ fill: '#57534E', fontSize: 11, fontWeight: 700 }}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#78716C', fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(32, 93, 72, 0.05)' }}
                  formatter={(val, name) => [
                    `${val} ${isMarathi ? 'सदस्य' : 'scans'}`,
                    name === 'lunch' ? (isMarathi ? 'दुपार' : 'Lunch') : (isMarathi ? 'रात्री' : 'Dinner'),
                  ]}
                  contentStyle={{ borderRadius: '12px', borderColor: '#EAE3D2', fontSize: '12px', fontWeight: 700 }}
                />
                <Bar dataKey="lunch" name="lunch" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="dinner" name="dinner" fill="#205D48" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Today's Menu Card (4 cols) */}
      <div className="lg:col-span-4 bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[#F5EFE6]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#F0F6F2] text-[#205D48] flex items-center justify-center">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <h2 className="text-base font-extrabold text-[#123F30]">
                {isMarathi ? 'आजचा मेनू' : "Today's Menu"}
              </h2>
            </div>
            <Link to="/admin/menu" className="text-xs font-extrabold text-[#205D48] hover:underline">
              {isMarathi ? 'व्यवस्थापित करा →' : 'Manage →'}
            </Link>
          </div>

          <div className="space-y-3 pt-3">
            <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#205D48]">
                  <Sun className="w-4 h-4 text-[#EA8A27]" />
                  {isMarathi ? 'दुपारचे जेवण (Lunch)' : 'Lunch Menu'}
                </span>
                <span className="text-[10px] font-semibold text-stone-500">12:00 - 03:00</span>
              </div>
              {lunchItems ? (
                <ul className="space-y-1">
                  {lunchItems.map((item, idx) => (
                    <li key={idx} className="text-xs font-semibold text-[#123F30] flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#EA8A27]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-stone-500 italic">
                  {isMarathi ? 'दुपारचा मेनू नोंदवलेला नाही.' : 'Lunch menu not updated yet.'}
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#205D48]">
                  <Moon className="w-4 h-4 text-[#205D48]" />
                  {isMarathi ? 'रात्रीचे जेवण (Dinner)' : 'Dinner Menu'}
                </span>
                <span className="text-[10px] font-semibold text-stone-500">07:30 - 10:30</span>
              </div>
              {dinnerItems ? (
                <ul className="space-y-1">
                  {dinnerItems.map((item, idx) => (
                    <li key={idx} className="text-xs font-semibold text-[#123F30] flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#205D48]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-stone-500 italic">
                  {isMarathi ? 'रात्रीचा मेनू नोंदवलेला नाही.' : 'Dinner menu not updated yet.'}
                </p>
              )}
            </div>
          </div>
        </div>

        <Link
          to="/admin/menu"
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl shadow-xs transition-colors min-h-[44px]"
        >
          <span>{isMarathi ? 'मेनू बदला / नवीन डिश जोडा' : 'Update Today Menu'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
};

/**
 * Section 9: Customer Overview with Search, Filter, Desktop Table & Mobile Cards
 */
export const CustomerOverviewSection = ({
  customers,
  customerSearch,
  setCustomerSearch,
  customerFilter,
  setCustomerFilter,
  balanceByCustomerId,
  isMarathi,
}) => {
  const filters = [
    { key: 'ALL', label: isMarathi ? 'सर्व' : 'All' },
    { key: 'ACTIVE', label: isMarathi ? 'सक्रिय' : 'Active' },
    { key: 'PENDING_APPROVAL', label: isMarathi ? 'प्रलंबित' : 'Pending' },
    { key: 'PAUSED', label: isMarathi ? 'पॉज' : 'Paused' },
  ];

  return (
    <section
      aria-label={isMarathi ? 'ग्राहक आढावा' : 'Customer Overview'}
      className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F5EFE6]">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#123F30]">
            {isMarathi ? 'अलीकडील ग्राहक (Customer Overview)' : 'Recent Customers'}
          </h2>
          <p className="text-xs text-stone-500 font-semibold mt-0.5">
            {isMarathi ? 'प्लॅन, सामील तारीख, स्थिती व बाकी रक्कम' : 'Plan, joining date, status & balance'}
          </p>
        </div>

        <Link
          to="/admin/customers"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#F0F6F2] hover:bg-[#DDF1E7] text-[#123F30] text-xs font-extrabold rounded-xl border border-[#CCE6D8] transition-colors min-h-[40px] self-start sm:self-auto"
        >
          <span>{isMarathi ? 'सर्व ग्राहक पहा' : 'View All Customers'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Search & Status Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder={isMarathi ? 'नाव, कोड किंवा मोबाईलने शोधा...' : 'Search by name, code, or phone...'}
            className="w-full pl-9 pr-3 py-2 min-h-[42px] rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/60 focus:bg-white focus:border-[#205D48] text-xs font-semibold text-[#123F30] outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF6ED] rounded-xl border border-[#EAE3D2] self-start">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setCustomerFilter(f.key)}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                customerFilter === f.key
                  ? 'bg-[#205D48] text-white'
                  : 'text-stone-600 hover:text-[#123F30]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {customers.length === 0 ? (
        <div className="py-10 text-center space-y-2 bg-[#FAF6ED]/50 rounded-xl border border-dashed border-[#EAE3D2]">
          <Users className="w-8 h-8 text-stone-300 mx-auto" />
          <p className="text-xs font-bold text-stone-600">
            {isMarathi ? 'जुळणारे ग्राहक आढळले नाहीत.' : 'No matching customers found.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards View */}
          <div className="md:hidden space-y-2.5">
            {customers.map((c) => {
              const activeSub = c.subscriptions?.[0];
              const subStatus = activeSub?.status || c.status;
              const pendingBal = balanceByCustomerId.get(c.id) || 0;
              return (
                <Link
                  key={c.id}
                  to={`/admin/customers/${c.id}`}
                  className="block p-3.5 rounded-xl border border-[#EAE3D2] bg-[#FAF6ED]/50 hover:border-[#205D48] transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {c.profilePhoto ? (
                        <img
                          src={c.profilePhoto}
                          alt={c.name}
                          className="w-10 h-10 rounded-xl object-cover border border-[#EAE3D2] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center font-black text-sm shrink-0">
                          {c.name?.charAt(0)?.toUpperCase() || 'G'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-[#123F30] truncate">{c.name}</div>
                        <div className="text-[11px] font-mono text-stone-500 truncate">{c.customerCode}</div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${getStatusBadgeStyle(subStatus)}`}>
                      {getStatusLabel(subStatus, isMarathi)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-600 pt-1 border-t border-[#EAE3D2]/70">
                    <span>{activeSub?.plan?.name || (isMarathi ? 'प्लॅन नाही' : 'No Plan')}</span>
                    <span className="font-semibold">{formatDateIST(c.createdAt, isMarathi)}</span>
                    <span className={`font-black ${pendingBal > 0 ? 'text-[#9A3412]' : 'text-[#205D48]'}`}>
                      {pendingBal > 0 ? formatCurrencyIN(pendingBal) : '₹0'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F5EFE6] text-stone-500 font-extrabold">
                  <th className="py-2.5 px-3">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                  <th className="py-2.5 px-3">{isMarathi ? 'सबस्क्रिप्शन प्लॅन' : 'Subscription Plan'}</th>
                  <th className="py-2.5 px-3">{isMarathi ? 'सामील तारीख' : 'Joining Date'}</th>
                  <th className="py-2.5 px-3">{isMarathi ? 'स्थिती' : 'Status'}</th>
                  <th className="py-2.5 px-3">{isMarathi ? 'बाकी रक्कम' : 'Pending Balance'}</th>
                  <th className="py-2.5 px-3 text-right">{isMarathi ? 'तपशील' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5EFE6]">
                {customers.map((c) => {
                  const activeSub = c.subscriptions?.[0];
                  const subStatus = activeSub?.status || c.status;
                  const pendingBal = balanceByCustomerId.get(c.id) || 0;
                  return (
                    <tr key={c.id} className="hover:bg-[#FAF6ED]/60 transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          {c.profilePhoto ? (
                            <img
                              src={c.profilePhoto}
                              alt={c.name}
                              className="w-9 h-9 rounded-xl object-cover border border-[#EAE3D2] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center font-black text-xs shrink-0">
                              {c.name?.charAt(0)?.toUpperCase() || 'G'}
                            </div>
                          )}
                          <div>
                            <div className="font-extrabold text-[#123F30]">{c.name}</div>
                            <div className="text-[11px] font-mono text-stone-400">{c.customerCode}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-stone-700">
                        {activeSub?.plan?.name || (isMarathi ? 'सक्रिय प्लॅन नाही' : 'No active plan')}
                      </td>
                      <td className="py-3 px-3 font-medium text-stone-500">
                        {formatDateIST(c.createdAt, isMarathi)}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${getStatusBadgeStyle(subStatus)}`}>
                          {getStatusLabel(subStatus, isMarathi)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`font-black font-mono ${pendingBal > 0 ? 'text-[#9A3412]' : 'text-[#205D48]'}`}>
                          {formatCurrencyIN(pendingBal)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Link
                          to={`/admin/customers/${c.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F0F6F2] hover:bg-[#205D48] text-[#205D48] hover:text-white font-bold transition-colors"
                        >
                          <span>{isMarathi ? 'पहा' : 'View'}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};

/**
 * Sections 10 & 11: Subscription Overview & Real-time IST Activity Timeline
 */
export const SubscriptionsAndActivitiesRow = ({
  subscriptionStats,
  recentRenewals,
  timelineEvents,
  isMarathi,
}) => {
  const getTimelineIcon = (type) => {
    switch (type) {
      case 'CUSTOMER_REGISTRATION':
        return { Icon: UserPlus, cls: 'bg-[#F0F6F2] text-[#205D48]' };
      case 'PAYMENT_RECEIVED':
        return { Icon: CreditCard, cls: 'bg-emerald-100 text-[#123F30]' };
      case 'ATTENDANCE_SCAN':
        return { Icon: QrCode, cls: 'bg-teal-100 text-teal-800' };
      case 'SUBSCRIPTION_RENEWED':
        return { Icon: RefreshCw, cls: 'bg-[#FFC94A]/35 text-[#123F30]' };
      case 'MEAL_SKIP':
        return { Icon: CalendarOff, cls: 'bg-amber-100 text-amber-800' };
      case 'CUSTOMER_FEEDBACK':
        return { Icon: Star, cls: 'bg-yellow-100 text-amber-700' };
      default:
        return { Icon: TrendingUp, cls: 'bg-stone-100 text-stone-700' };
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
      {/* Section 10: Subscription Overview */}
      <div className="lg:col-span-6 bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#F5EFE6]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#F0F6F2] text-[#205D48] flex items-center justify-center">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#123F30]">
                  {isMarathi ? 'सबस्क्रिप्शन आढावा' : 'Subscription Overview'}
                </h2>
                <p className="text-[11px] font-semibold text-stone-500">
                  {isMarathi ? 'सक्रिय, संपणारे, बंद व नूतनीकरण' : 'Active, expiring, paused & recent renewals'}
                </p>
              </div>
            </div>
            <Link to="/admin/subscriptions" className="text-xs font-extrabold text-[#205D48] hover:underline shrink-0">
              {isMarathi ? 'व्यवस्थापन →' : 'Manage →'}
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] font-bold text-emerald-800">{isMarathi ? 'सक्रिय' : 'Active'}</div>
              <div className="text-xl font-black text-[#123F30]">{subscriptionStats.active}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] font-bold text-amber-800">{isMarathi ? 'लवकरच संपणारे' : 'Expiring'}</div>
              <div className="text-xl font-black text-amber-900">{subscriptionStats.expiring}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
              <div className="text-[10px] font-bold text-rose-800">{isMarathi ? 'मुदत संपलेली' : 'Expired'}</div>
              <div className="text-xl font-black text-rose-800">{subscriptionStats.expired}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-stone-100 border border-stone-200">
              <div className="text-[10px] font-bold text-stone-600">{isMarathi ? 'तात्पुरते पॉज' : 'Paused'}</div>
              <div className="text-xl font-black text-stone-800">{subscriptionStats.paused}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-extrabold text-stone-600">
              {isMarathi ? 'अलीकडील नूतनीकरण / प्लॅन्स' : 'Recent Renewals & Active Plans'}
            </div>
            {recentRenewals.length === 0 ? (
              <p className="text-xs text-stone-500 italic py-4 text-center">
                {isMarathi ? 'अलीकडील सबस्क्रिप्शन नोंदी उपलब्ध नाहीत.' : 'No recent subscriptions.'}
              </p>
            ) : (
              <div className="divide-y divide-[#F5EFE6]">
                {recentRenewals.map((sub) => (
                  <div key={sub.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#123F30] truncate">
                        {sub.customer?.name || (isMarathi ? 'ग्राहक' : 'Customer')}
                      </div>
                      <div className="text-[11px] text-stone-500 font-medium truncate">
                        {sub.plan?.name || '-'} • {isMarathi ? 'वैध:' : 'Ends:'} {formatDateIST(sub.endDate, isMarathi)}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${getStatusBadgeStyle(sub.status)}`}>
                      {getStatusLabel(sub.status, isMarathi)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <Link
          to="/admin/subscriptions"
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 bg-[#F0F6F2] hover:bg-[#DDF1E7] text-[#123F30] text-xs font-extrabold rounded-xl border border-[#CCE6D8] transition-colors min-h-[42px]"
        >
          <span>{isMarathi ? 'सबस्क्रिप्शन व्यवस्थापित करा' : 'Manage Subscriptions'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Section 11: Recent Activities Timeline (IST) */}
      <div className="lg:col-span-6 bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[#F5EFE6]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#F0F6F2] text-[#205D48] flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#123F30]">
                  {isMarathi ? 'अलीकडील घडामोडी (Activity Timeline)' : 'Recent Activities'}
                </h2>
                <p className="text-[11px] font-semibold text-stone-500">
                  {isMarathi ? 'नोंदणी, पेमेंट, हजेरी, नूतनीकरण, सुट्टी व अभिप्राय (IST)' : 'Live operational events in IST'}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#FAF6ED] text-stone-600 border border-[#EAE3D2]">
              IST
            </span>
          </div>

          <div className="divide-y divide-[#F5EFE6] pt-1">
            {timelineEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500 font-semibold">
                {isMarathi ? 'अलीकडील हालचाल नोंदवलेली नाही.' : 'No recent events recorded.'}
              </div>
            ) : (
              timelineEvents.slice(0, 8).map((item) => {
                const { Icon, cls } = getTimelineIcon(item.type);
                return (
                  <div key={item.id} className="py-2.5 flex items-start justify-between gap-2.5 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${cls}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#123F30] truncate">{item.actor}</div>
                        <div className="text-[11px] text-stone-600 font-medium truncate">
                          {item.title}{item.details ? ` • ${item.details}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] font-semibold text-stone-400 shrink-0 text-right">
                      {formatTimeIST(item.timestamp, isMarathi)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <Link
          to="/admin/reports"
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 bg-[#FAF6ED] hover:bg-[#F5EFE6] text-[#205D48] text-xs font-extrabold rounded-xl border border-[#EAE3D2] transition-colors min-h-[42px]"
        >
          <span>{isMarathi ? 'संपूर्ण अहवाल व इतिहास पहा' : 'View Full Activity & Reports'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
};

/**
 * Preserved Quick Outstanding Invoices Action Card (WhatsApp Reminder & Record Payment)
 */
export const OutstandingInvoicesSection = ({
  outstandingList,
  reminderSending,
  handleSendReminderToAll,
  handleSendCustomerWhatsApp,
  handleOpenPaymentModal,
  isMarathi,
}) => (
  <section className="bg-white rounded-2xl border border-[#EAE3D2] p-4 sm:p-6 shadow-xs">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F5EFE6]">
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base sm:text-lg font-extrabold text-[#123F30]">
            {isMarathi ? 'थकबाकी असलेले ग्राहक (Outstanding Due)' : 'Outstanding Customer Dues'}
          </h2>
          {outstandingList.length > 0 && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-orange-100 text-[#9A3412] font-black">
              {outstandingList.length} {isMarathi ? 'सदस्य' : 'accounts'}
            </span>
          )}
        </div>
        <p className="text-xs text-stone-500 font-semibold mt-0.5">
          {isMarathi ? 'व्हॉट्सॲप स्मरणपत्र व थेट पेमेंट नोंदणी' : '1-click WhatsApp reminders & instant payment recording'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSendReminderToAll}
          disabled={reminderSending || outstandingList.length === 0}
          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-stone-50 text-[#205D48] border border-[#205D48] text-xs font-extrabold rounded-xl transition-colors disabled:opacity-50 cursor-pointer min-h-[42px]"
        >
          <span>{reminderSending ? (isMarathi ? 'पाठवत आहे...' : 'Sending...') : (isMarathi ? 'सर्वांना स्मरण पाठवा' : 'Remind All')}</span>
        </button>

        <Link
          to="/admin/payment-management"
          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl transition-colors min-h-[42px]"
        >
          <span>{isMarathi ? 'सर्व पेमेंट' : 'All Payments'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>

    {outstandingList.length === 0 ? (
      <div className="py-10 text-center">
        <CheckCircle2 className="w-9 h-9 text-[#205D48] mx-auto mb-2" />
        <p className="text-sm font-bold text-[#123F30]">
          {isMarathi ? 'सध्या कोणाचीही थकबाकी शिल्लक नाही!' : 'No outstanding dues right now!'}
        </p>
      </div>
    ) : (
      <>
        <div className="sm:hidden space-y-2.5 mt-3">
          {outstandingList.map((cust) => (
            <div key={cust.id} className="p-3.5 bg-[#FAF6ED]/80 rounded-xl border border-[#EAE3D2] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-extrabold text-[#123F30] text-sm truncate">{cust.customerName}</div>
                  <div className="text-[11px] text-stone-500 font-mono truncate">{cust.customerCode} • {cust.phone || '-'}</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#FFF2E8] text-[#9A3412] border border-[#FED7AA] font-black text-xs font-mono shrink-0">
                  {formatCurrencyIN(cust.balanceDue)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSendCustomerWhatsApp(cust)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold rounded-xl min-h-[44px] cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>{isMarathi ? 'व्हॉट्सॲप' : 'WhatsApp'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPaymentModal(cust)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl min-h-[44px] cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{isMarathi ? 'पेमेंट जमा' : 'Record Pay'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden sm:block overflow-x-auto mt-2">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F5EFE6] text-stone-500 font-extrabold">
                <th className="py-2.5 px-3">{isMarathi ? 'ग्राहक' : 'Customer'}</th>
                <th className="py-2.5 px-3">{isMarathi ? 'प्लॅन' : 'Plan'}</th>
                <th className="py-2.5 px-3">{isMarathi ? 'देय तारीख' : 'Due Date'}</th>
                <th className="py-2.5 px-3">{isMarathi ? 'बाकी रक्कम' : 'Balance Due'}</th>
                <th className="py-2.5 px-3 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5EFE6]">
              {outstandingList.map((cust) => (
                <tr key={cust.id} className="hover:bg-[#FAF6ED]/60 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-extrabold text-[#123F30]">{cust.customerName}</div>
                    <div className="text-[11px] text-stone-400 font-mono">{cust.customerCode} • {cust.phone || '-'}</div>
                  </td>
                  <td className="py-3 px-3 font-semibold text-stone-700">{cust.planName}</td>
                  <td className="py-3 px-3 text-stone-500 font-medium">{formatDateIST(cust.dueDate, isMarathi)}</td>
                  <td className="py-3 px-3">
                    <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#FFF2E8] text-[#9A3412] border border-[#FED7AA] font-black font-mono">
                      {formatCurrencyIN(cust.balanceDue)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendCustomerWhatsApp(cust)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold rounded-lg min-h-[36px] cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isMarathi ? 'व्हॉट्सॲप' : 'WhatsApp'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPaymentModal(cust)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-lg min-h-[36px] cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>{isMarathi ? 'पेमेंट जमा' : 'Collect'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    )}
  </section>
);
