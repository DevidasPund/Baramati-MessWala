import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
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
import { OfflineQueueStatusBanner } from '../../components/common/OfflineQueueStatusBanner';
import { useLanguage } from '../../context/LanguageContext';
import {
  useOfflineAttendanceQueue,
  shouldAttemptOfflineQueue,
} from '../../hooks/useOfflineAttendanceQueue';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';
import { QrScanResultCard } from '../../components/common/QrScanResultCard';
import {
  triggerScanFeedback,
  buildSuccessScanResult,
  buildErrorScanResult,
  buildQueuedScanResult,
} from '../../utils/scanFeedback';

const RESULT_AUTO_CLEAR_MS = 4500;

export const StaffQrScannerPage = () => {
  const { isMarathi } = useLanguage();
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
  const resultTimerRef = useRef(null);

  const {
    isOnline,
    syncing: syncingOffline,
    snapshot: offlineSnapshot,
    syncStats,
    storageError,
    queueScan,
    syncNow,
    retryFailed,
    dismissFailed,
  } = useOfflineAttendanceQueue({
    onSyncCompleted: (res) => {
      if (Array.isArray(res?.syncedDetails) && res.syncedDetails.length > 0) {
        setRecentScans((prev) => {
          const added = res.syncedDetails
            .filter((d) => !d.attendanceId || !prev.some((p) => p.attendanceId === d.attendanceId))
            .map((d) => ({
              id: d.attendanceId || `sync_${d.idempotencyKey}`,
              attendanceId: d.attendanceId,
              name: d.customerName || (isMarathi ? 'सिंक केलेला ग्राहक' : 'Synced Customer'),
              code: d.customerCode || '',
              plan: d.planName || (isMarathi ? 'ऑफलाइन सिंक पूर्ण' : 'Offline sync complete'),
              mealType: d.mealType || mealType,
              time: d.markedAt || '--:--',
              success: true,
            }));
          return [...added, ...prev].slice(0, 10);
        });
      }
    },
  });

  const scheduleResultClear = useCallback(() => {
    if (resultTimerRef.current) {
      clearTimeout(resultTimerRef.current);
    }
    resultTimerRef.current = setTimeout(() => {
      setScanResult(null);
      resultTimerRef.current = null;
    }, RESULT_AUTO_CLEAR_MS);
  }, []);

  const clearScanResult = useCallback(() => {
    if (resultTimerRef.current) {
      clearTimeout(resultTimerRef.current);
      resultTimerRef.current = null;
    }
    setScanResult(null);
  }, []);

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
        const locale = isMarathi ? 'mr-IN' : 'en-IN';
        return [
          {
            id: evt.attendanceId || Date.now(),
            attendanceId: evt.attendanceId,
            name: evt.customerName || (isMarathi ? 'ग्राहक' : 'Customer'),
            code: evt.customerCode || '',
            plan: evt.planName || '',
            mealType: evt.mealType || mealType,
            time: evt.scanTime
              ? new Date(evt.scanTime).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              : new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            success: true,
          },
          ...prev.slice(0, 9),
        ];
      });
    }, [mealType, isMarathi]),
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
      if (resultTimerRef.current) {
        clearTimeout(resultTimerRef.current);
      }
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

    const enqueueFallback = async () => {
      const queuedRes = await queueScan({
        scanMethod: 'STAFF_SCANS_CUSTOMER',
        qrToken: token,
        customerId: explicitCustomerId || null,
        mealType,
      });
      triggerScanFeedback(queuedRes.duplicateInQueue ? 'error' : 'queued');
      const queuedCard = buildQueuedScanResult({
        mealType,
        scannedAt: queuedRes.record?.scannedAt,
        duplicateInQueue: queuedRes.duplicateInQueue,
      });
      setScanResult(queuedCard);
      scheduleResultClear();

      if (!queuedRes.duplicateInQueue) {
        setRecentScans((prev) => [
          {
            id: queuedRes.record?.idempotencyKey || Date.now(),
            name: 'ऑफलाइन रांगेत सेव्ह',
            code: isMarathi ? 'सिंक बाकी' : 'Pending Sync',
            plan: isMarathi ? 'इंटरनेट आल्यावर सर्व्हरशी सिंक होईल' : 'Will sync automatically when online',
            mealType,
            time: queuedCard.markedAt,
            success: false,
          },
          ...prev.slice(0, 9),
        ]);
      }

      toast(
        queuedRes.duplicateInQueue
          ? (isMarathi ? 'हा स्कॅन आधीच ऑफलाइन रांगेत आहे.' : 'Scan is already in the offline queue.')
          : (isMarathi ? 'ऑफलाइन रांगेत सेव्ह केले (इंटरनेट आल्यावर सिंक होईल).' : 'Saved to offline queue (will sync when online).'),
        { icon: queuedRes.duplicateInQueue ? '⚠️' : '📴' }
      );
      setManualToken('');
      if (explicitCustomerId) {
        setLookupQuery('');
        setLookupResults([]);
      }
    };

    setLoading(true);
    try {
      if (!isOnline) {
        await enqueueFallback();
        return;
      }

      const payload = explicitCustomerId
        ? { customerId: explicitCustomerId, mealType }
        : { qrToken: token, mealType };
      const res = await api.post('/attendance/scan-customer-qr', payload);

      triggerScanFeedback('success');

      const createdId = res.data?.attendance?.id;
      const formattedResult = buildSuccessScanResult(res, mealType);
      setScanResult(formattedResult);
      scheduleResultClear();

      setRecentScans((prev) => {
        if (createdId && prev.some((item) => item.attendanceId === createdId)) {
          return prev;
        }
        return [
          {
            id: createdId || Date.now(),
            attendanceId: createdId,
            name: formattedResult.customerName,
            code: formattedResult.customerCode,
            plan: formattedResult.planName,
            mealType: formattedResult.mealType,
            time: formattedResult.markedAt,
            success: true,
          },
          ...prev.slice(0, 9),
        ];
      });

      toast.success(formattedResult.message || (isMarathi ? 'उपस्थिती नोंदवली!' : 'Attendance marked!'));
      setManualToken('');
      if (explicitCustomerId) {
        setLookupQuery('');
        setLookupResults([]);
      }
    } catch (err) {
      if (shouldAttemptOfflineQueue(err, isOnline)) {
        try {
          await enqueueFallback();
          return;
        } catch (queueErr) {
          err = {
            message: queueErr?.message || (isMarathi ? 'अवैध QR कोड किंवा ऑफलाइन स्टोरेज त्रुटी.' : 'Invalid QR code or offline storage error.'),
            code: queueErr?.code || 'OFFLINE_QUEUE_ERROR',
          };
        }
      }

      triggerScanFeedback('error');
      const errorResult = buildErrorScanResult(err, mealType);

      setScanResult(errorResult);
      scheduleResultClear();

      setRecentScans((prev) => [
        {
          id: Date.now(),
          name:
            errorResult.customerName ||
            (errorResult.alreadyMarked
              ? (isMarathi ? 'आधीच नोंदवले' : 'Already Marked')
              : (isMarathi ? 'अस्वीकृत' : 'Rejected')),
          code: errorResult.customerCode,
          plan: errorResult.duplicateBanner || errorResult.message,
          mealType: errorResult.mealType,
          time: errorResult.markedAt || new Date().toLocaleTimeString(isMarathi ? 'mr-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          success: false,
        },
        ...prev.slice(0, 9),
      ]);

      toast.error(
        errorResult.duplicateBanner
          ? `${errorResult.duplicateBanner} — ${errorResult.message}`
          : errorResult.message
      );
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
      let errMsg = isMarathi
        ? 'कॅमेरा सुरू करता आला नाही. कृपया खाली मॅन्युअल ग्राहक शोध किंवा टोकन वापरा.'
        : 'Unable to start camera. Use manual customer lookup or token entry below.';
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        errMsg = isMarathi
          ? 'कॅमेरा परवानगी नाकारली आहे. कृपया ब्राउझर सेटिंग्जमधून कॅमेरा परवानगी चालू करा.'
          : 'Camera permission denied. Please enable camera access in browser settings.';
      } else if (err?.name === 'NotFoundError') {
        errMsg = isMarathi ? 'या डिव्हाइसवर कॅमेरा सापडला नाही.' : 'No camera found on this device.';
      } else if (err?.name === 'NotReadableError') {
        errMsg = isMarathi ? 'कॅमेरा इतर ॲपमध्ये व्यस्त आहे.' : 'Camera is currently in use by another app.';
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
            <span>{isMarathi ? 'काउंटर QR स्कॅनर टर्मिनल (Staff)' : 'Counter QR Scanner Terminal (Staff)'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'जेवणाच्या वेळी ग्राहकांचा QR कोड स्कॅन करा आणि त्वरित वैधता पडताळणी करा'
              : 'Scan customer QR codes at mealtime for instant verification'}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold self-start sm:self-auto ${isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
          <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          {isLive ? (isMarathi ? 'थेट सिंक सुरू (Live)' : 'Live Sync Active') : (isMarathi ? 'सिंक कनेक्ट होत आहे' : 'Connecting...')}
        </span>
      </div>

      {/* Offline Queue Status Banner */}
      <OfflineQueueStatusBanner
        isOnline={isOnline}
        syncing={syncingOffline}
        snapshot={offlineSnapshot}
        syncStats={syncStats}
        storageError={storageError}
        onSyncNow={syncNow}
        onRetryFailed={retryFailed}
        onDismissFailed={dismissFailed}
      />

      {/* Meal Type Selector */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-700">
          {isMarathi ? 'सध्याचे जेवण निवडा:' : 'Select Meal Session:'}
        </span>
        <div className="flex gap-2">
          {[
            { id: 'BREAKFAST', label: isMarathi ? 'नाश्ता' : 'Breakfast', icon: Coffee },
            { id: 'LUNCH', label: isMarathi ? 'दुपारचे जेवण' : 'Lunch', icon: Utensils },
            { id: 'DINNER', label: isMarathi ? 'रात्रीचे जेवण' : 'Dinner', icon: Moon },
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
                <Camera className="w-10 h-10 text-slate-300" />
                <p className="text-xs font-semibold text-slate-300">
                  {isMarathi ? 'स्कॅन करण्यासाठी कॅमेरा सुरू करा' : 'Start camera to scan'}
                </p>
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
              <span>{isMarathi ? 'कॅमेरा सुरू करा' : 'Start Camera'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors min-h-[44px] cursor-pointer"
            >
              <span>{isMarathi ? 'कॅमेरा थांबवा' : 'Stop Camera'}</span>
            </button>
          )}

          {/* Manual Token Fallback */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {isMarathi ? 'QR टोकन मॅन्युअल एंट्री:' : 'Manual QR Token Entry:'}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder={isMarathi ? 'उदा. bmw_qr_... किंवा bmw_sqr_...' : 'e.g. bmw_qr_... or bmw_sqr_...'}
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => handleProcessScan(undefined, null)}
                disabled={loading}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl disabled:opacity-75 min-h-[44px] cursor-pointer"
              >
                {loading ? '...' : (isMarathi ? 'तपासा' : 'Verify')}
              </button>
            </div>
          </div>

          {/* Manual Customer Code / Phone Lookup Fallback */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {isMarathi ? 'कॅमेरा नसल्यास ग्राहक शोधा (नाव / कोड / मोबाईल):' : 'Search customer without camera (Name / Code / Mobile):'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isMarathi ? 'नाव, BMW कोड किंवा 10-अंकी नंबर...' : 'Name, BMW code or 10-digit mobile...'}
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs min-h-[44px]"
              />
            </div>
            {searchingLookup && (
              <p className="text-[11px] text-slate-600 font-semibold">
                {isMarathi ? 'ग्राहक शोधत आहे...' : 'Searching customers...'}
              </p>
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
                          <User className="w-3 h-3 text-slate-600 shrink-0" />
                          <span className="truncate">{cust.name}</span>
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          {cust.customerCode} • {cust.phone}
                        </p>
                        <p className="text-[10px] font-semibold text-emerald-700">
                          {sub ? sub.plan?.name : (isMarathi ? 'सक्रिय प्लॅन नाही' : 'No active plan')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleProcessScan(null, cust.id)}
                        className="px-3 py-2 rounded-lg bg-[#205D48] hover:bg-[#123F30] text-white font-bold text-[11px] shrink-0 disabled:opacity-75"
                      >
                        {isMarathi ? 'हजेरी नोंदवा' : 'Mark Attendance'}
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
            <h3 className="font-bold text-slate-900 text-sm">
              {isMarathi ? 'पडताळणी निकाल (Verification Status)' : 'Verification Status'}
            </h3>
            <p className="text-xs text-slate-600 font-semibold mt-0.5">
              {isMarathi ? 'रिअल-टाइम हजेरी पडताळणी' : 'Real-time attendance verification'}
            </p>
          </div>

          {!scanResult ? (
            <div className="p-6 border border-dashed border-slate-200 rounded-2xl text-center text-slate-600 text-xs">
              {isMarathi
                ? 'ग्राहकाचा QR कोड स्कॅन करा किंवा वर ग्राहक शोधून हजेरी नोंदवा.'
                : 'Scan a customer QR code or search above to mark attendance.'}
            </div>
          ) : (
            <QrScanResultCard result={scanResult} onDismiss={clearScanResult} />
          )}

          {/* Live Recent Scans Feed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>{isMarathi ? 'ताज्या नोंदी (Live Feed)' : 'Recent Scans (Live Feed)'}</span>
              <span className="text-[11px] text-emerald-700">
                {recentScans.length} {isMarathi ? 'नोंदी' : 'scans'}
              </span>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {recentScans.length === 0 ? (
                <p className="text-[11px] text-slate-600 text-center py-3">
                  {isMarathi ? 'अद्याप कोणतेही स्कॅन नाहीत.' : 'No scans recorded yet.'}
                </p>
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
