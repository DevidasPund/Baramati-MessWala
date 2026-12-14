import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  playScanBeep,
  triggerScanVibration,
  triggerScanFeedback,
  formatScanTimeIST,
  formatMealDisplay,
  buildSuccessScanResult,
  buildErrorScanResult,
} from '../src/utils/scanFeedback.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('Audio and vibration play distinct feedback patterns when supported', () => {
  const freqCalls = [];
  const startCalls = [];
  let closed = false;

  class MockAudioContext {
    constructor() {
      this.currentTime = 1;
      this.destination = {};
      this.state = 'running';
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: (freq, time) => freqCalls.push({ freq, time }),
        },
        connect() {},
        start: (t) => startCalls.push(t),
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    close() {
      closed = true;
      return Promise.resolve();
    }
  }

  const vibrateArgs = [];
  const mockNav = {
    vibrate: (pattern) => {
      vibrateArgs.push(pattern);
      return true;
    },
  };

  const okFeedback = triggerScanFeedback('success', {
    windowObj: { AudioContext: MockAudioContext },
    navigatorObj: mockNav,
  });
  assert.equal(okFeedback.beep.played, true);
  assert.equal(okFeedback.haptic.vibrated, true);
  assert.deepEqual(
    freqCalls.map((c) => c.freq),
    [784, 1046.5]
  );
  assert.deepEqual(vibrateArgs[0], 80);

  freqCalls.length = 0;
  const errFeedback = triggerScanFeedback('error', {
    windowObj: { AudioContext: MockAudioContext },
    navigatorObj: mockNav,
  });
  assert.equal(errFeedback.beep.played, true);
  assert.equal(errFeedback.haptic.vibrated, true);
  assert.deepEqual(
    freqCalls.map((c) => c.freq),
    [260, 190]
  );
  assert.deepEqual(vibrateArgs[1], [120, 60, 120]);
  assert.equal(startCalls.length, 2);
  assert.equal(typeof closed, 'boolean');
});

test('Unsupported or throwing audio and vibration APIs fail gracefully without throwing', () => {
  assert.deepEqual(playScanBeep('success', {}), {
    played: false,
    reason: 'audio-unsupported',
  });
  assert.deepEqual(triggerScanVibration('error', {}), {
    vibrated: false,
    reason: 'vibration-unsupported',
  });

  // Throwing AudioContext and vibrate implementations must be safely caught
  const throwingWin = {
    AudioContext: function BrokenAudio() {
      throw new Error('Autoplay policy blocked');
    },
  };
  const throwingNav = {
    vibrate: () => {
      throw new Error('Vibration disallowed');
    },
  };
  assert.deepEqual(triggerScanFeedback('error', { windowObj: throwingWin, navigatorObj: throwingNav }), {
    beep: { played: false, reason: 'audio-failed' },
    haptic: { vibrated: false, reason: 'vibration-failed' },
  });
});

test('buildSuccessScanResult normalizes customer, plan, meal, and Asia/Kolkata HH:MM time', () => {
  const isoScanTime = '2026-12-14T07:45:00.000Z'; // 13:15 IST
  assert.equal(formatScanTimeIST(isoScanTime), '13:15');
  assert.equal(formatMealDisplay('LUNCH'), 'दुपारचे जेवण (Lunch)');

  const res = buildSuccessScanResult(
    {
      message: 'ग्राहक खाते मंजूर आहे. उपस्थिती नोंदवली.',
      data: {
        plan: '2 Time Meal Plan',
        mealType: 'LUNCH',
        markedAt: '13:15',
        customer: { name: 'Rohan Patil', code: 'BMW-2026-101' },
        attendance: { id: 'att-1', scanTime: isoScanTime, mealType: 'LUNCH' },
      },
    },
    'LUNCH'
  );

  assert.equal(res.status, 'success');
  assert.equal(res.success, true);
  assert.equal(res.customerName, 'Rohan Patil');
  assert.equal(res.customerCode, 'BMW-2026-101');
  assert.equal(res.planName, '2 Time Meal Plan');
  assert.equal(res.mealType, 'LUNCH');
  assert.equal(res.markedAt, '13:15');
});

test('buildErrorScanResult builds duplicate "Already marked at HH:MM" and non-success error payloads', () => {
  const dupErr = {
    code: 'ALREADY_MARKED',
    message: 'आजच्या या जेवणाची उपस्थिती आधीच नोंदवली आहे (Already marked at 13:15).',
    response: {
      data: {
        code: 'ALREADY_MARKED',
        errors: {
          code: 'ALREADY_MARKED',
          alreadyMarked: true,
          markedAt: '13:15',
          existingScanTime: '2026-12-14T07:45:00.000Z',
          mealType: 'LUNCH',
          plan: '2 Time Meal Plan',
          customer: { name: 'Rohan Patil', code: 'BMW-2026-101' },
        },
      },
    },
  };

  const dupResult = buildErrorScanResult(dupErr, 'LUNCH');
  assert.equal(dupResult.status, 'duplicate');
  assert.equal(dupResult.success, false);
  assert.equal(dupResult.alreadyMarked, true);
  assert.equal(dupResult.duplicateBanner, 'Already marked at 13:15');
  assert.equal(dupResult.customerName, 'Rohan Patil');
  assert.equal(dupResult.planName, '2 Time Meal Plan');

  const expiredErr = {
    code: 'SUBSCRIPTION_EXPIRED',
    message: 'ग्राहकाच्या सबस्क्रिप्शनची मुदत संपली आहे.',
    response: {
      data: {
        code: 'SUBSCRIPTION_EXPIRED',
        errors: {
          code: 'SUBSCRIPTION_EXPIRED',
          alreadyMarked: false,
          customer: { name: 'Sagar Kale', code: 'BMW-2026-102' },
        },
      },
    },
  };
  const expiredResult = buildErrorScanResult(expiredErr, 'DINNER');
  assert.equal(expiredResult.status, 'error');
  assert.equal(expiredResult.success, false);
  assert.equal(expiredResult.alreadyMarked, false);
  assert.equal(expiredResult.duplicateBanner, null);
  assert.equal(expiredResult.customerName, 'Sagar Kale');
});

test('Admin, Staff, and Customer scanner pages integrate shared feedback, result card, and auto-clear timers', () => {
  for (const relPath of [
    'pages/admin/AdminQrScannerPage.jsx',
    'pages/staff/StaffQrScannerPage.jsx',
    'pages/customer/CustomerScanMessQrPage.jsx',
  ]) {
    const src = fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
    assert.match(src, /triggerScanFeedback/);
    assert.match(src, /QrScanResultCard/);
    assert.match(src, /clearTimeout\(resultTimerRef\.current\)/);
  }

  const adminSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/admin/AdminQrScannerPage.jsx'), 'utf8');
  assert.match(adminSrc, /!err\.response/, 'HTTP validation errors must not be queued as offline');
});
