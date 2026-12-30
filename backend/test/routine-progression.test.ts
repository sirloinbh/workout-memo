import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import ts from 'typescript';

import * as contract from '../src/contract.js';
import { type RoutinePlan, routineSchema } from '../src/domain.js';
import * as progress from '../src/progress.js';
import { at as nth } from './at.js';
import { autoRoutineInput, routineInput } from './routine-fixture.js';

// #28 rule changes (issue comments "규칙 변경 — 자동 점진 과부하와 기본 3세트" and
// "규칙 변경 — 주 단위가 아니라 분할(운동일) 단위로 진행"): one step per session of
// the exercise's split,
// double progression from the entered current performance, weight steps of the
// exercise's increment (#86: 5 kg by default), bodyweight adds reps only, deloads at 4/8/12 are 90%
// of the previous non-deload target weight with the same reps, and real records
// decide whether a target advances or is held.
type Records = {
  date: string;
  exercise: string;
  sets: { weight: number; reps: number; completed?: boolean | null | undefined }[];
}[];
type Api = {
  progressionStep(
    level: { weight: number; reps: number },
    ex: { rep_min?: number; rep_max?: number; weight_step?: number | undefined },
  ): { level: { weight: number; reps: number }; kind: string };
  deloadWeight(weight: number, step?: number): number;
  arrangeTargets(
    plan: RoutinePlan,
    rests: readonly string[],
    records?: Records,
    today?: string,
  ): {
    days: {
      date: string;
      week: number;
      rest: boolean;
      target: {
        order: number;
        session?: number;
        split_index: number;
        split_name: string;
        week: number;
        is_deload: boolean;
        exercises: {
          exercise: string;
          sets: number;
          weight: number;
          reps: number;
          projected?: boolean;
          result?: string | null;
        }[];
      } | null;
    }[];
    excluded: { order: number }[];
  };
};
const api = progress as unknown as Api;
const parse = (value: unknown) => routineSchema.safeParse(value);
const plan = () => {
  const parsed = parse(autoRoutineInput());
  assert.equal(parsed.success, true, 'auto routine without manual weeks is valid');
  return parsed.data as RoutinePlan;
};
const beforeStart = '2024-03-01';
// 2-split variant: three workouts a week alternate A/B/A, then B/A/B.
const twoSplitInput = () => ({
  ...autoRoutineInput(),
  split_count: 2,
  splits: [
    {
      name: 'Split A',
      body_parts: ['가슴'],
      exercises: [
        { exercise: 'Benchpress', sets: 3, weight: 100, reps: 10, rep_min: 8, rep_max: 12 },
      ],
    },
    {
      name: 'Split B',
      body_parts: ['하체-앞'],
      exercises: [{ exercise: 'Squat', sets: 3, weight: 50, reps: 10, rep_min: 8, rep_max: 12 }],
    },
  ],
});
const twoSplit = () => routineSchema.parse(twoSplitInput()) as RoutinePlan;
// Targets of one exercise in date order, as "weekxreps@week" strings.
const sessions = (
  name: string,
  records: Records = [],
  today = beforeStart,
  rests: string[] = [],
  routine = plan(),
) =>
  api.arrangeTargets(routine, rests, records, today).days.flatMap((d) => {
    const e = d.target?.exercises.find((x) => x.exercise === name);
    return e ? [`${e.weight}x${e.reps}`] : [];
  });
const at = (
  date: string,
  name: string,
  records: Records = [],
  today = beforeStart,
  rests: string[] = [],
) => {
  const day = api.arrangeTargets(plan(), rests, records, today).days.find((d) => d.date === date);
  return { day, exercise: day?.target?.exercises.find((x) => x.exercise === name) };
};
const benchSets = (date: string, sets: [number, number, (boolean | null)?][]) => ({
  date,
  exercise: 'Benchpress',
  sets: sets.map(([weight, reps, completed]) => ({ weight, reps, completed })),
});
const three = (date: string, w: number, r: number) =>
  benchSets(date, [
    [w, r],
    [w, r],
    [w, r],
  ]);

