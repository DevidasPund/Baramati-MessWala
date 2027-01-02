import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRevenueMetricsFromRows, getMonthKeyIST } from '../src/services/revenueService.js';

test('Phase 6 revenueService: counts VERIFIED payments, excludes PENDING/REJECTED/PARTIAL, and deduplicates IDs', () => {
  const refDate = new Date('2027-02-15T10:00:00.000Z');
  const payments = [
    { id: 'p1', amount: 3000, status: 'VERIFIED', createdAt: '2027-02-10T05:00:00.000Z', verifiedAt: '2027-02-10T06:00:00.000Z' },
    // Duplicate row for p1 must not double-count
    { id: 'p1', amount: 3000, status: 'VERIFIED', createdAt: '2027-02-10T05:00:00.000Z', verifiedAt: '2027-02-10T06:00:00.000Z' },
    { id: 'p2', amount: 1500, status: 'VERIFIED', createdAt: '2027-02-15T08:00:00.000Z', verifiedAt: null },
    { id: 'p3', amount: 2000, status: 'PENDING', createdAt: '2027-02-15T08:00:00.000Z' },
    { id: 'p4', amount: 1200, status: 'REJECTED', createdAt: '2027-02-15T08:00:00.000Z' },
    { id: 'p5', amount: 500, status: 'PARTIAL', createdAt: '2027-02-15T08:00:00.000Z' },
  ];
  const invoices = [
    { id: 'i1', status: 'PENDING', balanceDue: 2500 },
    { id: 'i2', status: 'PARTIALLY_PAID', balanceDue: 1000 },
    { id: 'i3', status: 'OVERDUE', balanceDue: 1000 },
    { id: 'i4', status: 'PAID', balanceDue: 0 },
    { id: 'i5', status: 'CANCELLED', balanceDue: 5000 },
  ];

  const metrics = computeRevenueMetricsFromRows({ payments, invoices, referenceDate: refDate });
  assert.equal(metrics.monthKey, '2027-02');
  assert.equal(metrics.monthlyCollection, 4500);
  assert.equal(metrics.monthlyRevenue, 4500);
  assert.equal(metrics.todayCollection, 1500);
  assert.equal(metrics.pendingPayments, 4500);
  assert.equal(metrics.collectionRate, 50);
});

test('Phase 6 revenueService: enforces exact Asia/Kolkata month boundaries at UTC/IST transitions', () => {
  // Reference date: Feb 15, 2027 IST
  const refDate = new Date('2027-02-15T12:00:00.000Z');

  // 2027-01-31T18:29:59.999Z === 2027-01-31 23:59:59.999 IST (January - excluded from Feb)
  const janLastMillisecondIST = new Date('2027-01-31T18:29:59.999Z');
  // 2027-01-31T18:30:00.000Z === 2027-02-01 00:00:00.000 IST (February - included in Feb)
  const febFirstMillisecondIST = new Date('2027-01-31T18:30:00.000Z');
  // 2027-02-28T18:29:59.999Z === 2027-02-28 23:59:59.999 IST (February - included in Feb)
  const febLastMillisecondIST = new Date('2027-02-28T18:29:59.999Z');
  // 2027-02-28T18:30:00.000Z === 2027-03-01 00:00:00.000 IST (March - excluded from Feb)
  const marFirstMillisecondIST = new Date('2027-02-28T18:30:00.000Z');

  assert.equal(getMonthKeyIST(janLastMillisecondIST), '2027-01');
  assert.equal(getMonthKeyIST(febFirstMillisecondIST), '2027-02');
  assert.equal(getMonthKeyIST(febLastMillisecondIST), '2027-02');
  assert.equal(getMonthKeyIST(marFirstMillisecondIST), '2027-03');

  const payments = [
    { id: 'jan-end', amount: 1000, status: 'VERIFIED', verifiedAt: janLastMillisecondIST },
    { id: 'feb-start', amount: 2000, status: 'VERIFIED', verifiedAt: febFirstMillisecondIST },
    { id: 'feb-end', amount: 500, status: 'VERIFIED', verifiedAt: febLastMillisecondIST },
    { id: 'mar-start', amount: 9000, status: 'VERIFIED', verifiedAt: marFirstMillisecondIST },
  ];

  const metrics = computeRevenueMetricsFromRows({ payments, invoices: [], referenceDate: refDate });
  assert.equal(metrics.monthlyCollection, 2500);
});

test('Phase 6 revenueService: zero denominator returns null collectionRate instead of 100%', () => {
  const metrics = computeRevenueMetricsFromRows({
    payments: [],
    invoices: [],
    referenceDate: new Date('2027-02-15T12:00:00.000Z'),
  });
  assert.equal(metrics.monthlyCollection, 0);
  assert.equal(metrics.pendingPayments, 0);
  assert.equal(metrics.collectionRate, null);
});
