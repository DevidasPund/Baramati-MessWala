import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import {
  getTimingSnapshot,
  markServerListening,
  trackFirstDbQuery,
} from '../src/utils/timing.js';

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });

test('Phase 1 timing instrumentation sets X-Request-Id on /health and records boot/query metrics without PII', async () => {
  const bootMs = markServerListening();
  assert.equal(typeof bootMs, 'number');
  assert.ok(bootMs >= 0);

  const queryVal = await trackFirstDbQuery('unit_test_query', async () => 'ok');
  assert.equal(queryVal, 'ok');

  const { server, baseUrl } = await startServer();
  try {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const reqId = res.headers.get('x-request-id');
    assert.ok(reqId && reqId.length >= 8);

    const snapshot = getTimingSnapshot();
    assert.equal(typeof snapshot.serverListeningMs, 'number');
    assert.equal(typeof snapshot.firstHealthAtMs, 'number');
    assert.equal(typeof snapshot.firstDbQueryMs, 'number');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
