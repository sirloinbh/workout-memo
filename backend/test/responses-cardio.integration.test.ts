import assert from 'node:assert/strict';
import { test } from 'node:test';

import { operations } from '../src/openapi.js';
import { withApp } from './response-call.js';
import { expectResponse, responseProblems } from './standard/response.js';

// #596: every cardio and backup route answers what its response schema says. A failure lists the differences.
const skip = !process.env['TEST_DATABASE_URL'];
const suffix = Date.now();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const addDays = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const check = (route: string, answer: { status: number; data: unknown }) =>
  expectResponse(operations, route, answer);

const session = (over: Record<string, unknown> = {}) => ({
  date: '2001-03-15',
  kind: 'running',
  duration_sec: 1500,
  distance_km: 5,
  ...over,
});

test('cardio session routes answer their schemas', { skip }, async () => {
  await withApp(async (call) => {
    const ids: number[] = [];
    try {
      // The smallest record: every optional field is null (and a record without distance has no pace).
      const bare = await call('/cardio-sessions', 'POST', {
        date: '2001-03-15',
        kind: 'swimming',
        duration_sec: 600,
      });
      assert.equal(bare.status, 201);
      check('POST /api/cardio-sessions', bare);
      ids.push(bare.data.id);
      // A full record with every field set.
      const full = await call(
        '/cardio-sessions',
        'POST',
        session({
          start_time: '06:30',
          avg_heart_rate: 150,
          max_heart_rate: 175,
          calories_kcal: 400,
          elevation_gain_m: 30,
          avg_cadence: 170,
          effort: 'medium',
          source: 'garmin',
          external_id: `e2e-${suffix}`,
          memo: 'Easy loop',
        }),
      );
      assert.equal(full.status, 201);
      check('POST /api/cardio-sessions', full);
      ids.push(full.data.id);
      // A second 5 km run, so records have a best time; one is slower on the same day.
      const slow = await call('/cardio-sessions', 'POST', session({ duration_sec: 1800 }));
      check('POST /api/cardio-sessions', slow);
      ids.push(slow.data.id);

      check(
        'GET /api/cardio-sessions',
        await call('/cardio-sessions?from=2001-03-01&to=2001-03-31'),
      );
      check(
        'GET /api/cardio-sessions',
        await call('/cardio-sessions?from=2001-03-01&to=2001-03-31&kind=swimming'),
      );
      check('GET /api/cardio-sessions/records', await call('/cardio-sessions/records'));
      check('GET /api/cardio-sessions/:id', await call(`/cardio-sessions/${full.data.id}`));
      check(
        'PUT /api/cardio-sessions/:id',
        await call(`/cardio-sessions/${full.data.id}`, 'PUT', session({ memo: 'Edited' })),
      );
      // Error answers are the shared { error } shape.
      check('GET /api/cardio-sessions/:id', await call('/cardio-sessions/2147483000'));
      check('POST /api/cardio-sessions', await call('/cardio-sessions', 'POST', { kind: 'x' }));

      const imported = await call('/cardio-sessions/import', 'POST', {
        sessions: [
          session({ source: 'file', external_id: `imp-a-${suffix}` }),
          session({ source: 'file', external_id: `imp-b-${suffix}`, distance_km: null }),
        ],
      });
      assert.equal(imported.status, 201);
      check('POST /api/cardio-sessions/import', imported);
      for (const s of imported.data.sessions) ids.push(s.id);
      check(
        'POST /api/cardio-sessions/import',
        await call('/cardio-sessions/import', 'POST', { sessions: [{}] }),
      );
    } finally {
      for (const id of ids) {
        const gone = await call(`/cardio-sessions/${id}`, 'DELETE');
        check('DELETE /api/cardio-sessions/:id', gone);
      }
    }
    check('DELETE /api/cardio-sessions/:id', await call('/cardio-sessions/2147483000', 'DELETE'));
  });
});

