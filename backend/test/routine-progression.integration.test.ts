import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { type RoutinePlan, routineSchedule } from '../src/domain.js';
import { at } from './at.js';
import { listenApp } from './listen.js';
import { autoRoutineInput } from './routine-fixture.js';

// Adaptive auto targets read the real saved journal sets. Far-future dates keep
// this routine active while other files share the dedicated test database.
test(
  'auto routine targets advance on met records, hold on missed ones and never modify journals',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const prefix = `Progression28-${randomUUID()}`;
    let routineId: number | undefined;
    const input = autoRoutineInput();
    input.name = prefix;
    input.start_date = '2096-03-05';
    const names = at(input.splits, 0).exercises.map((e) => {
      e.exercise = `${prefix}-${e.exercise}`;
      return e.exercise;
    });
    const [bench, pullUp, curl] = [at(names, 0), at(names, 1), at(names, 2)];
    const slots = routineSchedule(input as unknown as RoutinePlan);
    const third = at(slots, 2).date; // week 1, session 3
    let today = at(slots, 0).date;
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
    type Ex = {
      exercise: string;
      weight: number;
      reps: number;
      projected: boolean;
      result?: string | null;
    };
    const targetOf = (data: { today_plan: { target: { exercises: Ex[] } } }, name: string) =>
      data.today_plan.target.exercises.find((e) => e.exercise === name)!;
    try {
      const created = await call('/routines', 'POST', input);
      assert.equal(created.status, 201);
      routineId = created.data.id;
      const saved = await call(`/routines/${routineId}`);
      assert.equal(saved.data.progression, 'auto');
      assert.equal(saved.data.weeks, undefined, 'auto plans store no manual weeks');

      const first = await call('/routine-progress');
      assert.equal(first.data.routine.id, routineId);
      assert.deepEqual(
        [targetOf(first.data, bench).weight, targetOf(first.data, bench).reps],
        [100, 10],
      );
      assert.equal(targetOf(first.data, bench).projected, false);

      const set = (exercise: string, weight: number, reps: number) => ({ exercise, weight, reps });
      const workout = await call('/workouts', 'POST', {
        date: at(slots, 0).date,
        title: prefix,
        sets: [
          set(bench, 100, 10),
          set(bench, 100, 10),
          set(bench, 102.5, 11),
          set(curl, 40, 12),
          set(curl, 40, 12),
          set(curl, 40, 11),
        ],
      });
      assert.equal(workout.status, 201);
      const before = (
        await pool.query('SELECT * FROM sets WHERE workout_id=$1 ORDER BY id', [workout.data.id])
      ).rows;

      // Session 1 is judged by the record above; session 2's window closed without one.
      today = third;
      const next = await call('/routine-progress');
      assert.equal(next.status, 200);
      const benchTarget = targetOf(next.data, bench);
      assert.deepEqual(
        [benchTarget.weight, benchTarget.reps],
        [100, 11],
        'session 1 met → session 2 advanced, session 2 missed → today holds',
      );
      assert.equal(benchTarget.projected, false);
      const curlTarget = targetOf(next.data, curl);
      assert.deepEqual(
        [curlTarget.weight, curlTarget.reps],
        [40, 12],
        'one short set holds for every later session',
      );
      const pullTarget = targetOf(next.data, pullUp);
      assert.deepEqual([pullTarget.weight, pullTarget.reps], [0, 10], 'no record holds');
      const week1 = next.data.weeks[0].entries[0].target.exercises as Ex[];
      assert.equal(week1.find((e) => e.exercise === bench)!.result, 'achieved');
      assert.equal(week1.find((e) => e.exercise === curl)!.result, 'missed');
      const later = next.data.days.find((d: { date: string }) => d.date > third);
      assert.equal(
        later.target.exercises.find((e: Ex) => e.exercise === bench).projected,
        true,
        'future sessions are labelled as projected',
      );
      const week5 = next.data.weeks[4].entries[0].target.exercises as Ex[];
      assert.deepEqual(
        [
          week5.find((e) => e.exercise === curl)!.weight,
          week5.find((e) => e.exercise === curl)!.reps,
        ],
        [50, 9],
        // #86: the default increment is 5 kg (was ~5% in 2.5 kg steps).
        'held curl shifts later sessions: today 40x12, then 45x8…50x8, deload, then 50x9',
      );

      // Rest today shifts plan order. Session 2's window now runs until the moved
      // session, so it is open again and the moved session is projected one step up.
      const rest = await call(`/routines/${routineId}/rests`, 'POST', { date: today });
      assert.equal(rest.status, 201);
      const shifted = rest.data.days.find(
        (d: { date: string; rest: boolean }) => d.date > third && !d.rest,
      );
      assert.equal(shifted.target.week, 1);
      assert.equal(shifted.target.order, 3);
      assert.deepEqual(
        [
          shifted.target.exercises.find((e: Ex) => e.exercise === bench).weight,
          shifted.target.exercises.find((e: Ex) => e.exercise === bench).reps,
        ],
        [100, 12],
      );
      assert.deepEqual(
        (await pool.query('SELECT * FROM sets WHERE workout_id=$1 ORDER BY id', [workout.data.id]))
          .rows,
        before,
        'reading progress never modifies saved sets',
      );

      // #83: the same achieved session marked 'hard' holds session 2 at 100x10, so the
      // moved session 3 is projected one step lower (100x11 instead of 100x12).
      const hard = await call(`/workouts/${workout.data.id}`, 'PUT', {
        date: at(slots, 0).date,
        title: prefix,
        version: 1,
        feedback: 'hard',
        sets: before.map((s: { exercise: string; weight: string; reps: number }) =>
          set(s.exercise, Number(s.weight), s.reps),
        ),
      });
      assert.equal(hard.status, 200);
      const held = (await call('/routine-progress')).data.days.find(
        (d: { date: string; rest: boolean }) => d.date > third && !d.rest,
      );
      assert.deepEqual(
        [
          held.target.exercises.find((e: Ex) => e.exercise === bench).weight,
          held.target.exercises.find((e: Ex) => e.exercise === bench).reps,
        ],
        [100, 11],
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        await pool.query('DELETE FROM workouts WHERE title=$1', [prefix]);
        if (routineId) await pool.query('DELETE FROM routines WHERE id=$1', [routineId]);
      } finally {
        await pool.end();
      }
    }
  },
);
