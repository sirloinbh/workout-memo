import assert from 'node:assert/strict';
import { test } from 'node:test';

import { operations } from '../src/openapi.js';
import { type Call, withApp } from './response-call.js';
import { expectResponse, responseProblems } from './standard/response.js';

// #596: every core route answers what its response schema says (and its documented error statuses with { error }).
const suffix = Date.now();
const check = (route: string, answer: { status: number; data: unknown }) =>
  expectResponse(operations, route, answer);

async function answer(call: Call, route: string, path: string, body?: unknown, expected?: number) {
  const method = route.split(' ')[0];
  const result = await call(path, method, body);
  if (expected !== undefined)
    assert.equal(result.status, expected, `${route} ${JSON.stringify(result.data)}`);
  check(route, result);
  return result;
}

test(
  'core routes answer what their response schemas describe',
  { skip: !process.env['TEST_DATABASE_URL'] },
  async () => {
    await withApp(async (call) => {
      // /api/me needs the shared sign-in, which the test app runs without.
      await answer(call, 'GET /api/health', '/health', undefined, 200);
      const brands = await answer(call, 'GET /api/brands', '/brands', undefined, 200);
      await answer(
        call,
        'GET /api/official-machine-weights',
        '/official-machine-weights',
        undefined,
        200,
      );

      const machineBody = {
        brand_id: brands.data[0].id,
        name: `Resp Machine ${suffix}`,
        base_weight: 20,
        notes: '',
      };
      const machine = await answer(call, 'POST /api/machines', '/machines', machineBody, 201);
      await answer(
        call,
        'PUT /api/machines/:id',
        `/machines/${machine.data.id}`,
        { ...machineBody, base_weight: 25 },
        200,
      );
      await answer(call, 'PUT /api/machines/:id', '/machines/2147483000', machineBody, 404);
      await answer(call, 'POST /api/machines', '/machines', { name: '' }, 400);
      await answer(call, 'GET /api/machines', '/machines', undefined, 200);

      const set = (extra = {}) => ({
        exercise: `Resp Press ${suffix}`,
        machine_id: null,
        weight: 50,
        reps: 5,
        notes: '',
        completed: true,
        rpe: null,
        ...extra,
      });
      const day = '2001-04-01';
      const workout = await answer(
        call,
        'POST /api/workouts',
        '/workouts',
        {
          date: day,
          title: 'resp',
          notes: '',
          feedback: null,
          sets: [set({ machine_id: machine.data.id })],
        },
        201,
      );
      // A heavier second journal on the same exercise is a new record, so `records` has an entry.
      const heavier = await answer(
        call,
        'POST /api/workouts',
        '/workouts',
        {
          date: '2001-04-02',
          title: 'resp2',
          notes: '',
          feedback: null,
          sets: [set({ weight: 80 })],
        },
        201,
      );
      assert.ok(heavier.data.records.length > 0);
      await answer(
        call,
        'PUT /api/workouts/:id',
        `/workouts/${workout.data.id}`,
        {
          date: day,
          title: 'resp',
          notes: '',
          feedback: 'easy',
          version: 1,
          sets: [set({ machine_id: null, rpe: 8 })],
        },
        200,
      );
      await answer(
        call,
        'PUT /api/workouts/:id',
        `/workouts/${workout.data.id}`,
        { date: day, title: 'resp', notes: '', feedback: null, version: 1, sets: [set()] },
        409,
      );
      await answer(
        call,
        'GET /api/workouts',
        '/workouts?from=2001-04-01&to=2001-04-02',
        undefined,
        200,
      );
      await answer(
        call,
        'GET /api/workouts/activity',
        '/workouts/activity?from=2001-04-01&to=2001-04-02',
        undefined,
        200,
      );
      const one = await answer(
        call,
        'GET /api/workouts/:id',
        `/workouts/${workout.data.id}`,
        undefined,
        200,
      );
      assert.equal(one.data.version, 2, 'The version after one edit');
      await answer(
        call,
        'GET /api/workouts',
        '/workouts?from=1990-01-01&to=1990-01-02',
        undefined,
        200,
      );

      const goal = await answer(
        call,
        'POST /api/goals',
        '/goals',
        {
          exercise: `Resp Press ${suffix}`,
          target_weight: 60,
          target_reps: 5,
          start_date: day,
          deadline: '2001-05-01',
        },
        201,
      );
      await answer(call, 'GET /api/goals', '/goals', undefined, 200);

      const body = {
        date: '2001-04-03',
        body_weight_kg: 70,
        body_fat_percent: null,
        skeletal_muscle_kg: null,
      };
      const record = await answer(
        call,
        'POST /api/body-measurements',
        '/body-measurements',
        body,
        201,
      );
      await answer(call, 'POST /api/body-measurements', '/body-measurements', body, 409);
      await answer(
        call,
        'GET /api/body-measurements',
        '/body-measurements?from=2001-04-01&to=2001-04-30',
        undefined,
        200,
      );
      await answer(
        call,
        'PUT /api/body-measurements/:id',
        `/body-measurements/${record.data.id}`,
        { ...body, body_fat_percent: 15.5, skeletal_muscle_kg: 30 },
        200,
      );
      await answer(
        call,
        'DELETE /api/body-measurements/:id',
        `/body-measurements/${record.data.id}`,
        undefined,
        200,
      );
      await answer(
        call,
        'DELETE /api/body-measurements/:id',
        `/body-measurements/${record.data.id}`,
        undefined,
        404,
      );

      await answer(call, 'GET /api/exercise-names', '/exercise-names', undefined, 200);
      await answer(
        call,
        'GET /api/search',
        `/search?q=${encodeURIComponent(`Resp Press ${suffix}`)}`,
        undefined,
        200,
      );
      await answer(call, 'GET /api/push/config', '/push/config', undefined, 200);
      await answer(call, 'GET /api/push/weekly-summary', '/push/weekly-summary', undefined, 200);
      await answer(
        call,
        'PUT /api/push/weekly-summary',
        '/push/weekly-summary',
        { enabled: false },
        200,
      );
      await answer(
        call,
        'DELETE /api/push/subscriptions',
        '/push/subscriptions',
        { endpoint: 'https://fcm.googleapis.com/fcm/send/resp' },
        200,
      );

      await answer(call, 'DELETE /api/goals/:id', `/goals/${goal.data.id}`, undefined, 200);
      await answer(call, 'DELETE /api/goals/:id', `/goals/${goal.data.id}`, undefined, 404);
      for (const id of [workout.data.id, heavier.data.id])
        await answer(call, 'DELETE /api/workouts/:id', `/workouts/${id}`, undefined, 200);
      for (const route of ['DELETE /api/workouts/:id', 'GET /api/workouts/:id'])
        await answer(call, route, `/workouts/${workout.data.id}`, undefined, 404);
    });
  },
);

test('a response that does not match its schema is reported', () => {
  const route = 'GET /api/goals';
  assert.deepEqual(responseProblems(operations, route, { status: 200, data: [] }), []);
  const goal = {
    id: 1,
    exercise: 'x',
    target_weight: 1,
    target_reps: 1,
    start_date: '2001-01-01',
    deadline: '2001-01-02',
  };
  assert.notDeepEqual(
    responseProblems(operations, route, { status: 200, data: [goal] }),
    [],
    'a missing field fails',
  );
  assert.deepEqual(
    responseProblems(operations, route, {
      status: 200,
      data: [{ ...goal, achieved: false, best_weight: null }],
    }),
    [],
    'best_weight may be null',
  );
  assert.notDeepEqual(
    responseProblems(operations, route, {
      status: 200,
      data: [{ ...goal, achieved: false, extra: 1 }],
    }),
    [],
    'an extra field fails',
  );
  assert.notDeepEqual(
    responseProblems(operations, route, { status: 502, data: { error: 'x' } }),
    [],
    'an undocumented status fails',
  );
});
