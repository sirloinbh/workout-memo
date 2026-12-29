import type { Db } from './store/db.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a title or a note a person wrote.
export type TodayFigures = {
  workouts: number;
  sets: number;
  volumeKg: number;
  sessions: number;
  cardioMinutes: number;
};

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const number = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.workouts === 0 && f.sessions === 0;
  const parts = [
    f.workouts ? `${plural(f.workouts, 'workout')}, ${plural(f.sets, 'set')}` : '',
    f.sessions ? `${plural(f.sessions, 'cardio session')}` : '',
  ].filter(Boolean);
  const items: { label: string; value: string }[] = [];
  if (f.workouts) items.push({ label: 'Volume', value: `${number(f.volumeKg)} kg` });
  if (f.sessions) items.push({ label: 'Cardio', value: `${number(f.cardioMinutes)} min` });
  return {
    date,
    headline: empty ? 'Nothing recorded today' : parts.join(' · '),
    items,
    empty,
    path: '/',
  };
}

// #724: a set that is not completed is only a plan, so it counts nowhere, and a workout with only such sets is none.
export async function todaySummary(db: Db, date: string) {
  const strength = (
    await db.query(
      `SELECT COUNT(DISTINCT s.workout_id)::int AS workouts, COUNT(s.id)::int AS sets,
              COALESCE(SUM(s.weight * s.reps), 0)::float8 AS volume
       FROM workouts w JOIN sets s ON s.workout_id = w.id AND s.completed WHERE w.date = $1`,
      [date],
    )
  ).rows[0];
  const cardio = (
    await db.query(
      `SELECT COUNT(*)::int AS sessions, COALESCE(SUM(duration_sec), 0)::int AS seconds
       FROM cardio_sessions WHERE date = $1`,
      [date],
    )
  ).rows[0];
  return formatTodaySummary(date, {
    workouts: strength.workouts,
    sets: strength.sets,
    volumeKg: strength.volume,
    sessions: cardio.sessions,
    cardioMinutes: Math.round(cardio.seconds / 60),
  });
}
