import { expect, type Page } from '@playwright/test';

import {
  type AnalysisSet,
  analyze,
  autoRoutineInput,
  cardioGoalSchema,
  type CardioGoalSession,
  cardioKinds,
  defaultWeightStep,
  judgeCardioGoal,
  type RoutinePlan,
  routineProgress,
  routineSchedule,
  routineSchema,
  suggestCardioGoal,
  withWeightSteps,
  type WorkoutRecord,
} from '../../shared/contract.js';

// #113: screen checks (visual, responsive, accessibility) use fixed data and a fixed
// clock instead of the shared test DB, which other specs fill with unique rows. Routine
// progress and analysis are computed with the real server functions.
const today = '2026-10-15'; // Thursday
const now = new Date('2026-10-15T10:00:00+09:00');

export const pages = [
  // #504: the day log is the start page and keeps the journal's screenshot name.
  { path: '/', name: 'journal' },
  { path: '/dashboard', name: 'dashboard' },
  // #115: the journal's Cardio tab (list, statistics and personal records).
  { path: '/?tab=cardio', name: 'journal-cardio' },
  { path: '/goals', name: 'goals' },
  { path: '/analysis', name: 'analysis' },
  { path: '/routines', name: 'routines' },
  { path: '/body', name: 'body' },
  { path: '/machines', name: 'machines' },
  { path: '/backup', name: 'backup' },
  // #508: every preference in one place; Backup & Export and the Machine Library link from it.
  { path: '/settings', name: 'settings' },
  // #561: the Level menu (central module); without a fixed plan it shows the Lv0 setup.
  { path: '/level', name: 'level' },
] as const;

// Each editor opens from the page header's primary button. The workout editor opens on the page itself (#530,
// a region); the others are dialogs.
export const modals = [
  {
    path: '/',
    button: 'Log workout',
    dialog: 'New workout record',
    role: 'region',
    name: 'workout-editor',
  },
  {
    path: '/goals',
    button: 'Add goal',
    dialog: 'Progressive overload goals',
    role: 'dialog',
    name: 'goal-editor',
  },
  {
    path: '/machines',
    button: 'Add machine',
    dialog: 'Add machine',
    role: 'dialog',
    name: 'machine-editor',
  },
] as const;

export const widths = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

const brands = [
  { id: 1, name: 'Hammer Strength' },
  { id: 2, name: 'Life Fitness' },
];
const machines = [
  {
    id: 2,
    brand_id: 1,
    brand: 'Hammer Strength',
    name: 'Leg Press',
    base_weight: 50,
    notes: 'Sheet 4 slots',
    official_weight_id: null,
    official_status: null,
    single_joint: false,
  },
  {
    id: 1,
    brand_id: 2,
    brand: 'Life Fitness',
    name: 'Lat Pulldown',
    base_weight: null,
    notes: '',
    official_weight_id: null,
    official_status: null,
    single_joint: false,
  },
];

