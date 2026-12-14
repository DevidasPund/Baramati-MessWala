import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import { authenticate, authorize } from '../src/middleware/auth.js';

describe('Firebase Auth Middleware & Dual-Mode /api/health', () => {
  test('1. /api/health returns structured status with database driver and non-secret firebase flag', async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
      const body = await res.json();
      assert.ok([200, 503].includes(res.status));
      assert.equal(body.application, 'MessMate');
      assert.ok(typeof body.firebase?.configured === 'boolean');
      assert.ok(typeof body.database?.driver === 'string');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('2. authenticate rejects missing or malformed bearer tokens with 401', async () => {
    let statusCode = 200;
    let payload = null;
    const req = { headers: {}, method: 'GET', query: {} };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        payload = body;
        return this;
      },
    };
    await authenticate(req, res, () => {});
    assert.equal(statusCode, 401);
    assert.equal(payload.success, false);
  });

  test('3. authorize blocks CUSTOMER from ADMIN-only routes with 403', () => {
    let statusCode = 200;
    const req = { user: { id: 'u1', role: 'CUSTOMER' } };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };
    authorize(['ADMIN'])(req, res, () => {});
    assert.equal(statusCode, 403);
  });
});
