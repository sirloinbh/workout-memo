import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { at, defined } from './at.js';
import { listenApp } from './listen.js';
import { type Call } from './response-call.js';
import { autoRoutineInput, routineInput } from './routine-fixture.js';
import { expectResponse, responseProblems } from './standard/response.js';

// #596: the routine, analysis and weight-step routes answer what their response schemas describe.
// Routines start in 2099, later than the other integration tests' routines, so these are the ones in progress.
const suffix = Date.now();

async function serve(pool: Pool, today: string) {
  const server = await listenApp(createApp(pool, { today: () => today }));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const call: Call = async (path, method = 'GET', body) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, data: text ? JSON.parse(text) : null };
  };
  return { call, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** Calls a route and checks the answer against the table; returns it. */
async function checked(call: Call, route: string, path: string, body?: unknown) {
  const method = route.split(' ')[0];
  const answer = await call(path, method, body);
  expectResponse(operations, route, answer);
  return answer;
}

test(
  'routine routes answer their response schemas (manual, auto with cardio, rests, nothing in progress)',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const workoutIds: number[] = [];
    const servers: { close: () => Promise<unknown> }[] = [];
    try {
      // A manual routine, in progress on its second training day.
      const manualToday = '2099-08-05';
      const manual = await serve(pool, manualToday);
      servers.push(manual);
      const manualInput = {
        ...routineInput(2),
        name: `Resp manual ${suffix}`,
        start_date: '2099-08-03',
      };
      const created = await checked(manual.call, 'POST /api/routines', '/routines', manualInput);
      assert.equal(created.status, 201);
      const manualId = created.data.id as number;
      await checked(manual.call, 'GET /api/routines', '/routines');
      await checked(manual.call, 'GET /api/routines/:id', `/routines/${manualId}`);
      const missing = await checked(manual.call, 'GET /api/routines/:id', '/routines/2147483000');
      assert.equal(missing.status, 404);
      const invalid = await checked(manual.call, 'POST /api/routines', '/routines', { name: '' });
      assert.equal(invalid.status, 400);
      const progress = await checked(manual.call, 'GET /api/routine-progress', '/routine-progress');
      assert.equal(progress.data.routine.id, manualId);
      // Rest today: applied (201), then the same request again (200, applied: false) and a cancel.
      const rest = await checked(
        manual.call,
        'POST /api/routines/:id/rests',
        `/routines/${manualId}/rests`,
        {
          date: manualToday,
        },
      );
      assert.equal(rest.status, 201);
      assert.equal(rest.data.applied, true);
      const replay = await manual.call(`/routines/${manualId}/rests`, 'POST', {
        date: manualToday,
      });
      assert.equal(replay.status, 200);
      // The 200 replay is the second documented success status; it has the same body shape as the 201.
      const restSchema = defined(operations['POST /api/routines/:id/rests'], 'rests operation')
        .response![1];
      assert.equal(restSchema.safeParse(replay.data).success, true);
      await checked(manual.call, 'GET /api/routine-progress', '/routine-progress');
      const wrongDay = await checked(
        manual.call,
        'DELETE /api/routines/:id/rests/:date',
        `/routines/${manualId}/rests/2099-08-04`,
      );
      assert.equal(wrongDay.status, 409);
      const cancel = await checked(
        manual.call,
        'DELETE /api/routines/:id/rests/:date',
        `/routines/${manualId}/rests/${manualToday}`,
      );
      assert.equal(cancel.data.applied, true);
      await checked(
        manual.call,
        'DELETE /api/routines/:id/rests/:date',
        `/routines/${manualId}/rests/2099-08-05`,
      );
      // A routine that does not exist.
      const noRoutine = await checked(
        manual.call,
        'POST /api/routines/:id/rests',
        '/routines/2147483000/rests',
        {
          date: manualToday,
        },
      );
      assert.equal(noRoutine.status, 404);

      // An auto routine with cardio, three sessions in; saved journals judge the first two as missed.
      const autoToday = '2099-09-09';
      const auto = await serve(pool, autoToday);
      servers.push(auto);
      const auto0 = autoRoutineInput();
      const autoInput = {
        ...auto0,
        name: `Resp auto ${suffix}`,
        start_date: '2099-09-07',
        weekly_workouts: 7,
        rest_days: [],
        splits: [
          {
            ...auto0.splits[0],
            exercises: at(auto0.splits, 0).exercises.map((e) => ({
              ...e,
              exercise: `${e.exercise} ${suffix}`,
            })),
            cardio: [
              { kind: 'running', intensity: 'zone2', minutes: 30 },
              {
                kind: 'rowing',
                intensity: 'interval',
                interval: { repeats: 4, work_sec: 60, recovery_sec: 60 },
              },
            ],
          },
        ],
      };
      assert.equal(
        (await checked(auto.call, 'POST /api/routines', '/routines', autoInput)).status,
        201,
      );
      for (const date of ['2099-09-07', '2099-09-08']) {
        const saved = await auto.call('/workouts', 'POST', {
          date,
          title: `Resp ${date}`,
          sets: [
            { exercise: at(at(autoInput.splits, 0).exercises, 0).exercise, weight: 20, reps: 3 },
            { exercise: at(at(autoInput.splits, 0).exercises, 2).exercise, weight: 10, reps: 3 },
          ],
        });
        // The API refuses dates after the real today, so these journals may be refused; insert them directly then.
        if (saved.status === 201) workoutIds.push(saved.data.id);
        else {
          const inserted = await pool.query(
            "INSERT INTO workouts(date,title,notes) VALUES($1,$2,'') RETURNING id",
            [date, `Resp ${date}`],
          );
          const id = inserted.rows[0].id as number;
          workoutIds.push(id);
          let position = 0;
          for (const exercise of [
            at(at(autoInput.splits, 0).exercises, 0).exercise,
            at(at(autoInput.splits, 0).exercises, 2).exercise,
          ])
            await pool.query(
              'INSERT INTO sets(workout_id,exercise,weight,reps,position,notes,completed) VALUES($1,$2,20,3,$3,$4,true)',
              [id, exercise, position++, ''],
            );
        }
      }
      const autoProgress = await checked(
        auto.call,
        'GET /api/routine-progress',
        '/routine-progress',
      );
      assert.equal(autoProgress.data.progression, 'auto');
      const autoRest = await checked(
        auto.call,
        'POST /api/routines/:id/rests',
        `/routines/${autoProgress.data.routine.id}/rests`,
        {
          date: autoToday,
        },
      );
      assert.ok([201, 409].includes(autoRest.status));
      await auto.call(`/routines/${autoProgress.data.routine.id}/rests/${autoToday}`, 'DELETE');

      // No routine has started yet.
      const early = await serve(pool, '2000-01-01');
      servers.push(early);
      const none = await checked(early.call, 'GET /api/routine-progress', '/routine-progress');
      assert.equal(none.data.routine, null);
    } finally {
      for (const id of workoutIds) await pool.query('DELETE FROM workouts WHERE id=$1', [id]);
      for (const server of servers) await server.close();
      await pool.end();
    }
  },
);

