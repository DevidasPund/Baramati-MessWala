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
    assert.deepEqual(body, { status: 'ok', application: 'MessMate' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
