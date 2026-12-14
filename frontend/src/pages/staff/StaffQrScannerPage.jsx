import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Coffee,
  Utensils,
  Moon,
  Scan,
  Search,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';

const playChime = (type = 'success') => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'success') {
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch {
    // Ignore autoplay restriction before user interaction
  }
};

export const StaffQrScannerPage = () => {
  const [mealType, setMealType] = useState('LUNCH');
  const [manualToken, setManualToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [recentScans, setRecentScans] = useState([]);

  // Manual Customer Lookup Fallback
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState([]);
  const [searchingLookup, setSearchingLookup] = useState(false);

  const scannerRef = useRef(null);
  const lastScanRef = useRef({ token: '', timestamp: 0 });
  const isProcessingRef = useRef(false);

  // Determine default active meal based on Asia/Kolkata IST hour
  useEffect(() => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const hour = parseInt(parts.find((p) => p.type === 'hour')?.value || '12', 10);
    if (hour >= 6 && hour < 11) setMealType('BREAKFAST');
    else if (hour >= 11 && hour < 16) setMealType('LUNCH');
    else setMealType('DINNER');
  }, []);

  const { isLive } = useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback((evt) => {
      if (evt?.event !== 'ATTENDANCE_RECORDED') return;
      setRecentScans((prev) => {
        if (evt.attendanceId && prev.some((item) => item.attendanceId === evt.attendanceId)) {
          return prev;
        }
        return [
          {
            id: evt.attendanceId || Date.now(),
            attendanceId: evt.attendanceId,
            name: evt.customerName || 'ग्राहक',
            code: evt.customerCode || '',
            plan: evt.planName || '',
            mealType: evt.mealType || mealType,
            time: evt.scanTime
              ? new Date(evt.scanTime).toLocaleTimeString('mr-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              : new Date().toLocaleTimeString('mr-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            success: true,
          },
          ...prev.slice(0, 9),
        ];
      });
    }, [mealType]),
  });

  useEffect(() => {
    const q = lookupQuery.trim();
    if (q.length < 2) {
      setLookupResults([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setSearchingLookup(true);
      try {
        const res = await api.get('/staff/customers-search', { params: { search: q, limit: 6 } });
        setLookupResults(res?.data?.customers || []);
      } catch {
        setLookupResults([]);
      } finally {
        setSearchingLookup(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [lookupQuery]);

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Safe cleanup
      }
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        try {
          if (scannerRef.current.isScanning) {
            scannerRef.current.stop().catch(() => {});
          }
          scannerRef.current.clear();
        } catch {
          // Unmount cleanup
        }
      }
    };
  }, []);

  const handleProcessScan = async (tokenToUse, explicitCustomerId = null) => {
    const token = explicitCustomerId ? '' : (tokenToUse || manualToken.trim());
    if (!explicitCustomerId && !token) {
      toast.error('कृपया ग्राहकाचा QR टोकन कोड टाका किंवा स्कॅन करा.');
      return;
    }

    setLoading(true);
    try {
      const payload = explicitCustomerId
        ? { customerId: explicitCustomerId, mealType }
        : { qrToken: token, mealType };
      const res = await api.post('/attendance/scan-customer-qr', payload);

      playChime('success');
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(100);
      }

      const createdId = res.data?.attendance?.id;
      setScanResult({
        success: true,
        message: res.message || 'ग्राहकाची उपस्थिती यशस्वीरित्या नोंदवली.',
        data: res.data,
      });

      setRecentScans((prev) => {
        if (createdId && prev.some((item) => item.attendanceId === createdId)) {
          return prev;
        }
        return [
          {
            id: createdId || Date.now(),
            attendanceId: createdId,
            name: res.data?.customer?.name || 'ग्राहक',
            code: res.data?.customer?.code || '',
            plan: res.data?.plan || 'सक्रिय प्लॅन',
            mealType,
            time: new Date().toLocaleTimeString('mr-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            success: true,
          },
          ...prev.slice(0, 9),
        ];
      });

      toast.success(res.message || 'उपस्थिती नोंदवली!');
      setManualToken('');
      if (explicitCustomerId) {
        setLookupQuery('');
        setLookupResults([]);
      }
    } catch (err) {
      playChime('error');
      const errCode = err.code || err.response?.data?.code;
      const customerMeta = err.response?.data?.errors?.customer;
      const errMsg = err.message || 'हजेरी पडताळणी अयशस्वी';

      setScanResult({
        success: false,
        code: errCode,
        customer: customerMeta,
        message: errMsg,
      });

      setRecentScans((prev) => [
        {
          id: Date.now(),
          name: customerMeta?.name || (errCode === 'ALREADY_MARKED' ? 'आधीच नोंदवले' : 'अस्वीकृत'),
          code: customerMeta?.code || '',
          plan: errMsg,
          mealType,
          time: new Date().toLocaleTimeString('mr-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          success: false,
        },
        ...prev.slice(0, 9),
      ]);

      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setScanResult(null);
    setScanning(true);
    try {
      const html5QrCode = new Html5Qrcode('staff-qr-reader');
      scannerRef.current = html5QrCode;
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 12, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
        async (decodedText) => {
          const now = Date.now();
          if (lastScanRef.current.token === decodedText && now - lastScanRef.current.timestamp < 2500) {
            return;
          }
          if (isProcessingRef.current) return;
          isProcessingRef.current = true;
          lastScanRef.current = { token: decodedText, timestamp: now };
          try {
            await handleProcessScan(decodedText);
          } finally {
            setTimeout(() => {
              isProcessingRef.current = false;
            }, 600);
          }
        },
        () => {}
      );
    } catch (err) {
      let errMsg = 'कॅमेरा सुरू करता आला नाही. कृपया खाली मॅन्युअल ग्राहक शोध किंवा टोकन वापरा.';
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        errMsg = 'कॅमेरा परवानगी नाकारली आहे. कृपया ब्राउझर सेटिंग्जमधून कॅमेरा परवानगी चालू करा.';
      } else if (err?.name === 'NotFoundError') {
        errMsg = 'या डिव्हाइसवर कॅमेरा सापडला नाही.';
      } else if (err?.name === 'NotReadableError') {
        errMsg = 'कॅमेरा इतर ॲपमध्ये व्यस्त आहे.';
      }
      setCameraError(errMsg);
      toast.error(errMsg);
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Scan className="w-6 h-6 text-[#205D48]" />
            <span>काउंटर QR स्कॅनर टर्मिनल (Staff)</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            जेवणाच्या वेळी ग्राहकांचा QR कोड स्कॅन करा आणि त्वरित वैधता पडताळणी करा
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold self-start sm:self-auto ${isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
          <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          {isLive ? 'थेट सिंक सुरू (Live)' : 'सिंक कनेक्ट होत आहे'}
        </span>
      </div>

      {/* Meal Type Selector */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-700">सध्याचे जेवण निवडा:</span>
        <div className="flex gap-2">
          {[
            { id: 'BREAKFAST', label: 'नाश्ता', icon: Coffee },
            { id: 'LUNCH', label: 'दुपारचे जेवण', icon: Utensils },
            { id: 'DINNER', label: 'रात्रीचे जेवण', icon: Moon },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMealType(m.id)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all min-h-[44px] cursor-pointer ${
                mealType === m.id ? 'bg-[#205D48] text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <m.icon className="w-3.5 h-3.5" />
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Scanner + Manual Fallback Card */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
          <div className="relative bg-slate-950 rounded-2xl overflow-hidden aspect-square max-h-72 flex items-center justify-center border-4 border-slate-100 shadow-inner mx-auto">
            <div id="staff-qr-reader" className="w-full h-full" />
            {!scanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                <Camera className="w-10 h-10 text-slate-500" />
                <p className="text-xs font-semibold text-slate-300">स्कॅन करण्यासाठी कॅमेरा सुरू करा</p>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>{cameraError}</p>
            </div>
          )}

          {!scanning ? (
            <button
              type="button"
              onClick={startCamera}
              className="w-full py-3 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors min-h-[44px] cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>कॅमेरा सुरू करा</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors min-h-[44px] cursor-pointer"
            >
              <span>कॅमेरा थांबवा</span>
            </button>
          )}

          {/* Manual Token Fallback */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              QR टोकन मॅन्युअल एंट्री:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="उदा. bmw_qr_... किंवा bmw_sqr_..."
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => handleProcessScan(undefined, null)}
                disabled={loading}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl disabled:opacity-50 min-h-[44px] cursor-pointer"
              >
                {loading ? '...' : 'तपासा'}
              </button>
            </div>
          </div>

          {/* Manual Customer Code / Phone Lookup Fallback */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              कॅमेरा नसल्यास ग्राहक शोधा (नाव / कोड / मोबाईल):
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="नाव, BMW कोड किंवा 10-अंकी नंबर..."
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs min-h-[44px]"
              />
            </div>
            {searchingLookup && (
              <p className="text-[11px] text-slate-400 font-semibold">ग्राहक शोधत आहे...</p>
            )}
            {!searchingLookup && lookupResults.length > 0 && (
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {lookupResults.map((cust) => {
                  const sub = cust.subscriptions?.[0];
                  return (
                    <div
                      key={cust.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{cust.name}</span>
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          {cust.customerCode} • {cust.phone}
                        </p>
                        <p className="text-[10px] font-semibold text-emerald-700">
                          {sub ? sub.plan?.name : 'सक्रिय प्लॅन नाही'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleProcessScan(null, cust.id)}
                        className="px-3 py-2 rounded-lg bg-[#205D48] hover:bg-[#123F30] text-white font-bold text-[11px] shrink-0 disabled:opacity-50"
                      >
                        हजेरी नोंदवा
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Result & Live Recent Scans Card */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-5 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">पडताळणी निकाल (Verification Status)</h3>
            <p className="text-xs text-slate-400 font-semibold mt-0.5">रिअल-टाइम हजेरी पडताळणी</p>
          </div>

          {!scanResult ? (
            <div className="p-6 border border-dashed border-slate-200 rounded-2xl text-center text-slate-400 text-xs">
              ग्राहकाचा QR कोड स्कॅन करा किंवा वर ग्राहक शोधून हजेरी नोंदवा.
            </div>
          ) : scanResult.success ? (
            <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-md shadow-emerald-500/20">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900 text-[10px] font-black uppercase tracking-wider">
                  वैध / हजेरी नोंदवली
                </span>
                <h4 className="font-black text-lg text-emerald-950 mt-1">{scanResult.data?.customer?.name}</h4>
                <p className="text-xs font-mono font-bold text-emerald-700">{scanResult.data?.customer?.code}</p>
              </div>
              <p className="text-xs font-bold text-emerald-800">{scanResult.message}</p>
            </div>
          ) : (
            <div className={`p-5 rounded-2xl text-center space-y-3 border ${
              scanResult.code === 'ALREADY_MARKED'
                ? 'bg-amber-50 border-amber-200'
                : 'bg-rose-50 border-rose-200'
            }`}>
              <div className={`w-12 h-12 rounded-2xl text-white flex items-center justify-center mx-auto shadow-md ${
                scanResult.code === 'ALREADY_MARKED'
                  ? 'bg-amber-500 shadow-amber-500/20'
                  : 'bg-rose-500 shadow-rose-500/20'
              }`}>
                <AlertCircle className="w-7 h-7" />
              </div>
              {scanResult.customer?.name && (
                <p className="text-sm font-black text-slate-900">
                  {scanResult.customer.name} ({scanResult.customer.code})
                </p>
              )}
              <p className={`text-sm font-black ${scanResult.code === 'ALREADY_MARKED' ? 'text-amber-900' : 'text-rose-900'}`}>
                {scanResult.message}
              </p>
            </div>
          )}

          {/* Live Recent Scans Feed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>ताज्या नोंदी (Live Feed)</span>
              <span className="text-[11px] text-emerald-700">{recentScans.length} नोंदी</span>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {recentScans.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-3">अद्याप कोणतेही स्कॅन नाहीत.</p>
              ) : (
                recentScans.map((s) => (
                  <div
                    key={s.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                      s.success ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950' : 'bg-rose-50/70 border-rose-200 text-rose-950'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{s.name}</p>
                      <p className="text-[10px] opacity-80 truncate">
                        {s.code ? `${s.code} • ` : ''}{s.plan}
                      </p>
                    </div>
                    <span className="text-[10px] font-bold shrink-0 ml-2">{s.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