test(
  'analysis, records, body part and weight step routes answer their response schemas',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const { call, close } = await serve(pool, '2099-01-01');
    const workoutIds: number[] = [];
    const tag = `Resp ${suffix}`;
    const bench = `${tag} Bench`;
    const pullup = `${tag} Pull-up`;
    const key = bench.toLowerCase();
    try {
      // A range without journals: exercises of other journals appear with an empty trend.
      const empty = await checked(
        call,
        'GET /api/analysis',
        '/analysis?from=1980-03-03&to=1980-03-16',
      );
      for (const exercise of empty.data.exercises) assert.deepEqual(exercise.trend, []);
      await checked(call, 'GET /api/records', '/records');

      const brand = (await call('/brands')).data[0].id as number;
      const machine = await call('/machines', 'POST', {
        brand_id: brand,
        name: `${tag} machine`,
        base_weight: null,
        notes: '',
      });
      assert.equal(machine.status, 201);
      const set = (
        exercise: string,
        weight: number,
        reps: number,
        machine_id: number | null = null,
      ) => ({
        exercise,
        weight,
        reps,
        machine_id,
      });
      for (const [date, sets] of [
        ['1990-03-05', [set(bench, 100, 5), set(pullup, 0, 12)]],
        [
          '1990-03-12',
          [set(bench, 105, 3), set(bench, 60, 1, machine.data.id), set(pullup, 0, 15)],
        ],
        ['1990-03-13', [set(bench, 50, 15)]],
      ] as const) {
        const saved = await call('/workouts', 'POST', { date, title: `${tag} ${date}`, sets });
        assert.equal(saved.status, 201);
        workoutIds.push(saved.data.id);
      }
      const mapped = await checked(call, 'PUT /api/exercise-body-parts', '/exercise-body-parts', {
        exercise: bench,
        body_parts: ['어깨', '가슴'],
      });
      assert.deepEqual(mapped.data, { exercise: key, body_parts: ['가슴', '어깨'] });
      await checked(call, 'GET /api/exercise-body-parts', '/exercise-body-parts');
      const analysis = await checked(
        call,
        'GET /api/analysis',
        '/analysis?from=1990-03-05&to=1990-03-18',
      );
      assert.ok(analysis.data.exercises.length >= 2);
      await checked(call, 'GET /api/records', '/records');
      assert.equal(
        (
          await checked(call, 'PUT /api/exercise-body-parts', '/exercise-body-parts', {
            exercise: bench,
            body_parts: [],
          })
        ).status,
        200,
      );
      assert.equal(
        (await checked(call, 'GET /api/analysis', '/analysis?from=2000-01-02&to=1999-01-01'))
          .status,
        400,
      );

      // Weight steps and the goal suggestion: no base, a base from a saved set, a custom step.
      const none = await checked(
        call,
        'GET /api/goal-suggestion',
        `/goal-suggestion?exercise=${encodeURIComponent(`${tag} Nothing`)}`,
      );
      assert.equal(none.data.base, null);
      const fromRecord = await checked(
        call,
        'GET /api/goal-suggestion',
        `/goal-suggestion?exercise=${encodeURIComponent(bench)}`,
      );
      assert.equal(fromRecord.data.base.source, 'record');
      const step = await checked(call, 'PUT /api/exercise-weight-steps', '/exercise-weight-steps', {
        exercise: bench,
        weight_step: 2.5,
      });
      assert.equal(step.data.custom, true);
      await checked(call, 'GET /api/exercise-weight-steps', '/exercise-weight-steps');
      const goal = await call('/goals', 'POST', {
        exercise: bench,
        target_weight: 120,
        target_reps: 5,
        start_date: '1990-03-01',
        deadline: '2099-12-31',
      });
      assert.equal(goal.status, 201);
      const fromGoal = await checked(
        call,
        'GET /api/goal-suggestion',
        `/goal-suggestion?exercise=${encodeURIComponent(bench)}`,
      );
      assert.equal(fromGoal.data.base.source, 'goal');
      await call(`/goals/${goal.data.id}`, 'DELETE');
      const reset = await checked(
        call,
        'PUT /api/exercise-weight-steps',
        '/exercise-weight-steps',
        {
          exercise: bench,
          weight_step: null,
        },
      );
      assert.equal(reset.data.custom, false);
    } finally {
      for (const id of workoutIds) await pool.query('DELETE FROM workouts WHERE id=$1', [id]);
      await pool.query('DELETE FROM machines WHERE name=$1', [`${tag} machine`]);
      await close();
      await pool.end();
    }
  },
);

test('a wrong answer fails the check: a missing and an extra field', () => {
  const route = 'PUT /api/exercise-weight-steps';
  const good = { exercise: 'bench', weight_step: 5, custom: false };
  assert.deepEqual(responseProblems(operations, route, { status: 200, data: good }), []);
  assert.notDeepEqual(
    responseProblems(operations, route, {
      status: 200,
      data: { exercise: 'bench', weight_step: 5 },
    }),
    [],
  );
  assert.notDeepEqual(
    responseProblems(operations, route, { status: 200, data: { ...good, extra: 1 } }),
    [],
  );
});
