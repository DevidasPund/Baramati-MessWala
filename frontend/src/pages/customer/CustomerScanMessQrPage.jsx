import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Scan, Camera } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import api from '../../services/api';
import { OfflineQueueStatusBanner } from '../../components/common/OfflineQueueStatusBanner';
import {
  useOfflineAttendanceQueue,
  shouldAttemptOfflineQueue,
} from '../../hooks/useOfflineAttendanceQueue';
import { QrScanResultCard } from '../../components/common/QrScanResultCard';
import {
  triggerScanFeedback,
  buildSuccessScanResult,
  buildErrorScanResult,
  buildQueuedScanResult,
} from '../../utils/scanFeedback';
import { useLanguage } from '../../context/LanguageContext';

export const CustomerScanMessQrPage = () => {
  const { isMarathi } = useLanguage();
  const [scanning, setScanning] = useState(false);
  const [manualSessionToken, setManualSessionToken] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const scannerRef = useRef(null);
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
  } = useOfflineAttendanceQueue();

  const scheduleClearResult = () => {
    if (resultTimerRef.current) clearTimeout(resultTimerRef.current);
    resultTimerRef.current = setTimeout(() => {
      setResult(null);
      resultTimerRef.current = null;
    }, 5000);
  };

  const startCamera = async () => {
    setScanning(true);
    setResult(null);

    try {
      const html5QrCode = new Html5Qrcode('mess-qr-reader');
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        async (decodedText) => {
          await submitMessScan(decodedText);
          stopCamera();
        },
        (error) => {}
      );
    } catch (err) {
      toast.error(
        isMarathi
          ? 'कॅमेरा ॲक्सेस मिळाला नाही. तुम्ही खालील इनपुटमध्ये कोड टाकू शकता.'
          : 'Camera access denied. You can enter the code in the input below.'
      );
      setScanning(false);
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current && scanning) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (err) {}
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      if (resultTimerRef.current) clearTimeout(resultTimerRef.current);
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const submitMessScan = async (sessionToken) => {
    if (!sessionToken) {
      toast.error(isMarathi ? 'कृपया व्हॅलिड QR कोड स्कॅन करा किंवा कोड टाका' : 'Please scan a valid QR code or enter the code');
      return;
    }

    const detectCurrentMealType = () => {
      const hour = new Date().getHours();
      if (hour >= 6 && hour < 11) return 'BREAKFAST';
      if (hour >= 11 && hour < 16) return 'LUNCH';
      return 'DINNER';
    };

    const enqueueCustomerFallback = async () => {
      const mealType = detectCurrentMealType();
      const queuedRes = await queueScan({
        scanMethod: 'CUSTOMER_SCANS_MESS',
        sessionToken,
        mealType,
      });
      triggerScanFeedback(queuedRes.duplicateInQueue ? 'error' : 'queued');
      const queuedCard = buildQueuedScanResult({
        mealType,
        scannedAt: queuedRes.record?.scannedAt,
        duplicateInQueue: queuedRes.duplicateInQueue,
      });
      setResult(queuedCard);
      scheduleClearResult();
      toast(
        queuedRes.duplicateInQueue
          ? (isMarathi ? 'हा मेस QR स्कॅन आधीच ऑफलाइन रांगेत आहे.' : 'This Mess QR scan is already in the offline queue.')
          : (isMarathi ? 'मेस QR स्कॅन ऑफलाइन रांगेत सेव्ह झाला आहे.' : 'Mess QR scan saved to offline queue.'),
        { icon: queuedRes.duplicateInQueue ? '⚠️' : '📴' }
      );
      setManualSessionToken('');
    };

    setLoading(true);
    try {
      if (!isOnline) {
        await enqueueCustomerFallback();
        return;
      }

      const res = await api.post('/attendance/scan/mess-qr', { sessionToken });
      triggerScanFeedback('success');
      const formatted = buildSuccessScanResult(res);
      setResult(formatted);
      scheduleClearResult();
      toast.success(formatted.message || (isMarathi ? 'हजेरी यशस्वी!' : 'Attendance marked!'));
      try {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
        });
      } catch {
        // Ignore confetti errors
      }
    } catch (err) {
      if (shouldAttemptOfflineQueue(err, isOnline)) {
        try {
          await enqueueCustomerFallback();
          return;
        } catch (queueErr) {
          err = {
            message:
              queueErr?.message ||
              (isMarathi ? 'अवैध मेस QR कोड किंवा ऑफलाइन स्टोरेज त्रुटी.' : 'Invalid Mess QR code or offline storage error.'),
            code: queueErr?.code || 'OFFLINE_QUEUE_ERROR',
          };
        }
      }

      triggerScanFeedback('error');
      const errorFormatted = buildErrorScanResult(err);
      setResult(errorFormatted);
      scheduleClearResult();
      toast.error(
        errorFormatted.duplicateBanner
          ? `${errorFormatted.duplicateBanner} — ${errorFormatted.message}`
          : errorFormatted.message
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div className="text-center space-y-1">
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center justify-center gap-2">
          <Scan className="w-6 h-6 text-blue-600" />
          <span>{isMarathi ? 'मेस QR स्कॅनर (पद्धत १)' : 'Mess QR Scanner (Method 1)'}</span>
        </h1>
        <p className="text-xs text-slate-600 font-medium">
          {isMarathi
            ? 'मेसच्या काऊंटरवरील डायनॅमिक QR कोड स्कॅन करून तात्काळ हजेरी नोंदवा'
            : 'Scan the dynamic QR code at the mess counter to mark attendance instantly'}
        </p>
      </div>

      <OfflineQueueStatusBanner
        isOnline={isOnline}
        syncing={syncingOffline}
        snapshot={offlineSnapshot}
        syncStats={syncStats}
        storageError={storageError}
        onSyncNow={syncNow}
        onRetryFailed={retryFailed}
        onDismissFailed={dismissFailed}
        compact
      />

      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xl space-y-6">
        {/* Camera Scanner Viewport */}
        <div className="relative overflow-hidden rounded-2xl bg-slate-900 min-h-[280px] flex items-center justify-center border border-slate-800">
          <div id="mess-qr-reader" className="w-full h-full"></div>

          {!scanning && !result && (
            <div className="text-center p-6 space-y-3 z-10">
              <div className="w-16 h-16 rounded-full bg-white/10 text-white flex items-center justify-center mx-auto backdrop-blur-xs">
                <Camera className="w-8 h-8 text-blue-400" />
              </div>
              <p className="text-xs text-slate-300 font-medium">
                {isMarathi ? 'कॅमेरा सुरू करण्यासाठी खालील बटण दाबा' : 'Press the button below to start the camera'}
              </p>
            </div>
          )}

          {scanning && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-56 h-56 border-2 border-blue-400 border-dashed rounded-2xl animate-pulse"></div>
            </div>
          )}
        </div>

        {/* Scan Actions */}
        <div className="flex gap-3">
          {!scanning ? (
            <button
              onClick={startCamera}
              className="flex-1 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-blue-600/20"
            >
              <Camera className="w-4 h-4" />
              <span>{isMarathi ? 'कॅमेरा सुरू करा' : 'Start Camera'}</span>
            </button>
          ) : (
            <button
              onClick={stopCamera}
              className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-rose-600/20"
            >
              <span>{isMarathi ? 'कॅमेरा थांबवा' : 'Stop Camera'}</span>
            </button>
          )}
        </div>

        {/* Manual Token Input Fallback */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <label className="block text-xs font-bold text-slate-700">
            {isMarathi ? 'किंवा थेट टोकन / कोड टाका:' : 'Or enter token / code directly:'}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={isMarathi ? 'मेस सेशन कोड प्रविष्ट करा...' : 'Enter mess session code...'}
              value={manualSessionToken}
              onChange={(e) => setManualSessionToken(e.target.value)}
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-mono"
            />
            <button
              onClick={() => submitMessScan(manualSessionToken)}
              disabled={loading || !manualSessionToken}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-75 text-white text-xs font-bold rounded-xl transition-all"
            >
              {loading ? (isMarathi ? 'नोंद होत आहे...' : 'Marking...') : (isMarathi ? 'सादर करा' : 'Submit')}
            </button>
          </div>
        </div>

        {/* Scan Result Alert */}
        {result && (
          <QrScanResultCard
            result={result}
            onDismiss={() => {
              if (resultTimerRef.current) clearTimeout(resultTimerRef.current);
              setResult(null);
            }}
          />
        )}
      </div>
    </div>
  );
};
