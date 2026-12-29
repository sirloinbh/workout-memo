import {
  defaultWeightStep,
  deloadWeight,
  type ProgressionKind,
  type ProgressionLevel,
  progressionStep,
} from '../../shared/contract';

// Automatic double progression (#28 rule change), used for the routine form
// preview. The rule itself (progressionStep, deloadWeight) is the shared contract's, the same code
// the server runs; this file only walks the sessions without saved records: every session is assumed met. Targets advance once per session (workout day) of the
// exercise's split; sessions in weeks 4/8/12 are deloads. A backend test
// compares both implementations.
export type AutoExercise = {
  exercise: string;
  sets: number | string;
  weight: number | string;
  reps: number | string;
  rep_min?: number | string;
  rep_max?: number | string;
  // #86: the exercise's increment from the user's settings; missing means 5 kg.
  weight_step?: number;
};
type PreviewPlan = {
  start_date: string;
  rest_days: number[];
  // #88: 'cycle' repeats train_days then rest_days from the start date.
  schedule_mode?: 'weekday' | 'cycle';
  cycle?: { train_days: number | string; rest_days: number | string };
  split_count: number;
  splits: { exercises: AutoExercise[] }[];
};
export type PreviewRow = {
  week: number;
  session: number;
  sets: number;
  weight: number;
  reps: number;
  kind: ProgressionKind;
  increment: number;
};

export type Session = { week: number; session: number };
// Sessions of each split in plan order; `session` is the n-th training day of its week.
export function splitSessions(plan: PreviewPlan) {
  const cycle = plan.schedule_mode === 'cycle' ? plan.cycle : undefined;
  const train = Number(cycle?.train_days);
  const period = train + Number(cycle?.rest_days);
  if (
    plan.schedule_mode === 'cycle' ? !(train >= 1 && period >= train) : plan.rest_days.length >= 7
  )
    return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(plan.start_date)) return null;
  const sessions: Session[][] = Array.from({ length: plan.split_count }, () => []);
  const perWeek: Record<number, number> = {};
  let count = 0;
  for (let offset = 0; offset < 84; offset++) {
    const day = new Date(plan.start_date + 'T00:00:00Z');
    if (Number.isNaN(+day)) return null;
    day.setUTCDate(day.getUTCDate() + offset);
    if (cycle ? offset % period >= train : plan.rest_days.includes(day.getUTCDay())) continue;
    const week = Math.floor(offset / 7) + 1;
    const session = (perWeek[week] ?? 0) + 1;
    perWeek[week] = session;
    sessions[count++ % plan.split_count]?.push({ week, session });
  }
  return sessions;
}

export function projectExercise(ex: AutoExercise, sessions: Session[]): PreviewRow[] {
  const sets = Number(ex.sets);
  const min = Number(ex.rep_min);
  const max = Number(ex.rep_max);
  let level: ProgressionLevel = { weight: Number(ex.weight), reps: Number(ex.reps) };
  let kind: PreviewRow['kind'] = 'start';
  let increment = 0;
  let previous: typeof level | null = null;
  const rows: PreviewRow[] = [];
  for (const { week, session } of sessions) {
    if (week % 4 === 0) {
      const ref = previous ?? level;
      rows.push({
        week,
        session,
        sets,
        weight: deloadWeight(ref.weight, ex.weight_step),
        reps: ref.reps,
        kind: 'deload',
        increment: 0,
      });
      continue;
    }
    rows.push({ week, session, sets, ...level, kind, increment });
    previous = level;
    // The rule is the server's: one shared function (#377).
    const next = progressionStep(level, {
      rep_min: min,
      rep_max: max,
      weight_step: ex.weight_step,
    });
    increment = next.kind === 'weight' ? (ex.weight_step ?? defaultWeightStep) : 0;
    level = next.level;
    kind = next.kind;
  }
  return rows;
}

// One entry per split and exercise; null until the schedule fields are valid.
export function previewTargets(plan: PreviewPlan) {
  const sessions = splitSessions(plan);
  if (!sessions) return null;
  return plan.splits.map((split, i) =>
    split.exercises.map((ex) => ({
      exercise: ex.exercise,
      rows: projectExercise(ex, sessions[i] ?? []),
    })),
  );
}

// Rows grouped by week for display.
export function byWeek(rows: PreviewRow[]) {
  const weeks: { week: number; rows: PreviewRow[] }[] = [];
  for (const row of rows) {
    const last = weeks[weeks.length - 1];
    if (last && last.week === row.week) last.rows.push(row);
    else weeks.push({ week: row.week, rows: [row] });
  }
  return weeks;
}

export const kindLabel = (row: PreviewRow) =>
  row.kind === 'start'
    ? 'Start'
    : row.kind === 'reps'
      ? 'Reps +1'
      : row.kind === 'weight'
        ? `Increase +${row.increment} kg`
        : row.kind === 'hold'
          ? 'Held'
          : 'Deload';
