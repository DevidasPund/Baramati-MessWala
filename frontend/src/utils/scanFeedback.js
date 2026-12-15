/**
 * Shared QR scan feedback utilities:
 * - Web Audio API tones (distinct success vs error/duplicate beeps)
 * - Haptic vibration feedback (graceful no-op when unsupported)
 * - Structured success/error/duplicate result builders with IST HH:MM formatting
 */

export const MEAL_LABELS = {
  BREAKFAST: { mr: 'नाश्ता', en: 'Breakfast' },
  LUNCH: { mr: 'दुपारचे जेवण', en: 'Lunch' },
  DINNER: { mr: 'रात्रीचे जेवण', en: 'Dinner' },
};

export function formatMealDisplay(mealType) {
  const key = String(mealType || '').toUpperCase();
  const entry = MEAL_LABELS[key];
  if (!entry) return key || 'जेवण';
  return `${entry.mr} (${entry.en})`;
}

export function formatScanTimeIST(scanTime, fallbackDate = new Date()) {
  const candidate = scanTime ? new Date(scanTime) : fallbackDate;
  if (!candidate || Number.isNaN(candidate.getTime())) {
    return '--:--';
  }
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(candidate);
  } catch {
    return candidate.toTimeString().slice(0, 5);
  }
}

export function playScanBeep(
  type = 'success',
  windowObj = typeof window !== 'undefined' ? window : undefined
) {
  try {
    const AudioCtx = windowObj?.AudioContext || windowObj?.webkitAudioContext;
    if (!AudioCtx) {
      return { played: false, reason: 'audio-unsupported' };
    }

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime || 0;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      // Crisp ascending two-note confirmation chime
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (type === 'queued') {
      // Neutral single-tone acknowledgement for offline queue storage (distinct from server confirmation)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      // Distinct lower descending buzz for error / duplicate rejection
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.setValueAtTime(190, now + 0.14);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.34);
    }

    if (typeof setTimeout === 'function' && typeof ctx.close === 'function') {
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 450);
    }

    return { played: true };
  } catch {
    return { played: false, reason: 'audio-failed' };
  }
}

export function triggerScanVibration(
  type = 'success',
  navigatorObj = typeof navigator !== 'undefined' ? navigator : undefined
) {
  try {
    if (!navigatorObj || typeof navigatorObj.vibrate !== 'function') {
      return { vibrated: false, reason: 'vibration-unsupported' };
    }
    const pattern = type === 'success' ? 80 : type === 'queued' ? 45 : [120, 60, 120];
    const ok = navigatorObj.vibrate(pattern);
    return { vibrated: ok !== false };
  } catch {
    return { vibrated: false, reason: 'vibration-failed' };
  }
}

export function triggerScanFeedback(type = 'success', adapters = {}) {
  const beep = playScanBeep(type, adapters.windowObj);
  const haptic = triggerScanVibration(type, adapters.navigatorObj);
  return { beep, haptic };
}

export function buildSuccessScanResult(res, fallbackMealType = 'LUNCH') {
  const payload = res?.data || {};
  const attendance = payload.attendance || {};
  const customer = payload.customer || attendance.customer || {};
  const mealType = payload.mealType || attendance.mealType || fallbackMealType;
  const scanTime = attendance.scanTime || payload.scanTime || new Date().toISOString();
  const markedAt = payload.markedAt || formatScanTimeIST(scanTime);

  return {
    status: 'success',
    success: true,
    customerName: customer.name || 'ग्राहक',
    customerCode: customer.code || customer.customerCode || '',
    planName: payload.plan || 'सक्रिय प्लॅन',
    mealType,
    mealLabel: formatMealDisplay(mealType),
    scanTime,
    markedAt,
    message: res?.message || 'ग्राहकाची उपस्थिती यशस्वीरित्या नोंदवली.',
  };
}

export function buildQueuedScanResult({
  customerCode = '',
  mealType = 'LUNCH',
  scannedAt = new Date().toISOString(),
  duplicateInQueue = false,
} = {}) {
  return {
    status: 'queued',
    success: false,
    queuedOffline: true,
    duplicateInQueue,
    customerName: customerCode
      ? `ऑफलाइन रांगेत सेव्ह (${customerCode})`
      : 'ऑफलाइन रांगेत सेव्ह (Queued Offline)',
    customerCode,
    planName: 'इंटरनेट आल्यावर सर्व्हरशी सिंक होईल',
    mealType,
    mealLabel: formatMealDisplay(mealType),
    scanTime: scannedAt,
    markedAt: formatScanTimeIST(scannedAt),
    message: duplicateInQueue
      ? 'हा स्कॅन आधीच ऑफलाइन रांगेत सेव्ह केला आहे. इंटरनेट सुरू झाल्यावर आपोआप सिंक होईल.'
      : 'स्कॅन ऑफलाइन रांगेत सुरक्षित सेव्ह झाला आहे (सर्व्हर पडताळणी इंटरनेट आल्यावर होईल).',
  };
}

export function buildErrorScanResult(err, fallbackMealType = 'LUNCH') {
  const errorPayload = err?.response?.data || {};
  const details =
    errorPayload.errors && typeof errorPayload.errors === 'object' && !Array.isArray(errorPayload.errors)
      ? errorPayload.errors
      : {};

  const code = err?.code || errorPayload.code || details.code || 'SCAN_REJECTED';
  const alreadyMarked = Boolean(details.alreadyMarked || code === 'ALREADY_MARKED');
  const existingScanTime = details.existingScanTime || null;
  const markedAt =
    details.markedAt || (existingScanTime ? formatScanTimeIST(existingScanTime) : null);

  const customerMeta = details.customer || null;
  const mealType = details.mealType || fallbackMealType;
  const planName = details.plan || null;

  const baseMessage = err?.message || errorPayload.message || 'हजेरी पडताळणी अयशस्वी';
  const duplicateBanner =
    alreadyMarked && markedAt
      ? `Already marked at ${markedAt}`
      : alreadyMarked
      ? 'Already marked for this meal'
      : null;

  return {
    status: alreadyMarked ? 'duplicate' : 'error',
    success: false,
    code,
    alreadyMarked,
    customerName: customerMeta?.name || '',
    customerCode: customerMeta?.code || customerMeta?.customerCode || '',
    planName,
    mealType,
    mealLabel: formatMealDisplay(mealType),
    markedAt,
    existingScanTime,
    duplicateBanner,
    message: baseMessage,
  };
}
