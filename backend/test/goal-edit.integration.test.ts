import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { listenApp } from './listen.js';
import { expectResponse } from './standard/response.js';

// #757: a goal is changed in place, judged again from the saved sets, and leaves an audit row.
test(
  'a goal and a cardio goal can be edited and extended',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const server = await listenApp(createApp(pool));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const send = async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, data: (await res.json()) as { id: number } };
    };
    const exercise = 'Edit-goal-' + randomUUID();
    const goal = {
      exercise,
      target_weight: 100,
      target_reps: 5,
      start_date: '2020-01-01',
      deadline: '2020-01-31',
    };
    const cardio = {
      goal_type: 'count',
      kind: 'rowing',
      period: 'week',
      target_count: 3,
      start_date: '2020-01-01',
      deadline: '2020-01-31',
    };
    const made: string[] = [];
    const audit = async (entity: string, id: number) =>
      (
        await pool.query(
          "SELECT before, after FROM audit_log WHERE entity=$1 AND entity_id=$2 AND action='update'",
          [entity, String(id)],
        )
      ).rows as { before: Record<string, unknown>; after: Record<string, unknown> }[];
    try {
      const log = await send('POST', '/workouts', {
        date: '2020-02-10',
        title: 'After the goal ended',
        notes: '',
        sets: [{ exercise, machine_id: null, weight: 100, reps: 5, notes: '' }],
      });
      made.push('/workouts/' + log.data.id);
      const { id } = (await send('POST', '/goals', goal)).data;
      made.push('/goals/' + id);
      const achieved = async () =>
        ((await send('GET', '/goals')).data as unknown as { id: number; achieved: boolean }[]).find(
          (g) => g.id === id,
        )?.achieved;
      assert.equal(await achieved(), false);
      const extended = await send('PUT', '/goals/' + id, { ...goal, deadline: '2020-02-29' });
      expectResponse(operations, 'PUT /api/goals/:id', extended);
      assert.deepEqual(extended.data, { id, ...goal, deadline: '2020-02-29' });
      assert.equal(await achieved(), true);
      const [row, ...more] = await audit('goal', id);
      assert.equal(more.length, 0);
      assert.equal(row?.before['deadline'], '2020-01-31');
      assert.equal(row?.after['deadline'], '2020-02-29');
      assert.equal(
        (await send('PUT', '/goals/' + id, { ...goal, deadline: '2019-12-31' })).status,
        400,
      );
      assert.equal((await send('PUT', '/goals/2147483647', goal)).status, 404);

      const run = (await send('POST', '/cardio-goals', cardio)).data;
      made.push('/cardio-goals/' + run.id);
      const changed = await send('PUT', '/cardio-goals/' + run.id, {
        ...cardio,
        goal_type: 'distance',
        target_count: null,
        target_distance_km: 12.5,
      });
      expectResponse(operations, 'PUT /api/cardio-goals/:id', changed);
      const saved = changed.data as unknown as Record<string, unknown>;
      assert.equal(saved['target_distance_km'], 12.5);
      assert.equal(saved['target_count'], null);
      assert.equal((await audit('cardio_goal', run.id)).length, 1);
      assert.equal(
        (await send('PUT', '/cardio-goals/' + run.id, { ...cardio, target_count: null })).status,
        400,
      );
      assert.equal((await send('PUT', '/cardio-goals/2147483647', cardio)).status, 404);
    } finally {
      for (const path of made) await send('DELETE', path);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.end();
    }
  },
);
