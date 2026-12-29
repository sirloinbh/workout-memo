import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { dailyActivity } from '../src/store/workouts.js';

test(
  'the daily activity counts only completed sets, one row a day (#749)',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const client = await pool.connect();
    const add = async (
      date: string,
      sets: [weight: number, reps: number, completed: boolean][],
    ) => {
      const { rows } = await client.query(
        "INSERT INTO workouts(date, title, notes) VALUES ($1, 'Activity749', '') RETURNING id",
        [date],
      );
      for (const [i, [weight, reps, completed]] of sets.entries())
        await client.query(
          "INSERT INTO sets(workout_id, exercise, weight, reps, position, notes, completed) VALUES ($1, 'Squat', $2, $3, $4, '', $5)",
          [rows[0].id, weight, reps, i, completed],
        );
    };
    try {
      // Nothing is committed, so other tests never see these days.
      await client.query('BEGIN');
      await add('2042-03-01', [[100, 5, true]]);
      await add('2042-03-03', [
        [60, 10, true],
        [62.5, 8, true],
        [80, 5, false],
      ]);
      await add('2042-03-03', [[0, 12, true]]);
      await add('2042-03-04', [[100, 5, false]]);
      await add('2042-03-09', [[100, 5, true]]);
      assert.deepEqual(await dailyActivity(client, { from: '2042-03-01', to: '2042-03-08' }), [
        { date: '2042-03-01', volume: 500, sets: 1 },
        { date: '2042-03-03', volume: 1100, sets: 3 },
      ]);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
      await pool.end();
    }
  },
);