test('auto routines validate a rep range and reject manual week amounts; manual stays compatible', () => {
  const auto = autoRoutineInput();
  assert.equal(parse({ ...auto, weeks: routineInput(1).weeks }).success, false);
  const badRange = structuredClone(auto);
  nth(nth(badRange.splits, 0).exercises, 0).rep_min = 13;
  assert.equal(parse(badRange).success, false, 'rep_min must not exceed rep_max');
  const missing = structuredClone(auto) as { splits: { exercises: Record<string, unknown>[] }[] };
  delete nth(nth(missing.splits, 0).exercises, 0)['rep_max'];
  assert.equal(parse(missing).success, false, 'auto exercises need a rep range');
  // Saved #27 routines have no progression field and keep their manual weeks.
  const manual = routineInput(2);
  const parsed = parse(manual);
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data, manual);
  assert.equal(parse({ ...manual, weeks: undefined }).success, false, 'manual needs 12 weeks');
});

test('weight increment is 5 kg by default and the exercise own step otherwise (#86)', () => {
  const top = { weight: 40, reps: 12 };
  const range = { rep_min: 8, rep_max: 12 };
  assert.deepEqual(api.progressionStep(top, range).level, { weight: 45, reps: 8 });
  for (const [weight_step, weight] of [
    [2.5, 42.5],
    [1.25, 41.25],
    [10, 50],
  ])
    assert.deepEqual(api.progressionStep(top, { ...range, weight_step }).level, {
      weight,
      reps: 8,
    });
  assert.equal(api.progressionStep({ weight: 0, reps: 12 }, range).kind, 'hold');
});

test('a deload is 10% off, rounded to the exercise step, and always goes down (#742)', () => {
  const targets = (step: number | undefined, weights: number[]) =>
    weights.map((weight) => api.deloadWeight(weight, step));
  // Without a setting the step is 5 kg. Where one step lower would be 0 kg, 0.5 kg steps are used.
  assert.deepEqual(
    targets(undefined, [100, 105, 42.5, 12.5, 10, 7, 5, 2.5, 2, 1, 0.5]),
    [90, 95, 40, 10, 5, 5, 4.5, 2, 1.5, 0.5, 0.25],
  );
  assert.deepEqual(targets(2.5, [62.5, 42.5, 12.5, 10, 5]), [57.5, 37.5, 10, 7.5, 2.5]);
  assert.deepEqual(targets(1, [12.5, 10, 7, 2, 1]), [11, 9, 6, 1, 0.5]);
  assert.equal(api.deloadWeight(0), 0, 'bodyweight stays 0 kg');
});

test('no deload target of a weighted exercise is 0 or reaches the working weight (#742)', () => {
  for (const step of [0.25, 0.5, 1, 1.25, 2, 2.5, 5, 10, 20, 100])
    for (let weight = 0.25; weight <= 300; weight += 0.25) {
      const target = api.deloadWeight(weight, step);
      assert.ok(target > 0 && target < weight, `${weight} kg with a ${step} kg step: ${target}`);
    }
});

test('the deload weeks of a routine use the exercise step (#742)', () => {
  const light = plan();
  const press = nth(nth(light.splits, 0).exercises, 0);
  Object.assign(press, { weight: 7, reps: press.rep_min });
  const deloads = (steps: Record<string, number>) =>
    api
      .arrangeTargets(progress.withWeightSteps(light, steps), [], [], beforeStart)
      .days.flatMap((d) => (d.target?.is_deload ? [nth(d.target.exercises, 0).weight] : []));
  // The target before week 4 is 12 kg with the 5 kg default and 8 kg with a 1 kg step.
  assert.equal(nth(deloads({}), 0), 10);
  assert.equal(nth(deloads({ [press.exercise.toLowerCase()]: 1 }), 0), 7);
});

