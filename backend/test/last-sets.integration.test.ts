import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { listenApp } from './listen.js';
import { expectResponse } from './standard/response.js';

// #756: "last time" is the latest log with a completed set of the exercise, and only its completed sets.
test(
  'the last completed sets of an exercise are found by date and log order',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const server = await listenApp(createApp(pool));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const exercise = 'Last-sets-' + randomUUID();
    const made: number[] = [];
    const log = async (date: string, sets: { weight: number; completed: boolean }[]) => {
      const res = await fetch(`${base}/workouts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          date,
          title: 'Last sets',
          notes: '',
          sets: sets.map((s) => ({ exercise, machine_id: null, reps: 5, notes: '', ...s })),
        }),
      });
      assert.equal(res.status, 201);
      const { id } = (await res.json()) as { id: number };
      made.push(id);
      return id;
    };
    const last = async (query: Record<string, string>) => {
      const res = await fetch(`${base}/last-sets?${new URLSearchParams(query).toString()}`);
      const answer = { status: res.status, data: await res.json() };
      expectResponse(operations, 'GET /api/last-sets', answer);
      return (answer.data as { last: { date: string; sets: unknown[] } | null }).last;
    };
    try {
      assert.equal(await last({ exercise, date: '2020-01-31' }), null);
      await log('2020-01-10', [
        { weight: 60, completed: true },
        { weight: 62.5, completed: true },
        { weight: 70, completed: false },
      ]);
      const first = await log('2020-01-20', [{ weight: 80, completed: true }]);
      const second = await log('2020-01-20', [{ weight: 90, completed: true }]);
      await log('2020-01-25', [{ weight: 100, completed: false }]);

      const january10 = {
        date: '2020-01-10',
        machine_id: null,
        sets: [
          { weight: 60, reps: 5 },
          { weight: 62.5, reps: 5 },
        ],
      };
      const sets = async (query: Record<string, string>) => (await last(query))?.sets;
      assert.deepEqual(
        await sets({ exercise: ` ${exercise.toUpperCase()} `, date: '2020-01-31' }),
        [{ weight: 90, reps: 5 }],
        'a log with only planned sets is passed over, and the name is normalized',
      );
      assert.deepEqual(await last({ exercise, date: '2020-01-19' }), january10);
      assert.deepEqual(
        await sets({ exercise, date: '2020-01-20', before: String(second) }),
        [{ weight: 80, reps: 5 }],
        'the log being edited does not show itself',
      );
      assert.deepEqual(
        await last({ exercise, date: '2020-01-20', before: String(first) }),
        january10,
      );
      for (const bad of [`exercise=&date=2020-01-01`, `exercise=a&date=nope`, `exercise=a`])
        assert.equal((await fetch(`${base}/last-sets?${bad}`)).status, 400, bad);
    } finally {
      for (const id of made) await fetch(`${base}/workouts/${id}`, { method: 'DELETE' });
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  },
);
