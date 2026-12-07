import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenApp } from './listen.js';

// #579: backup file names, analysis, goal judgment and weight steps all read the clock createApp was given.
test(
  'PostgreSQL: every date path uses the injected today',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
    const pinned = '1986-04-10';
    // A second app on the same database with a later clock may save what the pinned clock calls the future.
    const later = await listenApp(createApp(pool, { today: () => '1986-12-31' }));
    const early = await listenApp(createApp(pool, { today: () => pinned }));
    const url = (server: typeof early) => {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      return `http://127.0.0.1:${address.port}/api`;
    };
    const tag = `Pinned ${randomUUID().slice(0, 8)}`;
    const key = tag.toLowerCase();
    const workoutIds: number[] = [];
    const goalIds: number[] = [];
    const call = async (
      base: string,
      path: string,
      method = 'GET',
      body?: unknown,
      status = 200,
    ) => {
      const response = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      assert.equal(response.status, status, `${method} ${path}`);
      return response;
    };
    const set = (weight: number, reps: number) => ({
      exercise: tag,
      machine_id: null,
      weight,
      reps,
      notes: '',
    });
    try {
      for (const [date, weight] of [
        ['1986-04-01', 100],
        ['1986-04-20', 150],
      ] as const) {
        const created = await (
          await call(
            url(later),
            '/workouts',
            'POST',
            { date, title: tag, notes: '', sets: [set(weight, 5)] },
            201,
          )
        ).json();
        workoutIds.push(created.id);
      }
      const goal = await (
        await call(
          url(later),
          '/goals',
          'POST',
          {
            exercise: tag,
            target_weight: 150,
            target_reps: 5,
            start_date: '1986-04-01',
            deadline: '1986-04-30',
          },
          201,
        )
      ).json();
      goalIds.push(goal.id);

      const analysis = await (
        await call(url(early), '/analysis?from=1986-04-01&to=1986-04-30')
      ).json();
      assert.equal(analysis.today, pinned);
      const own = analysis.exercises.find((e: { key: string }) => e.key === key);
      assert.equal(
        own.prs.max_weight.value,
        100,
        'the set after the pinned today is not performance',
      );

      const goals = await (await call(url(early), '/goals')).json();
      assert.equal(goals.find((g: { id: number }) => g.id === goal.id).achieved, false);
      const goalsLater = await (await call(url(later), '/goals')).json();
      assert.equal(goalsLater.find((g: { id: number }) => g.id === goal.id).achieved, true);

      // Without a goal the suggestion starts from the heaviest set up to today: 50 kg, not the later 90 kg.
      const free = `${tag} Free`;
      for (const [date, weight] of [
        ['1986-04-02', 50],
        ['1986-04-21', 90],
      ] as const) {
        const created = await (
          await call(
            url(later),
            '/workouts',
            'POST',
            { date, title: tag, notes: '', sets: [{ ...set(weight, 5), exercise: free }] },
            201,
          )
        ).json();
        workoutIds.push(created.id);
      }
      const suggestion = await (
        await call(url(early), `/goal-suggestion?exercise=${encodeURIComponent(free)}`)
      ).json();
      assert.equal(suggestion.base.source, 'record');
      assert.equal(suggestion.base.weight, 50);

      for (const path of ['/backup', '/export/workouts.csv', '/export/cardio.csv']) {
        const response = await call(url(early), path);
        assert.match(response.headers.get('content-disposition') ?? '', new RegExp(pinned), path);
        await response.arrayBuffer();
      }
    } finally {
      for (const id of workoutIds) await pool.query('DELETE FROM workouts WHERE id=$1', [id]);
      for (const id of goalIds) await pool.query('DELETE FROM goals WHERE id=$1', [id]);
      for (const server of [early, later])
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
      await pool.end();
    }
  },
);