test('a full-body routine trained 3x a week advances one step per session', () => {
  const bench = sessions('Benchpress');
  assert.equal(bench.length, 36);
  assert.deepEqual(bench.slice(0, 9), [
    '100x10', // week 1, session 1: the entered current performance
    '100x11',
    '100x12',
    '105x8', // 13 reps exceed 12: +5 kg (5% of 100) and back to 8
    '105x9',
    '105x10',
    '105x11',
    '105x12',
    '110x8',
  ]);
  assert.deepEqual(
    bench.slice(9, 12),
    ['100x8', '100x8', '100x8'],
    'every week-4 session is a deload at 90% of 110 kg rounded to 5 kg, same reps',
  );
  assert.deepEqual(
    bench.slice(12, 15),
    ['110x9', '110x10', '110x11'],
    'week 5 resumes from the pre-deload target',
  );
  assert.deepEqual(bench.slice(21, 24), ['105x12', '105x12', '105x12'], 'week 8 deload');
  assert.deepEqual(bench.slice(33), ['115x11', '115x11', '115x11'], 'week 12 deload');
  assert.deepEqual(sessions('Dumbbell Curl').slice(0, 15), [
    '40x12',
    '45x8', // #86: +5 kg by default, also for light weights
    '45x9',
    '45x10',
    '45x11',
    '45x12',
    '50x8',
    '50x9',
    '50x10',
    '45x10', // week 4 deload: 90% of 50 kg
    '45x10',
    '45x10',
    '50x11',
    '50x12',
    '55x8',
  ]);
  // A 2.5 kg step set for the exercise (also for saved routines) is used instead.
  const custom = progress.withWeightSteps(plan(), { 'dumbbell curl': 2.5 }) as RoutinePlan;
  assert.deepEqual(sessions('Dumbbell Curl', [], beforeStart, [], custom).slice(0, 7), [
    '40x12',
    '42.5x8',
    '42.5x9',
    '42.5x10',
    '42.5x11',
    '42.5x12',
    '45x8',
  ]);
  const pullUp = sessions('Bodyweight Pull-up');
  assert.deepEqual(pullUp.slice(0, 4), ['0x10', '0x11', '0x12', '0x12']);
  assert.ok(
    pullUp.every((t) => t.startsWith('0x')),
    'bodyweight only adds reps up to the max, then holds',
  );
  const { days } = api.arrangeTargets(plan(), [], [], beforeStart);
  assert.ok(days.every((d) => d.target!.exercises.every((e) => e.sets === 3)));
  assert.ok(days.every((d) => d.target!.exercises.every((e) => e.projected === true)));
});

test('a 2-split routine 3x a week advances each exercise only on its own split sessions', () => {
  const { days } = api.arrangeTargets(twoSplit(), [], [], beforeStart);
  assert.deepEqual(
    days.slice(0, 6).map((d) => d.target!.split_name),
    ['Split A', 'Split B', 'Split A', 'Split B', 'Split A', 'Split B'],
    'A/B/A in week 1, then B/A/B in week 2',
  );
  assert.deepEqual(sessions('Benchpress', [], beforeStart, [], twoSplit()).slice(0, 7), [
    '100x10', // w1 #1
    '100x11', // w1 #3
    '100x12', // w2 #2
    '105x8', // w3 #1
    '105x9', // w3 #3
    '95x9', // w4 #2 deload
    '105x10', // w5 #1 resumes
  ]);
  assert.deepEqual(sessions('Squat', [], beforeStart, [], twoSplit()).slice(0, 7), [
    '50x10', // w1 #2
    '50x11', // w2 #1
    '50x12', // w2 #3
    '55x8', // w3 #2: +5 kg default increment (#86)
    '50x8', // w4 #1 deload: 90% of 55 kg rounded to 2.5 kg
    '50x8', // w4 #3 deload
    '55x9', // w5 #2
  ]);
});