const set = (exercise: string, weight: number, reps: number, extra = {}) => ({
  exercise,
  machine_id: null as number | null,
  weight,
  reps,
  notes: '',
  completed: true,
  rpe: null,
  ...extra,
});
const workouts = [
  {
    id: 6,
    version: 1,
    date: '2026-10-15',
    title: 'Thu, Oct 15',
    notes: '',
    feedback: null,
    sets: [
      set('Benchpress', 100, 10),
      set('Benchpress', 100, 9),
      set('Benchpress', 100, 8, { completed: false }),
    ],
  },
  {
    id: 5,
    version: 2,
    date: '2026-10-13',
    title: 'Lower body',
    notes: 'Knee felt good',
    feedback: 'medium',
    sets: [
      set('Leg Press', 180, 12, { machine_id: 2 }),
      set('Leg Press', 180, 10, { machine_id: 2 }),
      set('Romanian Deadlift', 80, 10),
    ],
  },
  {
    id: 4,
    version: 1,
    date: '2026-10-09',
    title: 'Upper body',
    notes: '',
    feedback: 'hard',
    sets: [
      set('Benchpress', 97.5, 10),
      set('Lat Pulldown', 60, 12, { machine_id: 1 }),
      set('Lat Pulldown', 60, 11, { machine_id: 1, rpe: 9 }),
    ],
  },
  {
    id: 3,
    version: 1,
    date: '2026-10-06',
    title: 'Lower body',
    notes: '',
    feedback: 'easy',
    sets: [set('Leg Press', 170, 12, { machine_id: 2 }), set('Romanian Deadlift', 75, 10)],
  },
  {
    id: 2,
    version: 1,
    date: '2026-09-29',
    title: 'Upper body',
    notes: '',
    feedback: null,
    sets: [set('Benchpress', 95, 10), set('Lat Pulldown', 55, 12, { machine_id: 1 })],
  },
  {
    id: 1,
    version: 1,
    date: '2026-09-22',
    title: 'Full body',
    notes: '',
    feedback: null,
    sets: [set('Benchpress', 92.5, 10), set('Leg Press', 160, 12, { machine_id: 2 })],
  },
];
// #116: cardio goals judged with the real server function on fixed sessions: a weekly running
// distance in progress, a time record already met and a weekly count that has ended.
const cardioSessions: CardioGoalSession[] = [
  { date: '2026-10-06', kind: 'running', duration_sec: 2400, distance_km: 7 },
  { date: '2026-10-09', kind: 'running', duration_sec: 3000, distance_km: 9 },
  { date: '2026-10-13', kind: 'running', duration_sec: 1750, distance_km: 5.2 },
  { date: '2026-10-14', kind: 'indoor_cycling', duration_sec: 2700, distance_km: null },
];
// #115: the same sessions as GET /api/cardio-sessions answers them (newest first, pace and
// speed rounded like the server), for the journal's cardio tab and the dashboard card.
const cardioRows = cardioSessions
  .map((s, i) => ({
    id: i + 1,
    start_time: i === 2 ? '07:10' : null,
    avg_heart_rate: i === 2 ? 152 : null,
    max_heart_rate: null,
    calories_kcal: null,
    elevation_gain_m: null,
    avg_cadence: null,
    effort: i === 2 ? 'medium' : null,
    workout_id: null,
    source: 'manual',
    external_id: null,
    memo: i === 2 ? 'Han River' : '',
    ...s,
    pace_sec_per_km:
      s.distance_km === null ? null : Math.round((s.duration_sec / s.distance_km) * 10) / 10,
    speed_kmh:
      s.distance_km === null
        ? null
        : Math.round((s.distance_km * 3600 * 100) / s.duration_sec) / 100,
  }))
  .reverse();
// Same rules as GET /api/cardio-sessions/records: the longest distance per kind, and the
// fastest running time within ±2% of 5 km and 10 km.
const record = ({ id, date, distance_km, duration_sec }: (typeof cardioRows)[number]) => ({
  id,
  date,
  distance_km: distance_km!,
  duration_sec,
});
const bestTime = (km: number) =>
  cardioRows
    .filter(
      (s) =>
        s.kind === 'running' &&
        s.distance_km !== null &&
        s.distance_km >= km * 0.98 &&
        s.distance_km <= km * 1.02,
    )
    .sort((a, b) => a.duration_sec - b.duration_sec || a.date.localeCompare(b.date) || a.id - b.id)
    .map(record)[0] ?? null;
const cardioRecords = {
  longest: cardioKinds.flatMap((kind) => {
    const longest = cardioRows
      .filter((s) => s.kind === kind && s.distance_km !== null)
      .sort((a, b) => b.distance_km! - a.distance_km! || a.date.localeCompare(b.date))[0];
    return longest ? [{ kind, ...record(longest) }] : [];
  }),
  best5k: bestTime(5),
  best10k: bestTime(10),
};
const cardioGoals = [
  {
    id: 3,
    goal_type: 'distance',
    kind: 'running',
    period: 'week',
    target_distance_km: 15,
    start_date: '2026-10-05',
    deadline: '2026-10-25',
  },
  {
    id: 2,
    goal_type: 'record_time',
    kind: 'running',
    target_distance_km: 5,
    target_duration_sec: 1800,
    start_date: '2026-10-01',
    deadline: '2026-12-31',
  },
  {
    id: 1,
    goal_type: 'count',
    period: 'week',
    target_count: 3,
    start_date: '2026-09-28',
    deadline: '2026-10-11',
  },
].map(({ id, ...input }) => {
  const goal = cardioGoalSchema.parse(input);
  return { id, ...goal, ...judgeCardioGoal(goal, cardioSessions, today) };
});

