import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Phone,
  Mail,
  MapPin,
  Calendar,
  CreditCard,
  QrCode,
  Download,
  RefreshCw,
  Clock,
  Receipt,
  IndianRupee,
  Utensils,
  KeyRound,
  Copy,
  Check,
  Edit3,
  PauseCircle,
  PlayCircle,
  UserX,
  CalendarOff,
  Bell,
  TrendingUp,
  Printer,
  FileText,
  MessageCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import api, { downloadProtectedFile } from '../../services/api';
import { buildWhatsAppUrl } from '../../utils/phone';
import { useLanguage } from '../../context/LanguageContext';
import {
  EditCustomerModal,
  QuickCustomerPaymentModal,
  RenewSubscriptionModal,
  DeactivateCustomerModal,
} from '../../components/admin/CustomerActionModals';
import {
  formatCurrencyIN,
  formatDateIST,
  formatTimeIST,
  getStatusBadgeStyle,
  getStatusLabel,
} from '../../components/admin/DashboardSections';

export const CustomerDetailsPage = () => {
  const { id } = useParams();
  const { isMarathi } = useLanguage();

  const [customer, setCustomer] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('attendance');

  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [subActionLoading, setSubActionLoading] = useState(false);
  const [pinModal, setPinModal] = useState({ open: false, pin: '', copied: false });
  const [receiptPayment, setReceiptPayment] = useState(null);

  const fetchCustomer = useCallback(async () => {
    try {
      const [custRes, planRes] = await Promise.all([
        api.get(`/customers/${id}`),
        api.get('/subscriptions/plans').catch(() => ({ data: { plans: [] } })),
      ]);
      if (custRes?.data?.customer) setCustomer(custRes.data.customer);
      if (planRes?.data?.plans) setPlans(planRes.data.plans);
    } catch {
      toast.error(isMarathi ? 'ग्राहक तपशील लोड करण्यात अडचण आली' : 'Failed to load customer details');
    } finally {
      setLoading(false);
    }
  }, [id, isMarathi]);

  useEffect(() => {
    fetchCustomer();
  }, [fetchCustomer]);

  const activeSub = customer?.subscriptions?.find((s) => s.status === 'ACTIVE');
  const pausedSub = customer?.subscriptions?.find((s) => s.status === 'PAUSED');
  const latestSub = activeSub || pausedSub || customer?.subscriptions?.[0];

  const totalPendingBalance = useMemo(
    () =>
      (customer?.invoices || []).reduce(
        (sum, inv) => sum + (inv.status !== 'PAID' ? Number(inv.balanceDue || 0) : 0),
        0
      ),
    [customer]
  );

  // Unified customer activity timeline in IST
  const activityTimeline = useMemo(() => {
    if (!customer) return [];
    const events = [
      ...(customer.attendance || []).map((a) => ({
        id: `att-${a.id}`,
        title: `${isMarathi ? 'हजेरी' : 'Attendance'} (${a.mealType})`,
        detail: a.method,
        ts: a.scanTime || a.createdAt,
      })),
      ...(customer.payments || []).map((p) => ({
        id: `pay-${p.id}`,
        title: `${isMarathi ? 'पेमेंट' : 'Payment'} ${formatCurrencyIN(p.amount)} (${p.status})`,
        detail: `${p.paymentNumber} • ${p.paymentMethod}`,
        ts: p.verifiedAt || p.createdAt,
      })),
      ...(customer.invoices || []).map((inv) => ({
        id: `inv-${inv.id}`,
        title: `${isMarathi ? 'इनव्हॉइस' : 'Invoice'} ${inv.invoiceNumber}`,
        detail: `${formatCurrencyIN(inv.totalAmount)} (${inv.status})`,
        ts: inv.createdAt,
      })),
      ...(customer.mealRequests || []).map((mr) => ({
        id: `mr-${mr.id}`,
        title: `${mr.requestType} (${mr.status})`,
        detail: mr.reason || '',
        ts: mr.createdAt,
      })),
    ];
    return events
      .filter((e) => e.ts)
      .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
      .slice(0, 20);
  }, [customer, isMarathi]);

  const handleResetPin = async () => {
    if (!window.confirm(isMarathi ? `${customer?.name} चा पिन रीसेट करायचा का?` : `Reset login PIN for ${customer?.name}?`)) return;
    try {
      const res = await api.post(`/admin/customers/${id}/reset-pin`);
      if (res?.data?.temporaryPin) {
        setPinModal({ open: true, pin: res.data.temporaryPin, copied: false });
        toast.success(isMarathi ? 'नवीन तात्पुरता पिन तयार केला!' : 'Temporary PIN created!');
      }
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'पिन रीसेट अयशस्वी.' : 'PIN reset failed.'));
    }
  };

  const handlePauseOrResume = async (sub, action) => {
    if (!sub) return;
    setSubActionLoading(true);
    try {
      await api.put(`/subscriptions/${sub.id}/${action}`, { notes: `Admin ${action}` });
      toast.success(
        action === 'pause'
          ? (isMarathi ? 'सबस्क्रिप्शन पॉज केले गेले!' : 'Subscription paused!')
          : (isMarathi ? 'सबस्क्रिप्शन पुन्हा सुरू झाले!' : 'Subscription resumed!')
      );
      fetchCustomer();
    } catch (err) {
      toast.error(err.message || 'Action failed');
    } finally {
      setSubActionLoading(false);
    }
  };

  const handleDeactivateConfirm = async () => {
    setSubActionLoading(true);
    try {
      await api.delete(`/customers/${id}`);
      toast.success(
        isMarathi
          ? 'ग्राहक निष्क्रिय केला गेला (आर्थिक व हजेरी इतिहास सुरक्षित आहे).'
          : 'Customer deactivated cleanly with history preserved.'
      );
      setDeactivateOpen(false);
      fetchCustomer();
    } catch (err) {
      toast.error(err.message || 'Deactivation failed');
    } finally {
      setSubActionLoading(false);
    }
  };

  const handleRegenerateQr = async () => {
    if (!window.confirm(isMarathi ? 'नवीन QR टोकन तयार करायचे का?' : 'Regenerate QR token? Old QR will stop working.')) return;
    try {
      await api.post(`/customers/${id}/regenerate-qr`);
      toast.success(isMarathi ? 'नवीन QR कोड तयार केला!' : 'QR regenerated!');
      fetchCustomer();
    } catch {
      toast.error(isMarathi ? 'QR बदलता आला नाही' : 'Failed to regenerate QR');
    }
  };

  const handleDownloadQr = () => {
    const svg = document.getElementById('customer-qr-code');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      const a = document.createElement('a');
      a.download = `${customer.customerCode}_QR.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(svgData);
  };

  if (loading || !customer) {
    return <div className="p-8 text-center text-xs text-stone-500 font-semibold">{isMarathi ? 'ग्राहक तपशील लोड होत आहे...' : 'Loading customer profile...'}</div>;
  }

  const tabs = [
    { id: 'attendance', label: `${isMarathi ? 'हजेरी' : 'Attendance'} (${customer.attendance?.length || 0})`, icon: Clock },
    { id: 'billing', label: `${isMarathi ? 'बिले व पेमेंट' : 'Billing & Payments'} (${(customer.invoices?.length || 0) + (customer.payments?.length || 0)})`, icon: Receipt },
    { id: 'skips', label: `${isMarathi ? 'सुट्टी विनंत्या' : 'Meal Skips'} (${customer.mealRequests?.length || 0})`, icon: CalendarOff },
    { id: 'extraMeals', label: `${isMarathi ? 'अतिरिक्त जेवण' : 'Extra Meals'} (${customer.extraMeals?.length || 0})`, icon: Utensils },
    { id: 'timeline', label: `${isMarathi ? 'घडामोडी' : 'Timeline'}`, icon: TrendingUp },
    { id: 'notifications', label: `${isMarathi ? 'सूचना' : 'Notifications'} (${customer.notifications?.length || 0})`, icon: Bell },
  ];

  return (
    <div className="space-y-5 font-sans">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/customers"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#123F30] bg-white px-3.5 py-2 min-h-[40px] rounded-xl border border-[#EAE3D2] hover:border-[#205D48]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isMarathi ? 'ग्राहक यादीकडे जा' : 'Back to Customers'}</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-white hover:bg-[#FAF6ED] text-[#123F30] border border-[#EAE3D2] text-xs font-extrabold rounded-xl cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'संपादित करा' : 'Edit'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPayOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-extrabold rounded-xl cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'पेमेंट जमा करा' : 'Record Payment'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRenewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[#FFC94A] hover:bg-[#f6be39] text-[#123F30] text-xs font-black rounded-xl cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'नूतनीकरण' : 'Renew Plan'}</span>
          </button>

          {activeSub && (
            <button
              type="button"
              disabled={subActionLoading}
              onClick={() => handlePauseOrResume(activeSub, 'pause')}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold rounded-xl cursor-pointer"
            >
              <PauseCircle className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पॉज' : 'Pause'}</span>
            </button>
          )}

          {pausedSub && !activeSub && (
            <button
              type="button"
              disabled={subActionLoading}
              onClick={() => handlePauseOrResume(pausedSub, 'resume')}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-emerald-50 hover:bg-emerald-100 text-[#205D48] border border-emerald-200 text-xs font-extrabold rounded-xl cursor-pointer"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'सुरू करा' : 'Resume'}</span>
            </button>
          )}

          {customer.status !== 'INACTIVE' && (
            <button
              type="button"
              onClick={() => setDeactivateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold rounded-xl cursor-pointer"
            >
              <UserX className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'निष्क्रिय करा' : 'Deactivate'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sections A & B: Personal Information + Subscription + QR Pass */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-3xl p-5 sm:p-6 border border-[#EAE3D2] shadow-xs space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#F5EFE6]">
            <div className="flex items-center gap-3.5">
              {customer.profilePhoto ? (
                <img src={customer.profilePhoto} alt={customer.name} className="w-16 h-16 rounded-2xl object-cover border border-[#EAE3D2]" />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#205D48] text-[#FFC94A] flex items-center justify-center text-2xl font-black">
                  {customer.name?.charAt(0)?.toUpperCase() || 'G'}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-black text-[#123F30]">{customer.name}</h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(customer.status)}`}>
                    {getStatusLabel(customer.status, isMarathi)}
                  </span>
                </div>
                <p className="text-xs font-mono font-bold text-[#205D48] mt-0.5">{customer.customerCode}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetPin}
                className="px-3 py-2 min-h-[40px] bg-[#FAF6ED] hover:bg-rose-50 text-rose-700 text-xs font-extrabold rounded-xl flex items-center gap-1.5 border border-[#EAE3D2] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{isMarathi ? 'पिन रीसेट' : 'Reset PIN'}</span>
              </button>
            </div>
          </div>

          {/* Financial Snapshots */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#FFF7ED] border border-[#FED7AA]">
              <div className="text-[10px] font-extrabold text-[#9A3412]">{isMarathi ? 'बाकी बिल रक्कम' : 'Balance Due'}</div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <div className="text-lg font-black text-[#9A3412]">{formatCurrencyIN(totalPendingBalance)}</div>
                {Number(totalPendingBalance) > 0 && customer.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      customer.phone,
                      `नमस्कार ${customer.name}, बारामतीचा डबेवाला तर्फे आपली मेस फी ₹${Number(totalPendingBalance).toLocaleString('en-IN')} थकीत आहे. कृपया लवकरात लवकर जमा करावी. धन्यवाद!`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    title={isMarathi ? 'व्हॉट्सॲप थकबाकी स्मरणपत्र पाठवा' : 'Send WhatsApp Due Reminder'}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-2xs shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{isMarathi ? 'स्मरणपत्र' : 'Remind'}</span>
                  </a>
                )}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F0F6F2] border border-[#CCE6D8]">
              <div className="text-[10px] font-extrabold text-[#205D48]">{isMarathi ? 'अगाऊ जमा (Advance)' : 'Advance Balance'}</div>
              <div className="text-lg font-black text-[#123F30]">{formatCurrencyIN(customer.advanceBalance || 0)}</div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2]">
              <div className="text-[10px] font-extrabold text-stone-500">{isMarathi ? 'सामील तारीख' : 'Joined On'}</div>
              <div className="text-sm font-black text-[#123F30] mt-0.5">{formatDateIST(customer.joiningDate || customer.createdAt, isMarathi)}</div>
            </div>
          </div>

          {/* Monthly Tiffin Summary & Payment Summary */}
          {(() => {
            const tiffinSummary = customer.monthlyTiffinSummary || {};
            const paySummary = customer.paymentSummary || {};
            const hasAllowance = tiffinSummary.monthlyAllowance !== null && tiffinSummary.monthlyAllowance !== undefined;
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Monthly Tiffin Summary */}
                <div className="p-4 rounded-2xl bg-[#F0F6F2]/70 border border-[#CCE6D8] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-[#123F30] flex items-center gap-1.5">
                      <Utensils className="w-3.5 h-3.5 text-[#205D48]" />
                      <span>{isMarathi ? 'मासिक डबा / जेवण सारांश' : 'Monthly Tiffin Summary'}</span>
                    </h3>
                    {tiffinSummary.attendancePercentage !== null && tiffinSummary.attendancePercentage !== undefined && (
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#CCE6D8] text-[10px] font-extrabold text-[#205D48]">
                        {tiffinSummary.attendancePercentage}% {isMarathi ? 'हजेरी' : 'Used'}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white rounded-xl p-2 border border-[#CCE6D8]/70">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'वापरलेले डबे' : 'Consumed This Month'}</span>
                      <span className="font-black text-sm text-[#123F30] font-mono">{Number(tiffinSummary.consumedThisMonth || 0)}</span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#CCE6D8]/70">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'मासिक मर्यादा / शिल्लक' : 'Allowance / Remaining'}</span>
                      <span className="font-black text-sm text-[#205D48] font-mono">
                        {hasAllowance
                          ? `${tiffinSummary.monthlyAllowance} / ${tiffinSummary.remainingTiffins}`
                          : isMarathi ? 'अमर्यादित' : 'No limit'}
                      </span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#CCE6D8]/70">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'दुपारचे जेवण' : 'Lunch Count'}</span>
                      <span className="font-bold text-[#123F30] font-mono">{Number(tiffinSummary.lunchCount || 0)}</span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#CCE6D8]/70">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'रात्रीचे जेवण' : 'Dinner Count'}</span>
                      <span className="font-bold text-[#123F30] font-mono">{Number(tiffinSummary.dinnerCount || 0)}</span>
                    </div>
                  </div>
                </div>

                {/* Payment Summary */}
                <div className="p-4 rounded-2xl bg-[#FAF6ED]/80 border border-[#EAE3D2] space-y-2.5">
                  <h3 className="text-xs font-extrabold text-[#123F30] flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-[#205D48]" />
                    <span>{isMarathi ? 'पेमेंट सारांश' : 'Payment Summary'}</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white rounded-xl p-2 border border-[#EAE3D2]">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'एकूण सबस्क्रिप्शन' : 'Total Subscription'}</span>
                      <span className="font-black text-sm text-[#123F30] font-mono">{formatCurrencyIN(paySummary.totalSubscriptionAmount || 0)}</span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#EAE3D2]">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'प्रमाणित जमा' : 'Verified Paid'}</span>
                      <span className="font-black text-sm text-[#205D48] font-mono">{formatCurrencyIN(paySummary.totalVerifiedPayments || 0)}</span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#EAE3D2]">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'शिल्लक देय' : 'Remaining Due'}</span>
                      <span className={`font-black text-sm font-mono ${Number(paySummary.remainingAmountDue ?? totalPendingBalance) > 0 ? 'text-[#9A3412]' : 'text-[#205D48]'}`}>
                        {formatCurrencyIN(paySummary.remainingAmountDue ?? totalPendingBalance)}
                      </span>
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-[#EAE3D2]">
                      <span className="text-[10px] text-stone-500 block">{isMarathi ? 'पडताळणी प्रलंबित' : 'Pending Verification'}</span>
                      <span className="font-bold text-amber-800 font-mono">{formatCurrencyIN(paySummary.pendingVerificationAmount || 0)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Personal Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center gap-2.5 p-3 bg-[#FAF6ED]/70 rounded-xl border border-[#EAE3D2]">
              <Phone className="w-4 h-4 text-[#205D48]" />
              <div>
                <span className="text-[10px] font-bold text-stone-600 block">{isMarathi ? 'मोबाईल' : 'Mobile'}</span>
                <span className="font-bold font-mono text-[#123F30]">{customer.phone}</span>
              </div>
            </div>
            <div className="flex items-center gap-2.5 p-3 bg-[#FAF6ED]/70 rounded-xl border border-[#EAE3D2]">
              <Mail className="w-4 h-4 text-[#205D48]" />
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-stone-600 block">{isMarathi ? 'ईमेल' : 'Email'}</span>
                <span className="font-bold font-mono text-[#123F30] truncate block">{customer.email || '-'}</span>
              </div>
            </div>
            <div className="sm:col-span-2 flex items-start gap-2.5 p-3 bg-[#FAF6ED]/70 rounded-xl border border-[#EAE3D2]">
              <MapPin className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] font-bold text-stone-600 block">{isMarathi ? 'पत्ता व डबा रूट' : 'Address & Delivery Route'}</span>
                <span className="font-bold text-[#123F30]">
                  {customer.address || '-'} {customer.deliveryRoute ? `• ${customer.deliveryRoute}` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Section B: Subscription Info */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
              {isMarathi ? 'सबस्क्रिप्शन माहिती' : 'Subscription Information'}
            </h3>
            {latestSub ? (
              <div className="p-4 bg-[#F0F6F2] border border-[#CCE6D8] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-black text-[#123F30]">{latestSub.plan?.name}</h4>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(latestSub.status)}`}>
                      {getStatusLabel(latestSub.status, isMarathi)}
                    </span>
                  </div>
                  <p className="text-xs text-[#205D48] font-semibold mt-0.5">
                    {formatDateIST(latestSub.startDate, isMarathi)} – {formatDateIST(latestSub.endDate, isMarathi)} • {(latestSub.plan?.includedMeals || ['LUNCH', 'DINNER']).join(' + ')}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <span className="text-lg font-black text-[#123F30]">{formatCurrencyIN(latestSub.amount)}</span>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#78350F]">{isMarathi ? 'सक्रिय सबस्क्रिप्शन नाही' : 'No active subscription'}</span>
                <button
                  type="button"
                  onClick={() => setRenewOpen(true)}
                  className="px-3 py-1.5 bg-[#205D48] text-white text-xs font-extrabold rounded-xl cursor-pointer"
                >
                  {isMarathi ? 'प्लॅन जोडा' : 'Assign Plan'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: QR Pass Card */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-5 sm:p-6 border border-[#EAE3D2] shadow-xs flex flex-col justify-between text-center space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#205D48] bg-[#F0F6F2] px-3 py-1 rounded-full">
              <QrCode className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'डायनिंग QR पास' : 'Dining QR Pass'}</span>
            </div>
            <h3 className="font-extrabold text-[#123F30] text-sm mt-2">{isMarathi ? 'काऊंटर हजेरी कोड' : 'Counter Scan Code'}</h3>
          </div>

          <div className="p-4 bg-[#FAF6ED] border border-[#EAE3D2] rounded-2xl mx-auto">
            <QRCodeSVG id="customer-qr-code" value={customer.qrToken} size={156} level="H" includeMargin />
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-[#F5EFE6]">
            <button
              type="button"
              onClick={handleDownloadQr}
              className="flex-1 py-2.5 min-h-[42px] bg-[#205D48] text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'QR डाउनलोड' : 'Download QR'}</span>
            </button>
            <button
              type="button"
              onClick={handleRegenerateQr}
              title={isMarathi ? 'नवीन QR टोकन' : 'Regenerate QR'}
              className="min-w-[42px] min-h-[42px] flex items-center justify-center bg-[#FAF6ED] border border-[#EAE3D2] text-[#123F30] rounded-xl cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Sections C–H Tabs */}
      <div className="bg-white rounded-3xl border border-[#EAE3D2] shadow-xs overflow-hidden">
        <div className="flex items-center border-b border-[#EAE3D2] px-3 sm:px-5 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-3.5 px-3 sm:px-4 font-extrabold text-xs flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'border-[#205D48] text-[#205D48]' : 'border-transparent text-stone-500 hover:text-[#123F30]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 sm:p-6">
          {/* C. Attendance History */}
          {activeTab === 'attendance' && (
            customer.attendance?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                    <tr>
                      <th className="py-2.5 px-3">{isMarathi ? 'तारीख' : 'Date'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'जेवण' : 'Meal'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'स्कॅन वेळ (IST)' : 'Scan Time (IST)'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'पद्धत' : 'Method'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EFE6]">
                    {customer.attendance.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 px-3 font-bold">{a.date}</td>
                        <td className="py-2.5 px-3 font-bold text-[#205D48]">{a.mealType}</td>
                        <td className="py-2.5 px-3 font-mono">{formatTimeIST(a.scanTime, isMarathi)}</td>
                        <td className="py-2.5 px-3 text-stone-500">{a.method}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-stone-500 text-center py-8">{isMarathi ? 'अद्याप हजेरी नोंद नाही.' : 'No attendance records yet.'}</p>
            )
          )}

          {/* D. Billing & Payment History */}
          {activeTab === 'billing' && (
            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-black text-[#123F30] uppercase tracking-wider mb-2">
                  {isMarathi ? 'मासिक बिले / इनव्हॉइस' : 'Invoices'} ({customer.invoices?.length || 0})
                </h4>
                {customer.invoices?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                        <tr>
                          <th className="py-2.5 px-3">Invoice #</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'महिना' : 'Period'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'एकूण' : 'Total'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'बाकी' : 'Balance'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'स्थिती' : 'Status'}</th>
                          <th className="py-2.5 px-3 text-right">PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F5EFE6]">
                        {customer.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2.5 px-3 font-mono font-bold">{inv.invoiceNumber}</td>
                            <td className="py-2.5 px-3">{inv.billingMonth}/{inv.billingYear}</td>
                            <td className="py-2.5 px-3 font-bold">{formatCurrencyIN(inv.totalAmount)}</td>
                            <td className="py-2.5 px-3 font-black text-[#9A3412]">{formatCurrencyIN(inv.balanceDue)}</td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(inv.status)}`}>
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => downloadProtectedFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoiceNumber}.pdf`).catch((e) => toast.error(e.message))}
                                className="inline-flex items-center gap-1 text-[#205D48] font-extrabold hover:underline cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">{isMarathi ? 'कोणतेही बिल नाही.' : 'No invoices yet.'}</p>
                )}
              </div>

              <div>
                <h4 className="text-xs font-black text-[#123F30] uppercase tracking-wider mb-2">
                  {isMarathi ? 'पेमेंट व्यवहार इतिहास' : 'Payments History'} ({customer.payments?.length || 0})
                </h4>
                {customer.payments?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                        <tr>
                          <th className="py-2.5 px-3">{isMarathi ? 'पावती क्र.' : 'Receipt #'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'दिनांक (IST)' : 'Date (IST)'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'रक्कम' : 'Amount'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'पद्धत' : 'Method'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'UTR / संदर्भ' : 'Ref / UTR'}</th>
                          <th className="py-2.5 px-3">{isMarathi ? 'स्थिती' : 'Status'}</th>
                          <th className="py-2.5 px-3 text-right">{isMarathi ? 'पावती' : 'Receipt'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F5EFE6]">
                        {customer.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#123F30]">{p.paymentNumber}</td>
                            <td className="py-2.5 px-3">{formatDateIST(p.verifiedAt || p.createdAt, isMarathi)}</td>
                            <td className="py-2.5 px-3 font-black text-[#205D48]">{formatCurrencyIN(p.amount)}</td>
                            <td className="py-2.5 px-3 font-bold">{p.paymentMethod}</td>
                            <td className="py-2.5 px-3 font-mono text-stone-500">{p.transactionRef || '—'}</td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(p.status)}`}>
                                {getStatusLabel(p.status, isMarathi)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {p.status === 'VERIFIED' ? (
                                <button
                                  type="button"
                                  onClick={() => downloadProtectedFile(`/payments/${p.id}/receipt/pdf`, `Receipt_${p.paymentNumber}.pdf`).catch((e) => toast.error(e.message))}
                                  className="inline-flex items-center gap-1 text-[#205D48] font-extrabold hover:underline cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>{isMarathi ? 'पावती PDF' : 'Receipt'}</span>
                                </button>
                              ) : (
                                <span className="text-[10px] text-stone-600">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">{isMarathi ? 'अद्याप पेमेंट नोंद नाही.' : 'No payment records yet.'}</p>
                )}
              </div>
            </div>
          )}

          {/* E. Meal Skip Requests */}
          {activeTab === 'skips' && (
            customer.mealRequests?.length ? (
              <div className="space-y-2">
                {customer.mealRequests.map((mr) => (
                  <div key={mr.id} className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-extrabold text-[#123F30]">{mr.requestType} • {mr.mealType || 'ALL'}</div>
                      <div className="text-[11px] text-stone-500">
                        {formatDateIST(mr.startDate, isMarathi)} {mr.reason ? `• ${mr.reason}` : ''}
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(mr.status)}`}>
                      {mr.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-500 text-center py-8">{isMarathi ? 'कोणतीही सुट्टी विनंती नाही.' : 'No meal skip requests.'}</p>
            )
          )}

          {/* F. Extra Meals */}
          {activeTab === 'extraMeals' && (
            customer.extraMeals?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6ED] text-stone-600 font-extrabold border-b border-[#EAE3D2]">
                    <tr>
                      <th className="py-2.5 px-3">{isMarathi ? 'तारीख' : 'Date'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'जेवण' : 'Meal'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'नग' : 'Count'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'रक्कम' : 'Amount'}</th>
                      <th className="py-2.5 px-3">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EFE6]">
                    {customer.extraMeals.map((em) => (
                      <tr key={em.id}>
                        <td className="py-2.5 px-3">{em.date}</td>
                        <td className="py-2.5 px-3 font-bold">{em.mealType}</td>
                        <td className="py-2.5 px-3">{em.count}</td>
                        <td className="py-2.5 px-3 font-bold">{formatCurrencyIN(em.totalAmount)}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getStatusBadgeStyle(em.status)}`}>
                            {em.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-stone-500 text-center py-8">{isMarathi ? 'अतिरिक्त जेवणाची नोंद नाही.' : 'No extra meal orders.'}</p>
            )
          )}

          {/* G. Timeline */}
          {activeTab === 'timeline' && (
            activityTimeline.length ? (
              <div className="divide-y divide-[#F5EFE6]">
                {activityTimeline.map((ev) => (
                  <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-extrabold text-[#123F30]">{ev.title}</div>
                      <div className="text-[11px] text-stone-500">{ev.detail}</div>
                    </div>
                    <div className="text-[11px] text-stone-600 font-semibold shrink-0">
                      {formatTimeIST(ev.ts, isMarathi)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-500 text-center py-8">{isMarathi ? 'कोणत्याही नोंदी उपलब्ध नाहीत.' : 'No timeline events.'}</p>
            )
          )}

          {/* H. Notifications */}
          {activeTab === 'notifications' && (
            customer.notifications?.length ? (
              <div className="space-y-2">
                {customer.notifications.map((n) => (
                  <div key={n.id} className="p-3 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] flex items-start justify-between gap-2 text-xs">
                    <div>
                      <div className="font-extrabold text-[#123F30]">{n.title}</div>
                      <div className="text-[11px] text-stone-600 mt-0.5">{n.message}</div>
                    </div>
                    <span className="text-[10px] text-stone-600 shrink-0">{formatTimeIST(n.createdAt, isMarathi)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-500 text-center py-8">{isMarathi ? 'अद्याप सूचना पाठवलेल्या नाहीत.' : 'No notifications sent.'}</p>
            )
          )}
        </div>
      </div>

      {/* Shared Modals */}
      <EditCustomerModal customer={customer} open={editOpen} onClose={() => setEditOpen(false)} onSaved={fetchCustomer} isMarathi={isMarathi} />
      <QuickCustomerPaymentModal customer={customer} open={payOpen} onClose={() => setPayOpen(false)} onSaved={fetchCustomer} isMarathi={isMarathi} />
      <RenewSubscriptionModal customer={customer} plans={plans} open={renewOpen} onClose={() => setRenewOpen(false)} onSaved={fetchCustomer} isMarathi={isMarathi} />
      <DeactivateCustomerModal customer={customer} open={deactivateOpen} onClose={() => setDeactivateOpen(false)} onConfirm={handleDeactivateConfirm} loading={subActionLoading} isMarathi={isMarathi} />

      {/* Temporary PIN Modal */}
      {pinModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 border border-[#EAE3D2] shadow-2xl text-center">
            <h3 className="font-extrabold text-base text-[#123F30]">{isMarathi ? 'नवीन तात्पुरता पिन' : 'Temporary PIN'}</h3>
            <div className="p-4 bg-[#FAF6ED] rounded-2xl border border-[#EAE3D2] flex items-center justify-center gap-3">
              <span className="text-3xl font-mono font-black tracking-widest text-[#205D48]">{pinModal.pin}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(pinModal.pin);
                  setPinModal({ ...pinModal, copied: true });
                  toast.success(isMarathi ? 'पिन कॉपी केला!' : 'Copied!');
                }}
                className="p-2 bg-white rounded-xl border border-[#EAE3D2] cursor-pointer"
              >
                {pinModal.copied ? <Check className="w-4 h-4 text-[#205D48]" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPinModal({ open: false, pin: '', copied: false })}
              className="w-full py-2.5 bg-[#123F30] text-white font-extrabold rounded-xl text-xs cursor-pointer"
            >
              {isMarathi ? 'पूर्ण झाले' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
