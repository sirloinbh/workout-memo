import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { defined } from './at.js';
import { listenApp } from './listen.js';

type Result = { title: string; href: string; kind: string; snippet: string };

// #550: the search against the real tables. Skipped (not passed) without TEST_DATABASE_URL.
test(
  'a word from a saved workout and goal finds it; % matches literally',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const marker = 'zzsearch550';
    const server = await listenApp(createApp(pool));
    const ids: { workout?: number; goal?: number } = {};
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw Error('server');
      const search = async (q: string) => {
        const response = await fetch(
          `http://127.0.0.1:${address.port}/api/search?q=${encodeURIComponent(q)}`,
        );
        assert.equal(response.status, 200);
        return ((await response.json()) as { results: Result[] }).results;
      };
      ids.workout = defined(
        (
          await pool.query<{ id: number }>(
            "INSERT INTO workouts (date, title, notes) VALUES ('1990-03-05', $1, 'felt strong') RETURNING id",
            [`${marker} chest day`],
          )
        ).rows[0]?.id,
        'workout id',
      );
      ids.goal = defined(
        (
          await pool.query<{ id: number }>(
            "INSERT INTO goals (exercise, target_weight, target_reps, start_date, deadline) VALUES ($1, 100, 5, '1990-03-05', '1990-06-05') RETURNING id",
            [`${marker} squat`],
          )
        ).rows[0]?.id,
        'goal id',
      );

      const found = await search(marker.toUpperCase());
      assert.deepEqual(found.map((r) => r.href).sort(), [
        '/?from=1990-03-05&to=1990-03-05',
        '/goals',
      ]);
      const workout = found.find((r) => r.href.startsWith('/?from='))!;
      assert.equal(workout.title, `${marker} chest day`);
      assert.equal(workout.snippet, 'Workout · 1990-03-05');
      const both = await search(`${marker} strong`);
      assert.deepEqual(
        both.map((r) => r.title),
        [`${marker} chest day`],
      );
      // A literal % after the marker matches nothing; as a wildcard it would match the rows above.
      assert.deepEqual(await search(`${marker}%`), []);
    } finally {
      if (ids.workout) await pool.query('DELETE FROM workouts WHERE id = $1', [ids.workout]);
      if (ids.goal) await pool.query('DELETE FROM goals WHERE id = $1', [ids.goal]);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.end();
    }
  },
);