test('each session window decides whether the next session advances or holds', () => {
  const friday = '2024-03-08'; // week 1, session 3
  const metFirst = [three('2024-03-05', 100, 10)]; // inside session 1's window (Mon–Tue)
  assert.deepEqual(
    sessions('Benchpress', metFirst, friday).slice(0, 4),
    ['100x10', '100x11', '100x11', '100x12'],
    'session 1 met → session 2 advances; session 2 has no record → session 3 holds',
  );
  assert.equal(at('2024-03-04', 'Benchpress', metFirst, friday).exercise?.result, 'achieved');
  assert.equal(at('2024-03-06', 'Benchpress', metFirst, friday).exercise?.result, 'missed');
  assert.equal(at(friday, 'Benchpress', metFirst, friday).exercise?.projected, false);
  assert.equal(at('2024-03-11', 'Benchpress', metFirst, friday).exercise?.projected, true);
  const short = [
    benchSets('2024-03-04', [
      [100, 10],
      [100, 10],
      [100, 9],
    ]),
  ];
  assert.deepEqual(
    sessions('Benchpress', short, '2024-03-06').slice(0, 3),
    ['100x10', '100x10', '100x11'],
    'one set short holds the target; the open session is projected as met',
  );
  assert.deepEqual(
    sessions('Benchpress', [], '2024-03-06').slice(0, 2),
    ['100x10', '100x10'],
    'a closed window without a record holds',
  );
  // A record on the next session's day belongs to that next session.
  const recordToday = [three('2024-03-06', 100, 10)];
  assert.equal(
    at('2024-03-04', 'Benchpress', recordToday, '2024-03-06').exercise?.result,
    'missed',
  );
  assert.equal(
    at('2024-03-06', 'Benchpress', recordToday, '2024-03-06').exercise?.result,
    'achieved',
  );
});

test('an achieved session marked hard holds the next target; medium and easy advance (#83)', () => {
  const friday = '2024-03-08';
  const met = (feedback: 'hard' | 'medium' | 'easy' | null) => [
    { ...three('2024-03-05', 100, 10), feedback },
  ];
  assert.deepEqual(
    sessions('Benchpress', met('hard'), friday).slice(0, 2),
    ['100x10', '100x10'],
    'hard → same target next session',
  );
  assert.equal(at('2024-03-04', 'Benchpress', met('hard'), friday).exercise?.result, 'achieved');
  for (const feedback of ['medium', 'easy', null] as const)
    assert.deepEqual(
      sessions('Benchpress', met(feedback), friday).slice(0, 2),
      ['100x10', '100x11'],
      `${String(feedback)} → advances as before`,
    );
  // Feedback of a workout outside the session window does not affect it.
  const hardLater = [
    three('2024-03-05', 100, 10),
    { ...three('2024-03-06', 100, 11), feedback: 'hard' as const },
  ];
  assert.deepEqual(sessions('Benchpress', hardLater, friday).slice(0, 3), [
    '100x10',
    '100x11',
    '100x11',
  ]);
});

test('only completed sets count when the completed flag is present', () => {
  const today = '2024-03-06';
  const oneIncomplete = [
    benchSets('2024-03-04', [
      [100, 10],
      [100, 10],
      [100, 10, false],
    ]),
  ];
  assert.deepEqual(sessions('Benchpress', oneIncomplete, today).slice(0, 2), ['100x10', '100x10']);
  const extra = [
    benchSets('2024-03-04', [
      [100, 10, true],
      [100, 10, false],
      [100, 10, true],
      [100, 10, true],
    ]),
  ];
  assert.deepEqual(sessions('Benchpress', extra, today).slice(0, 2), ['100x10', '100x11']);
  const legacy = [
    benchSets('2024-03-04', [
      [100, 10, null],
      [100, 10],
      [100, 10],
    ]),
  ];
  assert.deepEqual(
    sessions('Benchpress', legacy, today).slice(0, 2),
    ['100x10', '100x11'],
    'sets without the column count as performed',
  );
});

test('deload sessions are not judged and the session after them resumes', () => {
  const today = '2024-04-03'; // week 5, session 2
  const records = [
    three('2024-03-04', 100, 10),
    three('2024-03-06', 100, 11),
    three('2024-03-08', 100, 12),
    three('2024-03-11', 105, 8),
    three('2024-03-13', 105, 9),
    three('2024-03-15', 105, 10),
    three('2024-03-18', 105, 11),
    three('2024-03-20', 105, 12),
    three('2024-03-22', 110, 8),
  ];
  const bench = sessions('Benchpress', records, today);
  assert.deepEqual(bench.slice(9, 12), ['100x8', '100x8', '100x8'], 'no deload records needed');
  assert.deepEqual(
    bench.slice(12, 15),
    ['110x9', '110x9', '110x10'],
    'week 5 starts from the pre-deload step; its missed first session holds',
  );
  const deload = at('2024-03-25', 'Benchpress', records, today).exercise!;
  assert.equal(deload.result ?? null, null, 'deload sessions have no outcome');
});

