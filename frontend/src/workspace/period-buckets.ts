import { rangeBuckets } from '../date-range';
import { calendarDate, cleanDate, done, iso, vol, type Workout } from './model';

export type PeriodBucket = { label: string; start: string; end: string };

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The buckets the dashboard charts and sparklines share (`end` is exclusive). A preset period shows
 * one bar per day up to a week, per week-sized step up to 12 bars after that; a directly chosen
 * range groups by day, week or month by its length (#85, #101).
 */
export function periodBuckets(from: string, to: string, custom: boolean): PeriodBucket[] {
  if (custom) return rangeBuckets(from, to);
  const start = calendarDate(from);
  const count = Math.round((+calendarDate(to) - +start) / 86400000) + 1;
  const buckets = count > 31 ? 12 : count > 7 ? Math.ceil(count / 7) : count;
  return Array.from({ length: buckets }, (_, i) => {
    const a = new Date(start);
    a.setUTCDate(a.getUTCDate() + Math.floor((i * count) / buckets));
    const b = new Date(start);
    b.setUTCDate(b.getUTCDate() + Math.floor(((i + 1) * count) / buckets));
    return {
      label:
        count > 7 ? `${a.getUTCMonth() + 1}/${a.getUTCDate()}` : (weekdays[a.getUTCDay()] ?? ''),
      start: iso(a),
      end: iso(b),
    };
  });
}

const inBucket = (date: string, b: PeriodBucket) => {
  const d = cleanDate(date);
  return d >= b.start && d < b.end;
};

/** Total volume (kg) of each bucket. */
export const volumeByBucket = (workouts: readonly Workout[], buckets: readonly PeriodBucket[]) =>
  buckets.map((b) => workouts.filter((w) => inBucket(w.date, b)).reduce((n, w) => n + vol(w), 0));

/** Workout days (days with a completed set) in each bucket. */
export const daysByBucket = (workouts: readonly Workout[], buckets: readonly PeriodBucket[]) =>
  buckets.map(
    (b) =>
      new Set(
        workouts
          .filter((w) => inBucket(w.date, b) && w.sets.some(done))
          .map((w) => cleanDate(w.date)),
      ).size,
  );

/** Completed sets in each bucket. */
export const setsByBucket = (workouts: readonly Workout[], buckets: readonly PeriodBucket[]) =>
  buckets.map((b) =>
    workouts.filter((w) => inBucket(w.date, b)).reduce((n, w) => n + w.sets.filter(done).length, 0),
  );

/** The period of the same length that ends the day before `from`. */
export function previousPeriod(from: string, to: string) {
  const days = Math.round((+calendarDate(to) - +calendarDate(from)) / 86400000) + 1;
  const end = calendarDate(from);
  end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { from: iso(start), to: iso(end) };
}

/** "12% vs previous period" with its direction; null when there is nothing to compare with. */
export function deltaOf(
  current: number,
  previous: number,
  tone: 'good' | 'neutral' = 'good',
): { text: string; direction: 'up' | 'down' | 'flat'; tone: 'good' | 'bad' | 'neutral' } | null {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: 'Same as the previous period', direction: 'flat', tone: 'neutral' };
  const up = pct > 0;
  return {
    text: `${Math.abs(pct)}% vs previous period`,
    direction: up ? 'up' : 'down',
    tone: tone === 'neutral' ? 'neutral' : up ? 'good' : 'bad',
  };
}
