import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app, { isOriginAllowed } from '../src/app.js';
import { generateInvoicePDF } from '../src/utils/pdfInvoice.js';
import { generateExcelBuffer } from '../src/utils/excelExport.js';
import { runNonBlockingStartupTasks } from '../src/utils/startupTasks.js';

const startTestServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });

test('GET /health returns 200 without database dependency and CORS allows Firebase Hosting origins', async () => {
  assert.equal(isOriginAllowed('https://baramati-messwala.web.app'), true);
  assert.equal(isOriginAllowed('https://baramati-messwala.firebaseapp.com'), true);

  const prevChecker = app.locals.healthCheckDb;
  let dbCalled = false;
  app.locals.healthCheckDb = async () => {
    dbCalled = true;
    throw new Error('DB unavailable');
  };

  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://baramati-messwala.web.app' },
    });
    assert.equal(res.status, 200);
    assert.equal(dbCalled, false);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://baramati-messwala.web.app');
    const body = await res.json();
    assert.deepEqual(body, { status: 'healthy', application: 'MessMate' });
  } finally {
    app.locals.healthCheckDb = prevChecker;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /health/db reports connected (200) and failure (503) with latencyMs', async () => {
  const prevChecker = app.locals.healthCheckDb;
  const { server, baseUrl } = await startTestServer();
  try {
    app.locals.healthCheckDb = async () => true;
    const okRes = await fetch(`${baseUrl}/health/db`);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.status, 'healthy');
    assert.equal(okBody.application, 'MessMate');
    assert.equal(okBody.database.status, 'connected');
    assert.match(okBody.database.latencyMs, /^\d+ms$/);

    app.locals.healthCheckDb = async () => {
      throw new Error('Simulated connection timeout');
    };
    const failRes = await fetch(`${baseUrl}/health/db`);
    assert.equal(failRes.status, 503);
    const failBody = await failRes.json();
    assert.equal(failBody.status, 'unhealthy');
    assert.equal(failBody.database.status, 'error');
    assert.equal(failBody.database.latencyMs, 'N/A');
  } finally {
    app.locals.healthCheckDb = prevChecker;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Lazy-loaded PDF and Excel export utilities generate valid buffers', async () => {
  const pdfBuffer = await generateInvoicePDF(
    {
      invoiceNumber: 'INV-TEST-001',
      createdAt: new Date().toISOString(),
      status: 'PAID',
      periodStart: new Date().toISOString(),
      periodEnd: new Date().toISOString(),
      billingMonth: 1,
      billingYear: 2027,
      dueDate: new Date().toISOString(),
      subtotal: 1500,
      discount: 0,
      totalAmount: 1500,
      paidAmount: 1500,
      balanceDue: 0,
    },
    { name: 'Test Student', customerCode: 'BMW-2027-001', phone: '9000000000' },
    [{ description: 'Monthly Plan', quantity: 1, unitPrice: 1500, amount: 1500 }]
  );
  assert.ok(Buffer.isBuffer(pdfBuffer));
  assert.equal(pdfBuffer.subarray(0, 5).toString('utf8'), '%PDF-');

  const xlsxBuffer = await generateExcelBuffer([{ Name: 'Test', Amount: 1500 }], 'TestSheet');
  assert.ok(Buffer.isBuffer(xlsxBuffer));
  assert.equal(xlsxBuffer.subarray(0, 2).toString('utf8'), 'PK');
});

test('runNonBlockingStartupTasks tolerates failures in optional initialization', async () => {
  let cronCalled = false;
  await assert.doesNotReject(() =>
    runNonBlockingStartupTasks({
      initBuckets: async () => {
        throw new Error('Storage offline');
      },
      ensureCanonicalTwoPlans: async () => {
        throw new Error('DB offline');
      },
      initCronJobs: () => {
        cronCalled = true;
        throw new Error('Cron init warning');
      },
    })
  );
  assert.equal(cronCalled, true);
});

test('POST /api/internal/jobs/:jobName fails closed without SCHEDULER_SHARED_SECRET or invalid secret', async () => {
  const prevSecret = process.env.SCHEDULER_SHARED_SECRET;
  delete process.env.SCHEDULER_SHARED_SECRET;

  const { server, baseUrl } = await startTestServer();
  try {
    const unconfiguredRes = await fetch(`${baseUrl}/api/internal/jobs/daily-reminders`, {
      method: 'POST',
    });
    assert.equal(unconfiguredRes.status, 503);

    process.env.SCHEDULER_SHARED_SECRET = 'test-cloud-scheduler-secret-12345';
    const unauthorizedRes = await fetch(`${baseUrl}/api/internal/jobs/daily-reminders`, {
      method: 'POST',
      headers: { 'x-scheduler-secret': 'wrong-secret' },
    });
    assert.equal(unauthorizedRes.status, 401);

    const unknownJobRes = await fetch(`${baseUrl}/api/internal/jobs/unknown-job`, {
      method: 'POST',
      headers: { 'x-scheduler-secret': 'test-cloud-scheduler-secret-12345' },
    });
    assert.equal(unknownJobRes.status, 400);
  } finally {
    if (prevSecret === undefined) {
      delete process.env.SCHEDULER_SHARED_SECRET;
    } else {
      process.env.SCHEDULER_SHARED_SECRET = prevSecret;
    }
    await new Promise((resolve) => server.close(resolve));
  }
});
