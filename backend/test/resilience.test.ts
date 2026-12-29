import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';

import type { Pool, PoolClient } from 'pg';

import { createApp } from '../src/app.js';
import { createPool } from '../src/standard/db.js';
import { inTransaction, retryOnConflict } from '../src/transaction.js';
import { createPushService } from '../src/web-push.js';
import { summaryDelivery } from '../src/weekly-summary.js';
import { listenApp } from './listen.js';

// #361: the API keeps serving when the database drops a connection, a failed ROLLBACK does not hide
// the real error, /api/health does not depend on the auth middleware, and shutdown waits for a push.

test('an idle pool error and a client error are logged, not thrown', () => {
  const pool = new EventEmitter();
  const logged: string[] = [];
  createPool(pool as never, (message) => logged.push(message));
  const client = new EventEmitter();
  pool.emit('connect', client);
  assert.doesNotThrow(() => pool.emit('error', new Error('idle client lost')));
  assert.doesNotThrow(() => client.emit('error', new Error('connection reset')));
  assert.deepEqual(logged, ['Database connection failed']);
});

test('a failing ROLLBACK still reports the original error and destroys the client', async () => {
  const released: unknown[] = [];
  const client = {
    query: async (sql: string) => {
      if (sql === 'ROLLBACK') throw new Error('connection lost');
      return { rows: [] };
    },
    release: (destroy?: boolean) => released.push(destroy),
  };
  const pool = { connect: async () => client } as unknown as Pool;
  await assert.rejects(
    inTransaction(pool, async () => {
      throw new Error('the real failure');
    }),
    /the real failure/,
  );
  assert.deepEqual(released, [true]);
  const healthy = {
    query: async () => ({ rows: [] }),
    release: (destroy = false) => released.push(destroy),
  } as unknown as PoolClient;
  await inTransaction({ connect: async () => healthy } as unknown as Pool, async () => 1);
  assert.deepEqual(released, [true, false], 'a clean client goes back to the pool');
});

test('/api/health answers 200 even when the auth middleware rejects everything', async () => {
  const auth = (_req: unknown, res: { status: (n: number) => { json: (b: object) => void } }) =>
    res.status(401).json({ error: 'unauthorized' });
  const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
  const server = await listenApp(createApp(pool, { auth: auth as never }));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const base = `http://127.0.0.1:${address.port}/api`;
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/brands`)).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('the push stop function waits for a send in progress', async () => {
  const pool = {
    query: async (sql: string) => {
      if (sql.startsWith('SELECT'))
        return { rows: [{ endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' }] };
      return { rows: [] };
    },
  };
  let finishSend: () => void = () => undefined;
  let started = false;
  let finished = false;
  const push = createPushService(pool as never, {
    config: { subject: 'mailto:a@example.com', publicKey: 'p', privateKey: 'q' },
    send: () => {
      started = true;
      return new Promise<void>((resolve) => {
        finishSend = () => {
          finished = true;
          resolve();
        };
      });
    },
  });
  const sending = push.sendToUser(
    'u1',
    { title: 'Hello', body: 'Body', url: '/', tag: 't' },
    summaryDelivery,
  );
  while (!started) await new Promise((resolve) => setTimeout(resolve, 5));
  let stopped = false;
  const stopping = push.stop().then(() => (stopped = true));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(stopped, false, 'stop is still waiting for the send');
  finishSend();
  await stopping;
  await sending;
  assert.equal(finished, true);
});

// #663: a transaction that PostgreSQL aborts as a deadlock victim runs again; other errors do not.
test('retryOnConflict runs again after a deadlock or serialization failure, and only then', async () => {
  const conflict = (code: string) => Object.assign(new Error('conflict'), { code });
  let calls = 0;
  const result = await retryOnConflict(async () => {
    calls++;
    if (calls === 1) throw conflict('40P01');
    if (calls === 2) throw conflict('40001');
    return 'done';
  });
  assert.equal(result, 'done');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    retryOnConflict(async () => {
      calls++;
      throw conflict('40P01');
    }),
    { code: '40P01' },
  );
  assert.equal(calls, 3, 'it gives up after three attempts');

  calls = 0;
  await assert.rejects(
    retryOnConflict(async () => {
      calls++;
      throw conflict('23505');
    }),
    { code: '23505' },
  );
  assert.equal(calls, 1, 'any other error is thrown at once');
});