test('rest-day shifts keep plan order, deload attribution and per-session values', () => {
  const rest = '2024-03-08'; // week 1, session 3
  const shifted = api.arrangeTargets(plan(), [rest], [], beforeStart);
  const moved = shifted.days.find((d) => d.date === '2024-03-11')!;
  assert.equal(moved.target?.week, 1, 'the third week-1 target slides to Monday');
  assert.deepEqual(
    [nth(moved.target?.exercises, 0).weight, nth(moved.target?.exercises, 0).reps],
    [100, 12],
  );
  assert.deepEqual(
    shifted.excluded.map((t) => t.order),
    [36],
  );
  assert.deepEqual(
    sessions('Benchpress', [], beforeStart, [rest]),
    sessions('Benchpress').slice(0, 35),
    'without records the shifted sessions keep their values in plan order',
  );
  // A record on the shifted Monday belongs to the moved session's window.
  const late = [three('2024-03-11', 100, 12)];
  assert.equal(
    at('2024-03-11', 'Benchpress', late, '2024-03-13', [rest]).exercise?.result,
    'achieved',
  );
  // Resting the first week-3 session pushes a week-3 target into calendar week 4
  // and a week-4 deload target into calendar week 5; each keeps its own role.
  const later = api.arrangeTargets(plan(), ['2024-03-18'], [], beforeStart);
  const intoWeek4 = later.days.find((d) => d.date === '2024-03-25')!;
  assert.equal(intoWeek4.target?.week, 3);
  assert.equal(intoWeek4.target?.is_deload, false);
  assert.equal(nth(intoWeek4.target?.exercises, 0).weight, 110);
  const intoWeek5 = later.days.find((d) => d.date === '2024-04-01')!;
  assert.equal(intoWeek5.target?.is_deload, true);
  assert.equal(nth(intoWeek5.target?.exercises, 0).weight, 100);
});

