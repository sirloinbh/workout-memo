import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenApp } from './listen.js';
import { routineInput } from './routine-fixture.js';

// Starts before the routines of the other integration tests (2097 and later) and after every real date, so with this
// day as today the routines here are the only candidates.
const today = '2095-03-20';

test(
  'a routine is ended or deleted without touching saved workouts, and only a delete brings the one before it back (#753)',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const name = `Routine753-${randomUUID()}`;
    const server = await listenApp(createApp(pool, { today: () => today }));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json() };
    };
    const ids: number[] = [];
    const create = async (start: string) => {
      const input = routineInput(3);
      const saved = await call('/routines', 'POST', { ...input, name, start_date: start });
      assert.equal(saved.status, 201);
      ids.push(saved.data.id);
      return saved.data.id as number;
    };
    const inProgress = async () =>
      (await call('/routine-progress')).data.routine?.id as number | undefined;
    const statuses = async () => {
      const rows = (await call('/routines')).data as { id: number; status: string }[];
      return ids.map((id) => rows.find((r) => r.id === id)?.status);
    };
    let workoutId: number | undefined;
    try {
      const first = await create('2095-03-01');
      const second = await create('2095-03-10');
      const third = await create('2095-03-20');
      const later = await create('2095-04-01');
      assert.deepEqual(await statuses(), ['replaced', 'replaced', 'active', 'upcoming']);

      const workout = await call('/workouts', 'POST', {
        date: today,
        title: name,
        sets: [{ exercise: name, weight: 50, reps: 5 }],
      });
      assert.equal(workout.status, 201);
      workoutId = workout.data.id;
      await pool.query('INSERT INTO routine_rests(routine_id, rest_date) VALUES($1,$2)', [
        third,
        today,
      ]);

      // Deleting the routine in progress brings the one before it back.
      assert.deepEqual(await call(`/routines/${third}`, 'DELETE'), {
        status: 200,
        data: { ok: true },
      });
      assert.equal(await inProgress(), second);
      assert.deepEqual(await statuses(), ['replaced', 'active', undefined, 'upcoming']);
      const rests = await pool.query('SELECT 1 FROM routine_rests WHERE routine_id=$1', [third]);
      assert.equal(rests.rowCount, 0);
      assert.equal((await call(`/routines/${third}`, 'DELETE')).status, 404);

      // The audit rows hold the whole plan, also when it is longer than one value may be.
      const audit = await pool.query(
        "SELECT before FROM audit_log WHERE entity='routine' AND entity_id=$1 AND action='delete' ORDER BY id",
        [String(third)],
      );
      const rows = audit.rows.map((r) => r.before as { json?: string; plan?: unknown });
      const kept = rows[0]?.json ? JSON.parse(rows.map((r) => r.json).join('')) : rows[0];
      assert.equal(kept.plan.name, name);
      assert.equal(kept.plan.splits.length, 3);
      assert.deepEqual(kept.rests, [today]);

      // Only the routine in progress can be ended, and then none is in progress.
      assert.equal((await call(`/routines/${first}/end`, 'POST')).status, 409);
      assert.equal((await call(`/routines/${later}/end`, 'POST')).status, 409);
      for (let i = 0; i < 2; i++)
        assert.deepEqual(await call(`/routines/${second}/end`, 'POST'), {
          status: 200,
          data: { ended_on: today },
        });
      assert.equal(await inProgress(), undefined);
      assert.deepEqual(await statuses(), ['replaced', 'ended', undefined, 'upcoming']);
      assert.equal((await call(`/routines/${second}`)).data.ended_on, today);
      const rest = await call(`/routines/${second}/rests`, 'POST', { date: today });
      assert.equal(rest.status, 409);

      // A routine that starts after an ended one is followed as usual, and deleting it does not revive the ended one.
      const fresh = await create('2095-03-15');
      assert.equal(await inProgress(), fresh);
      assert.equal((await call(`/routines/${fresh}`, 'DELETE')).status, 200);
      assert.equal(await inProgress(), undefined);

      const journal = await pool.query('SELECT id FROM workouts WHERE id=$1', [workoutId]);
      assert.equal(journal.rowCount, 1, 'the saved workout stays');
    } finally {
      try {
        await pool.query("DELETE FROM routines WHERE plan->>'name' = $1", [name]);
        if (workoutId) await pool.query('DELETE FROM workouts WHERE id=$1', [workoutId]);
      } finally {
        server.close();
        await pool.end();
      }
    }
  },
);
