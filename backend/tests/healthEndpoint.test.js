import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app, { isOriginAllowed } from '../src/app.js';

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

  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://baramati-messwala.web.app' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://baramati-messwala.web.app');
    const body = await res.json();
    assert.deepEqual(body, { status: 'healthy', application: 'MessMate' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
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
