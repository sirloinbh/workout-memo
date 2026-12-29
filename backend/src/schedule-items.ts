import { addDays, arrangeTargets, planEndDate, type RoutinePlan } from './contract.js';
import { dateRange } from './domain.js';
import type { Db } from './store/db.js';

// The `schedule_items` tool (project-standards#1721, docs/ai-tools.md): the planned workouts of a date range for the
// personal assistant in home. On each day the routine in effect is the one with the latest start on or before it, as
// on the routine page; its training days (rests applied) are the items. A planned day is done when a journal exists
// on that date. Journal titles and notes are never read.
const maxRangeDays = 62;
const maxItems = 200;
const maxTitle = 60;

export const scheduleRange = dateRange.refine(
  (r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 < maxRangeDays,
  `The range is at most ${maxRangeDays} days`,
);

export type RoutineRow = {
  id: number;
  plan: RoutinePlan;
  rests: string[];
  ended_on?: string | null;
};

export type ScheduleItem = {
  id: string;
  kind: 'workout';
  title: string;
  start: string;
  minutes: null;
  fixed: false;
  status: 'planned' | 'done';
  path: string;
};

const cut = (text: string) => (text.length > maxTitle ? `${text.slice(0, maxTitle - 1)}…` : text);

/** The routine in effect on `date`: the latest start on or before it (then the higher id), within its 12 weeks and
 * before the day it was ended (#753). */
function routineOn(routines: RoutineRow[], date: string) {
  let best: RoutineRow | undefined;
  for (const r of routines) {
    if (r.plan.start_date > date) continue;
    if (
      !best ||
      r.plan.start_date > best.plan.start_date ||
      (r.plan.start_date === best.plan.start_date && r.id > best.id)
    )
      best = r;
  }
  if (!best || date > planEndDate(best.plan)) return undefined;
  return best.ended_on && date >= best.ended_on ? undefined : best;
}

export function plannedWorkouts(
  routines: RoutineRow[],
  range: { from: string; to: string },
  journalDates: Set<string>,
): ScheduleItem[] {
  const arranged = new Map(routines.map((r) => [r.id, arrangeTargets(r.plan, r.rests)]));
  const items: ScheduleItem[] = [];
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const routine = routineOn(routines, date);
    const day = routine && arranged.get(routine.id)!.days.find((d) => d.date === date);
    if (!routine || !day?.target) continue;
    const t = day.target;
    items.push({
      id: `routine-${routine.id}-${date}`,
      kind: 'workout',
      title: cut(
        `${t.split_name}, week ${t.week} session ${t.session}${t.is_deload ? ' (deload)' : ''}`,
      ),
      start: date,
      minutes: null,
      fixed: false,
      status: journalDates.has(date) ? 'done' : 'planned',
      path: '/routines',
    });
    if (items.length === maxItems) break;
  }
  return items;
}

export async function scheduleItems(db: Db, range: { from: string; to: string }) {
  // A routine that started up to 12 weeks before the range can still be in effect inside it.
  const routines = await db.query<{ id: number; plan: RoutinePlan; ended_on: string | null }>(
    `SELECT id, plan, ended_on::text AS ended_on FROM routines WHERE plan->>'start_date' BETWEEN $1 AND $2`,
    [addDays(range.from, -83), range.to],
  );
  const rests = await db.query<{ routine_id: number; rest_date: string }>(
    'SELECT routine_id, rest_date::text AS rest_date FROM routine_rests WHERE routine_id = ANY($1::int[])',
    [routines.rows.map((r) => r.id)],
  );
  const journals = await db.query<{ date: string }>(
    'SELECT DISTINCT date::text AS date FROM workouts WHERE date BETWEEN $1 AND $2',
    [range.from, range.to],
  );
  const rows = routines.rows.map((r) => ({
    ...r,
    rests: rests.rows.filter((x) => x.routine_id === r.id).map((x) => x.rest_date),
  }));
  return { items: plannedWorkouts(rows, range, new Set(journals.rows.map((j) => j.date))) };
}