const goals = [
  {
    id: 2,
    exercise: 'Benchpress',
    target_weight: 110,
    target_reps: 5,
    start_date: '2026-10-01',
    deadline: '2026-12-31',
    achieved: false,
    best_weight: 100,
  },
  {
    id: 1,
    exercise: 'Leg Press',
    target_weight: 180,
    target_reps: 10,
    start_date: '2026-09-01',
    deadline: '2026-10-31',
    achieved: true,
    best_weight: 180,
  },
];
const bodyParts = [
  { exercise: 'Benchpress', body_parts: ['가슴', '팔'] },
  { exercise: 'Lat Pulldown', body_parts: ['등'] },
  { exercise: 'Leg Press', body_parts: ['하체-앞'] },
  { exercise: 'Romanian Deadlift', body_parts: ['하체-뒤'] },
];
const body = [
  {
    id: 1,
    date: '2026-09-17',
    body_weight_kg: 78.4,
    body_fat_percent: 19.8,
    skeletal_muscle_kg: 35.1,
  },
  {
    id: 2,
    date: '2026-09-24',
    body_weight_kg: 78.1,
    body_fat_percent: 19.5,
    skeletal_muscle_kg: 35.2,
  },
  {
    id: 3,
    date: '2026-10-01',
    body_weight_kg: 77.6,
    body_fat_percent: 19.1,
    skeletal_muscle_kg: 35.4,
  },
  {
    id: 4,
    date: '2026-10-08',
    body_weight_kg: 77.9,
    body_fat_percent: null,
    skeletal_muscle_kg: null,
  },
  {
    id: 5,
    date: '2026-10-14',
    body_weight_kg: 77.2,
    body_fat_percent: 18.7,
    skeletal_muscle_kg: 35.6,
  },
];

const plan = routineSchema.parse({
  ...autoRoutineInput(),
  name: 'Upper/lower 12-week routine',
  start_date: '2026-09-28',
}) as RoutinePlan;
const routine = {
  ...plan,
  id: 1,
  schedule: routineSchedule(plan),
  status: 'active',
  ended_on: null,
};
// The server applies the user's weight steps before computing progress (#86).
const weightSteps: Record<string, number> = { benchpress: 2.5 };
const records: WorkoutRecord[] = workouts.flatMap((w) =>
  [...new Set(w.sets.map((s) => s.exercise))].map((exercise) => ({
    date: w.date,
    exercise: exercise.toLowerCase(),
    feedback: w.feedback as WorkoutRecord['feedback'],
    sets: w.sets.filter((s) => s.exercise === exercise),
  })),
);
const progress = {
  routine: { id: routine.id, name: plan.name, splits: plan.splits.length },
  ...routineProgress(withWeightSteps(plan, weightSteps), [], today, records),
  previous: {
    benchpress: { date: '2026-10-09', sets: [{ weight: 97.5, reps: 10 }] },
  },
};
const analysisRows: AnalysisSet[] = workouts.flatMap((w) =>
  w.sets
    .filter((s) => s.completed)
    .map((s, i) => ({
      id: w.id * 100 + i,
      date: w.date,
      exercise: s.exercise,
      exercise_key: s.exercise.trim().toLowerCase(),
      weight: s.weight,
      reps: s.reps,
      unknown_base: s.machine_id === 1,
    })),
);
const mappings = bodyParts.flatMap((m) =>
  m.body_parts.map((body_part) => ({ exercise: m.exercise.toLowerCase(), body_part })),
);

const inRange = <T extends { date: string }>(rows: T[], url: URL) => {
  const from = url.searchParams.get('from') ?? '0000-00-00';
  const to = url.searchParams.get('to') ?? '9999-12-31';
  return rows.filter((r) => r.date >= from && r.date <= to);
};

