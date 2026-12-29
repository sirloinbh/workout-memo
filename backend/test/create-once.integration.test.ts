import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenApp } from './listen.js';
import { routineInput } from './routine-fixture.js';

// #758: a create sent again with the same key, because its answer was lost, does not add a second record.
test(
  'a repeated create with the same key answers with the first record',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async (t) => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const server = await listenApp(createApp(pool));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const mark = 'Once-' + randomUUID();
    const send = async (method: string, path: string, body?: unknown, key?: string) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(key === undefined ? {} : { 'Idempotency-Key': key }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, data: (await res.json()) as { id: number; error?: string } };
    };
    const cases = [
      {
        path: '/cardio-sessions',
        body: { date: '2020-03-01', kind: 'running', duration_sec: 1800, memo: mark },
        other: { date: '2020-03-02', kind: 'running', duration_sec: 1800, memo: mark },
        count: 'SELECT count(*)::int n FROM cardio_sessions WHERE memo=$1',
      },
      {
        path: '/goals',
        body: {
          exercise: mark,
          target_weight: 100,
          target_reps: 5,
          start_date: '2020-01-01',
          deadline: '2020-02-01',
        },
        other: {
          exercise: mark,
          target_weight: 105,
          target_reps: 5,
          start_date: '2020-01-01',
          deadline: '2020-02-01',
        },
        count: 'SELECT count(*)::int n FROM goals WHERE exercise=$1',
      },
      {
        path: '/cardio-goals',
        body: {
          goal_type: 'count',
          kind: null,
          period: 'week',
          target_count: 3,
          start_date: '2020-01-01',
          deadline: '2020-02-01',
        },
        other: {
          goal_type: 'count',
          kind: null,
          period: 'week',
          target_count: 4,
          start_date: '2020-01-01',
          deadline: '2020-02-01',
        },
      },
      {
        path: '/routines',
        body: { ...routineInput(2), name: mark, start_date: '2001-01-01' },
        other: { ...routineInput(2), name: mark, start_date: '2001-01-02' },
        count: "SELECT count(*)::int n FROM routines WHERE plan->>'name'=$1",
      },
    ];
    try {
      for (const { path, body, other, count } of cases)
        await t.test(path, async () => {
          const key = randomUUID();
          const rows = async () =>
            count ? ((await pool.query(count, [mark])).rows[0] as { n: number }).n : null;
          // A refused request does not use up the key.
          assert.equal((await send('POST', path, {}, key)).status, 400);
          const first = await send('POST', path, body, key);
          assert.equal(first.status, 201);
          assert.deepEqual(await send('POST', path, body, key), first);
          if (count) assert.equal(await rows(), 1);
          // Two at once are serialized by the key.
          const twice = randomUUID();
          const [a, b] = await Promise.all([
            send('POST', path, body, twice),
            send('POST', path, body, twice),
          ]);
          assert.equal(a.data.id, b.data.id);
          assert.notEqual(a.data.id, first.data.id, 'another key is another record');
          assert.equal((await send('DELETE', `${path}/${a.data.id}`)).status, 200);
          assert.equal((await send('POST', path, other, key)).status, 409);
          assert.equal((await send('POST', path, body, 'not-a-key')).status, 400);
          // A repeat never brings a deleted record back.
          assert.equal((await send('DELETE', `${path}/${first.data.id}`)).status, 200);
          const gone = await send('POST', path, body, key);
          assert.equal(gone.status, 409);
          assert.match(gone.data.error ?? '', /deleted later/);
          if (count) assert.equal(await rows(), 0);
        });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.end();
    }
  },
);