test('the routine form preview uses the same per-session progression as the server', () => {
  const exports: Record<string, unknown> = {};
  runInNewContext(
    ts.transpileModule(
      readFileSync(new URL('../../frontend/src/progression.ts', import.meta.url), 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText,
    // The preview reads the default increment and the progression rule from the shared contract.
    { exports, Date, Math, require: () => contract },
  );
  type Row = { week: number; session: number; weight: number; reps: number; kind: string };
  const preview = exports['previewTargets'] as (
    plan: unknown,
  ) => { exercise: string; rows: Row[] }[][];
  assert.equal(typeof preview, 'function', 'frontend exposes previewTargets');
  for (const [input, routine] of [
    [autoRoutineInput(), plan()],
    [twoSplitInput(), twoSplit()],
  ] as const) {
    // JSON round trip: arrays from the vm context have a different realm prototype.
    const splits = JSON.parse(JSON.stringify(preview(input))) as ReturnType<typeof preview>;
    for (const split of splits)
      for (const ex of split)
        assert.deepEqual(
          ex.rows.map((r) => `${r.weight}x${r.reps}`),
          sessions(ex.exercise, [], beforeStart, [], routine),
          `${ex.exercise} preview matches the server`,
        );
    const { days } = api.arrangeTargets(routine, [], [], beforeStart);
    const first = nth(nth(splits, 0), 0).rows;
    const serverFirst = days.filter((d) => d.target?.split_index === 0);
    assert.deepEqual(
      first.map((r) => `${r.week}-${r.session}`),
      serverFirst.map((d) => `${d.target!.week}-${(d.target as { session?: number }).session}`),
      'week and session labels match',
    );
  }
  const firstEx = nth(
    nth(JSON.parse(JSON.stringify(preview(autoRoutineInput()))) as ReturnType<typeof preview>, 0),
    0,
  );
  assert.deepEqual(
    firstEx.rows.slice(0, 4).map((r) => r.kind),
    ['start', 'reps', 'reps', 'weight'],
  );
});

test('a smaller step of a stalled exercise keeps its target and counts from the day it is saved (#789)', () => {
  const routine = plan();
  const press = nth(nth(routine.splits, 0).exercises, 0);
  Object.assign(press, { weight: 60, reps: 8, rep_min: 8, rep_max: 8 });
  const dates = api
    .arrangeTargets(routine, [], [], beforeStart)
    .days.flatMap((d) => (d.target ? [d.date] : []));
  // Two hits take the target from 60 to 70 kg; the next three sessions stay at 60 kg and miss it. The step is then set to
  // 2.5 kg, and the last workout reaches 70 kg.
  const records = [60, 65, 60, 60, 60, 70].map((weight, i) => ({
    date: nth(dates, i),
    exercise: press.exercise,
    sets: Array.from({ length: press.sets }, () => ({ weight, reps: 8 })),
  }));
  const changedOn = nth(dates, 5);
  const key = press.exercise.toLowerCase();
  const history = {
    [key]: [
      { from: '1970-01-01', weight_step: 5 },
      { from: changedOn, weight_step: 2.5 },
    ],
  };
  const targets = (step: number, changes: typeof history | undefined, done: number) =>
    api
      .arrangeTargets(
        progress.withWeightSteps(routine, { [key]: step }, changes),
        [],
        records.slice(0, done),
        changedOn,
      )
      .days.slice(0, 7)
      .map((d) => {
        const e = nth(d.target!.exercises, 0);
        return [e.weight, e.result];
      });
  const past = [
    [60, 'achieved'],
    [65, 'achieved'],
    [70, 'missed'],
    [70, 'missed'],
    [70, 'missed'],
  ];
  assert.deepEqual(targets(5, undefined, 5), [...past, [70, null], [75, null]]);
  assert.deepEqual(targets(2.5, history, 5), [...past, [70, null], [72.5, null]]);
  assert.deepEqual(targets(2.5, history, 6), [...past, [70, 'achieved'], [72.5, null]]);
  // Without a history the present step has counted from the start.
  assert.deepEqual(targets(2.5, undefined, 5)[2], [65, 'missed']);
});

test('an increase and a deload use the step of their own day (#789)', () => {
  const routine = plan();
  const press = nth(nth(routine.splits, 0).exercises, 0);
  Object.assign(press, { weight: 60, reps: 8, rep_min: 8, rep_max: 8 });
  const key = press.exercise.toLowerCase();
  const slots = api.arrangeTargets(routine, [], [], beforeStart).days;
  const lift = (i: number, date: string, weight: number) => ({
    date: date || nth(slots, i).date,
    exercise: press.exercise,
    sets: Array.from({ length: press.sets }, () => ({ weight, reps: 8 })),
  });
  const run = (from: string, records: ReturnType<typeof lift>[], today: string) =>
    api
      .arrangeTargets(
        progress.withWeightSteps(
          routine,
          { [key]: 2 },
          {
            [key]: [
              { from: '1970-01-01', weight_step: 5 },
              { from, weight_step: 2 },
            ],
          },
        ),
        [],
        records,
        today,
      )
      .days.map((d) => nth(d.target!.exercises, 0).weight);
  // The target of session 1 is reached a day late, after the step was changed that day.
  const late = new Date(Date.parse(nth(slots, 0).date) + 86400000).toISOString().slice(0, 10);
  assert.equal(nth(run(late, [lift(0, late, 60)], late), 1), 62);
  assert.equal(nth(run(late, [lift(0, '', 60)], late), 1), 65, 'reached before the change');
  // Every session is met with 5 kg steps; the first deload is over when the step changes.
  const deload = slots.findIndex((d) => d.target!.is_deload);
  const met = Array.from({ length: deload }, (_, i) => lift(i, '', 60 + 5 * i));
  const last = 60 + 5 * (deload - 1);
  const after = nth(slots, deload + 1).date;
  const weights = run(after, met, after);
  assert.equal(nth(weights, deload), api.deloadWeight(last, 5), 'the past deload stays');
  assert.equal(nth(weights, deload + 1), api.deloadWeight(last, 2));
});
