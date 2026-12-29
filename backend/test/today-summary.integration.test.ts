import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { todaySummary } from '../src/today-summary.js';

test(
  'today_summary counts only completed sets and the workouts that have one (#724)',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const client = await pool.connect();
    // Nothing is committed, so the day stays free for other tests.
    const date = '2041-05-06';
    const add = async (sets: [weight: number, reps: number, completed: boolean][]) => {
      const { rows } = await client.query(
        "INSERT INTO workouts(date, title, notes) VALUES ($1, $2, '') RETURNING id",
        [date, `Summary724-${randomUUID()}`],
      );
      for (const [i, [weight, reps, completed]] of sets.entries())
        await client.query(
          "INSERT INTO sets(workout_id, exercise, weight, reps, position, notes, completed) VALUES ($1, 'Squat', $2, $3, $4, '', $5)",
          [rows[0].id, weight, reps, i, completed],
        );
    };
    try {
      await client.query('BEGIN');
      await add([
        [100, 5, false],
        [100, 5, false],
      ]);
      const planned = await todaySummary(client, date);
      assert.equal(planned.empty, true, 'a journal with only planned sets is no workout yet');
      assert.deepEqual(planned.items, []);

      await add([
        [60, 10, true],
        [70, 5, true],
        [80, 5, false],
      ]);
      const mixed = await todaySummary(client, date);
      assert.equal(mixed.headline, '1 workout, 2 sets');
      assert.deepEqual(mixed.items, [{ label: 'Volume', value: '950 kg' }]);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
      await pool.end();
    }
  },
);
