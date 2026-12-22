import assert from 'node:assert/strict';
import { test } from 'node:test';

import type express from 'express';
import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { listenApp } from './listen.js';
import { expectResponse } from './standard/response.js';

const url = process.env['TEST_DATABASE_URL'];

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};

// #1327, #691. Needs a test DB with database/migrations applied; skipped without it.
test(
  'per-user settings: defaults first, each user keeps their own, a bad value is refused',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const users = ['settings-user-a', 'settings-user-b'];
    const cleanup = () => pool.query('DELETE FROM user_settings WHERE user_id = ANY($1)', [users]);
    await cleanup();
    const server = await listenApp(
      createApp(pool, { auth: asHeader, access: { ownerUserId: 'owner', isolated: true } }),
    );
    t.after(async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await cleanup();
      await pool.end();
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const call = async (user: string, method: string, body?: unknown) => {
      const response = await fetch(`http://127.0.0.1:${String(address.port)}/api/settings`, {
        method,
        headers: { 'x-test-user': user, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      return { status: response.status, data: text ? (JSON.parse(text) as unknown) : null };
    };

    const first = await call('settings-user-a', 'GET');
    expectResponse(operations, 'GET /api/settings', first);
    assert.equal(first.status, 200);
    assert.deepEqual(first.data, {
      settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
      saved: false,
    });

    const body = { timeZone: 'America/New_York', weightUnit: 'lb', currency: 'USD' };
    const saved = await call('settings-user-a', 'PUT', body);
    expectResponse(operations, 'PUT /api/settings', saved);
    assert.deepEqual(saved.data, { settings: body, saved: true });

    const again = await call('settings-user-a', 'GET');
    assert.deepEqual(again.data, { settings: body, saved: true });
    const other = await call('settings-user-b', 'GET');
    assert.deepEqual((other.data as { saved: boolean }).saved, false, 'user B has saved nothing');

    const bad = await call('settings-user-b', 'PUT', { ...body, timeZone: 'Mars/Base' });
    assert.equal(bad.status, 400);
  },
);
