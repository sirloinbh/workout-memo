import { type CardioGoalType, type CardioKind } from '../../../shared/contract';
import { cardioKindLabels, formatDistance, formatDuration } from '../cardio/format';
import { requestJson } from '../lib/api';
import { plural } from '../lib/format';

// #116: cardio goals on the My Goals page, next to the strength goals. The server judges them;
// this screen only shows the judgment. Kind labels and time/distance formats come from the
// cardio session screen (#115).
export const typeLabels: Record<CardioGoalType, string> = {
  distance: 'Total distance',
  duration: 'Total time',
  count: 'Total sessions',
  record_time: 'Record time (distance within time)',
  longest_distance: 'Longest distance',
};
export const isRecord = (type: CardioGoalType) =>
  type === 'record_time' || type === 'longest_distance';

export type Period = { start: string; end: string; value: number; achieved: boolean };
export type StoredGoal = {
  id: number;
  goal_type: CardioGoalType;
  kind: CardioKind | null;
  period: 'week' | 'month' | null;
  target_distance_km: number | null;
  target_duration_sec: number | null;
  target_count: number | null;
  start_date: string;
  deadline: string;
  achieved: boolean;
  progress:
    | { kind: 'period'; current: Period | null; periods: Period[]; periods_achieved: number }
    | { kind: 'record'; best: number | null };
};

/** A goal's own fields: a stored goal or a suggested next one (#251). */
export type GoalShape = Omit<StoredGoal, 'id' | 'achieved' | 'progress'>;

export const km = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(n);
/** Seconds as 2 h 30 min (totals are shown in minutes). */
export const minutes = (seconds: number) => {
  const total = Math.floor(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
export const amount = (goal: GoalShape, value: number) =>
  goal.goal_type === 'count'
    ? `${plural(value, 'session')}`
    : goal.goal_type === 'duration'
      ? minutes(value)
      : distanceOf(goal, value);
// Swimming goals read in metres like the session screen; every kind together stays in km.
export const distanceOf = (goal: GoalShape, value: number) =>
  goal.kind ? formatDistance(goal.kind, value)! : `${km(value)} km`;
// Progress as 0-100; a target of 0 (or less) gives 0 instead of NaN (#386).
export const percentOf = (value: number, target: number) =>
  target > 0 ? Math.min(100, (value / target) * 100) : 0;
export const targetOf = (goal: GoalShape) =>
  goal.goal_type === 'count'
    ? goal.target_count!
    : goal.goal_type === 'duration'
      ? goal.target_duration_sec!
      : goal.target_distance_km!;

/** The goal in one line, e.g. "Weekly running 15 km" or "Running 5 km within 30:00". */
export function goalTitle(goal: GoalShape) {
  const kind = goal.kind ? cardioKindLabels[goal.kind] : 'Cardio';
  if (goal.goal_type === 'record_time')
    return `${kind} ${distanceOf(goal, goal.target_distance_km!)} within ${formatDuration(goal.target_duration_sec!)}`;
  if (goal.goal_type === 'longest_distance')
    return `${kind} ${distanceOf(goal, goal.target_distance_km!)} in one session`;
  return `${goal.period === 'week' ? 'Weekly' : 'Monthly'} ${kind.toLowerCase()} ${amount(goal, targetOf(goal))}`;
}

export const request = <T>(path: string, method = 'GET', body?: unknown, key?: string) =>
  requestJson<T>('/api/cardio-goals' + path, {
    method,
    body,
    timeoutMs: 15000,
    headers: key ? { 'Idempotency-Key': key } : undefined,
  });
