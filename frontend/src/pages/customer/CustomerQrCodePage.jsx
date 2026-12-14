import React, { useState, useEffect, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Download,
  ShieldCheck,
  User,
  Maximize2,
  X,
  WifiOff,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

const CACHE_KEY = 'messmate_cached_customer_qr';

const SUBSCRIPTION_STATUS_META = {
  ACTIVE: {
    label: 'सक्रिय प्लॅन (Active)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
  },
  PAUSED: {
    label: 'प्लॅन तात्पुरता बंद (Paused)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  PENDING: {
    label: 'मंजुरी प्रलंबित (Pending Approval)',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: AlertTriangle,
  },
  EXPIRED: {
    label: 'सबस्क्रिप्शन मुदत संपली (Expired)',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    icon: AlertTriangle,
  },
  CANCELLED: {
    label: 'सबस्क्रिप्शन रद्द (Cancelled)',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    icon: AlertTriangle,
  },
  NONE: {
    label: 'कोणताही प्लॅन नाही (No Plan)',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: AlertTriangle,
  },
};

export const CustomerQrCodePage = () => {
  const { user } = useAuth();
  const customer = user?.customer;

  const [fullscreen, setFullscreen] = useState(false);
  const [passData, setPassData] = useState(null);
  const [loadingPass, setLoadingPass] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isOfflinePass, setIsOfflinePass] = useState(false);
  const [cachedQr, setCachedQr] = useState(() => {
    try {
      const saved = localStorage.getItem(CACHE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const fetchDynamicQrPass = useCallback(async (silent = false) => {
    if (!silent) setLoadingPass(true);
    try {
      const res = await api.get('/customers/qr-pass');
      if (res?.data) {
        setPassData(res.data);
        setIsOfflinePass(false);
        const expMs = res.data.expiresAt ? new Date(res.data.expiresAt).getTime() : Date.now() + 120000;
        setSecondsLeft(Math.max(1, Math.floor((expMs - Date.now()) / 1000)));

        const fallbackStaticToken = res.data.staticQrToken || customer?.qrToken;
        if (fallbackStaticToken) {
          const dataToSave = {
            name: res.data.customer?.name || customer?.name,
            customerCode: res.data.customer?.customerCode || customer?.customerCode,
            qrToken: fallbackStaticToken,
            cachedAt: Date.now(),
          };
          localStorage.setItem(CACHE_KEY, JSON.stringify(dataToSave));
          setCachedQr(dataToSave);
        }
      }
    } catch {
      setIsOfflinePass(true);
    } finally {
      setLoadingPass(false);
    }
  }, [customer]);

  // Cache static QR fallback whenever Auth user updates
  useEffect(() => {
    if (customer?.qrToken) {
      const dataToSave = {
        name: customer.name,
        customerCode: customer.customerCode,
        qrToken: customer.qrToken,
        cachedAt: Date.now(),
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(dataToSave));
      setCachedQr(dataToSave);
    }
  }, [customer]);

  // Initial load + automatic 60s refresh for live dynamic signed QR
  useEffect(() => {
    fetchDynamicQrPass(false);
    const refreshTimer = setInterval(() => {
      fetchDynamicQrPass(true);
    }, 60000);
    return () => clearInterval(refreshTimer);
  }, [fetchDynamicQrPass]);

  // Live countdown every second
  useEffect(() => {
    if (!passData?.expiresAt) return undefined;
    const tick = setInterval(() => {
      const remaining = Math.max(0, Math.floor((new Date(passData.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        fetchDynamicQrPass(true);
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [passData?.expiresAt, fetchDynamicQrPass]);

  const activeName = passData?.customer?.name || customer?.name || cachedQr?.name || 'सभासद';
  const activeCode = passData?.customer?.customerCode || customer?.customerCode || cachedQr?.customerCode || '';
  const activeQrValue =
    (!isOfflinePass && passData?.signedQrToken) ||
    customer?.qrToken ||
    cachedQr?.qrToken ||
    '';

  const usingOfflineCard = isOfflinePass && !passData?.signedQrToken && Boolean(cachedQr?.qrToken);
  const effectiveSubStatus = passData?.activeSubscription
    ? 'ACTIVE'
    : passData?.latestSubscriptionStatus || 'NONE';
  const statusMeta = SUBSCRIPTION_STATUS_META[effectiveSubStatus] || SUBSCRIPTION_STATUS_META.NONE;
  const StatusIcon = statusMeta.icon;

  const handleDownload = () => {
    const svg = document.getElementById('my-personal-qr');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      canvas.width = img.width || 240;
      canvas.height = img.height || 240;
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `${activeCode || 'Baramati_MessWala'}_QR.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
      toast.success('QR कोड फोन गॅलरीमध्ये सेव्ह केला!');
    };
    img.src = url;
  };

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div className="text-center space-y-1">
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          माझा वैयक्तिक डायनिंग QR कोड
        </h1>
        <p className="text-xs text-slate-500 font-medium">
          जेवणाच्या वेळी मेस काऊंटरवर हा सुरक्षित QR पास स्कॅन करण्यासाठी दाखवा
        </p>
      </div>

      {usingOfflineCard && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold">
          <WifiOff className="w-4 h-4 text-amber-600" />
          <span>ऑफलाइन मोड: कॅश केलेला QR पास उपलब्ध आहे</span>
        </div>
      )}

      <div className="bg-white rounded-3xl p-5 sm:p-8 border border-slate-200 shadow-xl text-center space-y-5">
        <div className="space-y-1.5 pb-4 border-b border-slate-100">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-50 text-[#d6112b] rounded-full text-xs font-bold mb-1 border border-red-100">
            <User className="w-3.5 h-3.5" />
            <span>बारामतीचा डबेवाला सभासद</span>
          </div>
          <h2 className="text-xl font-black text-slate-900">{activeName}</h2>
          <p className="text-xs font-mono font-bold text-[#d6112b] tracking-wider">
            {activeCode}
          </p>

          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              <span>{passData?.activeSubscription?.planName || statusMeta.label}</span>
            </span>
          </div>
        </div>

        {/* Dynamic Signed QR */}
        <div className="p-4 bg-slate-50 rounded-3xl border border-slate-200 inline-block shadow-inner mx-auto relative group">
          {activeQrValue ? (
            <QRCodeSVG
              id="my-personal-qr"
              value={activeQrValue}
              size={220}
              level="H"
              includeMargin={true}
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400 font-medium">
              QR कोड लोड होत आहे...
            </div>
          )}
        </div>

        {/* Signed token TTL + refresh */}
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl border border-slate-200 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            {passData?.signedQrToken && !isOfflinePass ? (
              <span>नवीन सुरक्षित पास: {secondsLeft}s</span>
            ) : (
              <span>ऑफलाइन स्टॅटिक पास</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => fetchDynamicQrPass(false)}
            disabled={loadingPass}
            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-bold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPass ? 'animate-spin' : ''}`} />
            <span>रिफ्रेश</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all min-h-[44px]"
          >
            <Maximize2 className="w-4 h-4 text-blue-600" />
            <span>फुलस्क्रीन दाखवा</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-600/20 min-h-[44px]"
          >
            <Download className="w-4 h-4" />
            <span>गॅलरीमध्ये सेव्ह करा</span>
          </button>
        </div>

        <div className="space-y-2 text-xs text-slate-700 bg-blue-50/60 p-4 rounded-2xl border border-blue-100 text-left">
          <div className="flex items-center gap-2 font-bold text-blue-950">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>हजेरी नोंदणी नियम:</span>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            • आपल्या चालू सबस्क्रिप्शननुसार (दुपार / रात्र) दररोज वैध राहील.<br />
            • हा सुरक्षित QR पास दर २ मिनिटांनी आपोआप रिफ्रेश होतो आणि यात कोणताही वैयक्तिक फोन नंबर किंवा पासवर्ड नसतो.<br />
            • एका जेवणासाठी (दुपार किंवा रात्र) फक्त एकदाच हजेरी नोंदवली जाईल.
          </p>
        </div>
      </div>

      {/* Fullscreen QR Modal */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in">
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="absolute top-5 right-5 p-3 rounded-full bg-white/20 text-white hover:bg-white/30 transition-all min-h-[48px] min-w-[48px] flex items-center justify-center"
            title="बंद करा"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div>
              <h3 className="font-black text-lg text-slate-900">{activeName}</h3>
              <p className="text-xs font-mono font-bold text-blue-600">{activeCode}</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block shadow-inner mx-auto">
              {activeQrValue && (
                <QRCodeSVG
                  value={activeQrValue}
                  size={260}
                  level="H"
                  includeMargin={true}
                />
              )}
            </div>

            <p className="text-xs text-slate-500 font-semibold">
              मेस काऊंटर स्कॅनरसमोर हा कोड दाखवा {secondsLeft > 0 ? `(${secondsLeft}s)` : ''}
            </p>

            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-xs min-h-[44px]"
            >
              पूर्ण झाले / बंद करा
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