// #749: the completed volume and sets of each day, as the server sums them.
function activity(rows: typeof workouts) {
  const days = new Map<string, { date: string; volume: number; sets: number }>();
  for (const w of rows)
    for (const s of w.sets) {
      if ('completed' in s && s.completed === false) continue;
      const day = days.get(w.date) ?? { date: w.date, volume: 0, sets: 0 };
      day.volume += s.weight * s.reps;
      day.sets++;
      days.set(w.date, day);
    }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function respond(url: URL): unknown {
  const path = url.pathname.replace(/^\/api/, '');
  if (path === '/workouts') return inRange(workouts, url);
  if (path === '/workouts/activity') return activity(inRange(workouts, url));
  if (path === '/goals') return goals;
  if (path === '/cardio-goals') return cardioGoals;
  // #251: the next goal with the real server rule.
  const suggestion = /^\/cardio-goals\/(\d+)\/suggestion$/.exec(path);
  if (suggestion) {
    const goal = cardioGoals.find((g) => g.id === Number(suggestion[1]));
    if (goal) {
      const { id, achieved: _a, progress: _p, ...input } = goal;
      return { goal_id: id, suggestion: suggestCardioGoal(input, today) };
    }
  }
  if (path === '/cardio-sessions/records') return cardioRecords;
  if (path === '/cardio-sessions') return inRange(cardioRows, url);
  // #561: the first visit of the Level menu: no metrics yet, so the page shows the Lv0 setup.
  if (path === '/level')
    return {
      today,
      fixed: false,
      fixedOn: null,
      lv0Start: '2026-11-29',
      lv1Start: '2027-01-01',
      currentLevel: 0,
      version: 0,
      metrics: [],
      plan: [],
      results: [],
      ladder: [],
      revisions: [],
      subGoals: [],
      links: [],
    };
  if (path === '/machines') return machines;
  if (path === '/brands') return brands;
  if (path === '/official-machine-weights') return [];
  if (path === '/exercise-body-parts') return bodyParts;
  if (path === '/exercise-weight-steps')
    return Object.entries(weightSteps).map(([exercise, weight_step]) => ({
      exercise,
      weight_step,
    }));
  if (path === '/routines') return [routine];
  if (path === `/routines/${routine.id}`) return routine;
  if (path === '/routine-progress') return progress;
  if (path === '/body-measurements') return inRange(body, url);
  if (path === '/analysis')
    return {
      ...analyze(
        analysisRows,
        mappings,
        url.searchParams.get('from')!,
        url.searchParams.get('to')!,
      ),
      today,
    };
  if (path === '/last-sets') {
    const key = (url.searchParams.get('exercise') ?? '').trim().toLowerCase();
    const mine = (s: { completed: boolean; exercise: string }) =>
      s.completed && s.exercise.trim().toLowerCase() === key;
    const latest = workouts
      .filter((w) => w.date <= url.searchParams.get('date')! && w.sets.some(mine))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
    return {
      last: latest
        ? {
            date: latest.date,
            machine_id: latest.sets.find(mine)!.machine_id,
            sets: latest.sets.filter(mine).map((s) => ({ weight: s.weight, reps: s.reps })),
          }
        : null,
    };
  }
  if (path === '/goal-suggestion') return goalSuggestion(url.searchParams.get('exercise') ?? '');
  return undefined;
}

// Same rule as GET /api/goal-suggestion: the latest goal of the exercise, or else the
// heaviest completed set of its latest workout, plus the exercise's weight step.
function goalSuggestion(exercise: string) {
  const key = exercise.trim().toLowerCase();
  const step = weightSteps[key];
  const weightStep = step ?? defaultWeightStep;
  const goal = goals
    .filter((g) => g.exercise.trim().toLowerCase() === key)
    .sort((a, b) => b.id - a.id)[0];
  const record = workouts
    .flatMap((w) =>
      w.sets
        .filter((s) => s.completed && s.exercise.trim().toLowerCase() === key)
        .map((s) => ({ weight: s.weight, reps: s.reps, date: w.date, id: w.id })),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.id - a.id || b.weight - a.weight || b.reps - a.reps,
    )[0];
  const base = goal
    ? { source: 'goal' as const, weight: goal.target_weight, reps: goal.target_reps }
    : record
      ? { source: 'record' as const, weight: record.weight, reps: record.reps, date: record.date }
      : null;
  return {
    exercise: key,
    weight_step: weightStep,
    custom: step !== undefined,
    base,
    target_weight: base
      ? Math.min(99999, Math.round((base.weight + weightStep) * 100) / 100)
      : null,
  };
}

// Serves every API call from the fixtures; screen checks never write.
async function useFixtures(page: Page) {
  await page.clock.setFixedTime(now);
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().method() === 'GET' ? respond(url) : undefined;
    await route.fulfill(
      body === undefined
        ? { status: 404, json: { error: `No fixed UI check data: ${url.pathname}` } }
        : { json: body },
    );
  });
}

// Waits until data and web fonts are in place so a screenshot is stable.
async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/Loading/)).toHaveCount(0);
  // #159: the common dialog fades and zooms in; checks run on the finished frame, not
  // through a half-transparent modal. Endless animations (spinners) are skipped.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished),
    ),
  );
}

export async function openPage(page: Page, path: string) {
  await useFixtures(page);
  await page.goto(path);
  await settle(page);
}

export async function openModal(page: Page, modal: (typeof modals)[number]) {
  await openPage(page, modal.path);
  await page.getByRole('main').getByRole('button', { name: modal.button }).first().click();
  const dialog = page.getByRole(modal.role, { name: modal.dialog });
  await dialog.waitFor();
  await settle(page);
  return dialog;
}