test('cardio goal routes answer their schemas', { skip }, async () => {
  await withApp(async (call) => {
    const ids: number[] = [];
    try {
      const base = { start_date: today, deadline: addDays(today, 90) };
      const bodies = [
        { goal_type: 'distance', kind: 'running', period: 'week', target_distance_km: 20, ...base },
        { goal_type: 'count', kind: null, period: 'month', target_count: 3, ...base },
        {
          goal_type: 'record_time',
          kind: 'running',
          target_distance_km: 5,
          target_duration_sec: 1500,
          ...base,
        },
        { goal_type: 'longest_distance', kind: 'running', target_distance_km: 10, ...base },
        { goal_type: 'duration', kind: null, period: 'week', target_duration_sec: 3600, ...base },
      ];
      for (const body of bodies) {
        const created = await call('/cardio-goals', 'POST', body);
        assert.equal(created.status, 201, JSON.stringify(created.data));
        check('POST /api/cardio-goals', created);
        ids.push(created.data.id);
      }
      // A session inside the goal window, so progress has values.
      const run = await call(
        '/cardio-sessions',
        'POST',
        session({ date: today, source: 'manual' }),
      );
      assert.equal(run.status, 201);
      try {
        const list = await call('/cardio-goals');
        check('GET /api/cardio-goals', list);
        const kinds = new Set(
          list.data.map((g: { progress: { kind: string } }) => g.progress.kind),
        );
        assert.deepEqual([...kinds].sort(), ['period', 'record']);
      } finally {
        await call(`/cardio-sessions/${run.data.id}`, 'DELETE');
      }
      for (const id of ids)
        check('GET /api/cardio-goals/:id/suggestion', await call(`/cardio-goals/${id}/suggestion`));
      check(
        'GET /api/cardio-goals/:id/suggestion',
        await call('/cardio-goals/2147483000/suggestion'),
      );
      // At the top of the range there is no next goal: suggestion is null.
      const top = await call('/cardio-goals', 'POST', {
        goal_type: 'count',
        kind: null,
        period: 'week',
        target_count: 1000,
        ...base,
      });
      ids.push(top.data.id);
      const none = await call(`/cardio-goals/${top.data.id}/suggestion`);
      assert.equal(none.data.suggestion, null);
      check('GET /api/cardio-goals/:id/suggestion', none);
    } finally {
      for (const id of ids)
        check('DELETE /api/cardio-goals/:id', await call(`/cardio-goals/${id}`, 'DELETE'));
    }
    check('DELETE /api/cardio-goals/:id', await call('/cardio-goals/2147483000', 'DELETE'));
  });
});

test('backup routes answer their schemas (restore only as a preview)', { skip }, async () => {
  await withApp(async (call) => {
    const file = await call('/backup');
    check('GET /api/backup', file);
    for (const [route, mode] of [
      ['preview', 'merge'],
      ['preview', 'replace'],
    ] as const) {
      const answer = await call(`/backup/${route}`, 'POST', { backup: file.data, mode });
      assert.equal(answer.status, 200, JSON.stringify(answer.data));
      check('POST /api/backup/preview', answer);
    }
    // The restore answer shares the preview's shape; a real restore is not run here because it writes to the test
    // database. A refused restore (missing confirmation) is still checked as an error answer.
    const refused = await call('/backup/restore', 'POST', { backup: file.data, mode: 'replace' });
    assert.equal(refused.status, 400);
    check('POST /api/backup/restore', refused);
    check(
      'POST /api/backup/preview',
      await call('/backup/preview', 'POST', { backup: { format: 'x' } }),
    );
  });
});

test('a wrong answer fails the check (a missing field, an extra field, a wrong type)', () => {
  const answer = { status: 200, data: { ok: true } };
  assert.deepEqual(responseProblems(operations, 'DELETE /api/cardio-goals/:id', answer), []);
  assert.notDeepEqual(
    responseProblems(operations, 'DELETE /api/cardio-goals/:id', { status: 200, data: {} }),
    [],
  );
  assert.notDeepEqual(
    responseProblems(operations, 'DELETE /api/cardio-goals/:id', {
      status: 200,
      data: { ok: true, extra: 1 },
    }),
    [],
  );
  assert.notDeepEqual(
    responseProblems(operations, 'GET /api/cardio-sessions/records', {
      status: 200,
      data: { longest: [], best5k: null },
    }),
    [],
  );
});
