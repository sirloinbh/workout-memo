import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RoutinePlan } from '../src/contract.js';
import { plannedWorkouts, type RoutineRow, scheduleRange } from '../src/schedule-items.js';

// 2026-12-21 is a Monday. Rest on Saturday and Sunday: 5 workouts a week, two splits taking turns.
const plan = (start: string, name = 'Push'): RoutinePlan => ({
  name: 'Base',
  progression: 'auto',
  start_date: start,
  split_count: 2,
  weekly_workouts: 5,
  rest_days: [0, 6],
  splits: [
    {
      name,
      body_parts: ['가슴'],
      exercises: [
        { exercise: 'Bench press', sets: 3, weight: 60, reps: 8, rep_min: 6, rep_max: 10 },
      ],
    },
    {
      name: 'Pull',
      body_parts: ['등'],
      exercises: [{ exercise: 'Row', sets: 3, weight: 50, reps: 8, rep_min: 6, rep_max: 10 }],
    },
  ],
});

test('schedule_items: training days of the routine, done when a journal exists', () => {
  const routines: RoutineRow[] = [{ id: 1, plan: plan('2026-12-21'), rests: [] }];
  const items = plannedWorkouts(
    routines,
    { from: '2026-12-21', to: '2026-12-27' },
    new Set(['2026-12-21']),
  );
  assert.deepEqual(
    items.map((i) => [i.id, i.start, i.title, i.status]),
    [
      ['routine-1-2026-12-21', '2026-12-21', 'Push, week 1 session 1', 'done'],
      ['routine-1-2026-12-22', '2026-12-22', 'Pull, week 1 session 2', 'planned'],
      ['routine-1-2026-12-23', '2026-12-23', 'Push, week 1 session 3', 'planned'],
      ['routine-1-2026-12-24', '2026-12-24', 'Pull, week 1 session 4', 'planned'],
      ['routine-1-2026-12-25', '2026-12-25', 'Push, week 1 session 5', 'planned'],
    ],
  );
  assert.ok(
    items.every(
      (i) => i.kind === 'workout' && !i.fixed && i.minutes === null && i.path === '/routines',
    ),
  );
});

test('schedule_items: a rest moves the targets, and a later routine takes over', () => {
  const routines: RoutineRow[] = [
    { id: 1, plan: plan('2026-12-21'), rests: ['2026-12-22'] },
    { id: 2, plan: plan('2026-12-24', 'Legs'), rests: [] },
  ];
  const items = plannedWorkouts(routines, { from: '2026-12-21', to: '2026-12-24' }, new Set());
  assert.deepEqual(
    items.map((i) => [i.id, i.title]),
    [
      ['routine-1-2026-12-21', 'Push, week 1 session 1'],
      ['routine-1-2026-12-23', 'Pull, week 1 session 2'],
      ['routine-2-2026-12-24', 'Legs, week 1 session 1'],
    ],
  );
});

test('schedule_items: nothing after the 12 weeks, and the range rules', () => {
  const routines: RoutineRow[] = [{ id: 1, plan: plan('2026-09-28'), rests: [] }];
  // 2026-09-28 + 83 days = 2026-12-20, the last day of the routine.
  assert.deepEqual(
    plannedWorkouts(routines, { from: '2026-12-21', to: '2026-12-31' }, new Set()),
    [],
  );
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-01-31' }).success, true);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-02-01' }).success, false);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-10', to: '2026-12-09' }).success, false);
});

test('schedule_items: an ended routine plans nothing from that day, and the one before it stays away (#753)', () => {
  const routines: RoutineRow[] = [
    { id: 1, plan: plan('2026-12-14'), rests: [] },
    { id: 2, plan: plan('2026-12-21', 'Legs'), rests: [], ended_on: '2026-12-23' },
  ];
  const items = plannedWorkouts(routines, { from: '2026-12-21', to: '2026-12-25' }, new Set());
  assert.deepEqual(
    items.map((i) => i.id),
    ['routine-2-2026-12-21', 'routine-2-2026-12-22'],
  );
});
