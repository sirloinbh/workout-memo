import { useQuery } from '@tanstack/react-query';
import { Activity, Dumbbell, Target } from 'lucide-react';

import { type CardioSession, listCardioSessions } from '../cardio/api';
import { KpiCard } from '../components/kpi-card/kpi-card';
import { StatCard } from '../components/ui/stat-card';
import { plural } from '../lib/format';
import { DayLogIcon, ICON_SIZE } from '../lib/icons';
import { api } from './api';
import { CardioKpi } from './cardio-kpi';
import { cleanDate, done, fmt, type Goal, vol, type Workout } from './model';
import {
  daysByBucket,
  deltaOf,
  periodBuckets,
  previousPeriod,
  setsByBucket,
  volumeByBucket,
} from './period-buckets';

const sum = (values: readonly number[]) => values.reduce((n, v) => n + v, 0);

/**
 * The period totals, and on the dashboard a fifth card for cardio. Volume, workout days, sets and
 * cardio lead with the change from the previous period of the same length and a sparkline of the
 * period's buckets (#586). The previous period loads here, and a failure only hides the change.
 */
export function StatsGrid({
  workouts,
  goals,
  cardioSessions,
  from,
  to,
  custom,
}: {
  workouts: Workout[];
  goals: Goal[];
  cardioSessions: CardioSession[];
  from: string;
  to: string;
  custom: boolean;
}) {
  const previous = previousPeriod(from, to);
  const previousWorkouts = useQuery({
    queryKey: ['workouts', previous.from, previous.to],
    // `view=compare` marks the extra read; the server ignores it, like the calendar's `view=activity`.
    queryFn: () => api<Workout[]>(`/workouts?from=${previous.from}&to=${previous.to}&view=compare`),
  }).data;
  const previousCardio = useQuery({
    queryKey: ['cardio-sessions', previous.from, previous.to],
    queryFn: () => listCardioSessions(previous.from, previous.to).catch(() => []),
    enabled: cardioSessions.length > 0,
  }).data;
  const buckets = periodBuckets(from, to, custom);
  const volumes = volumeByBucket(workouts, buckets);
  const dayCounts = daysByBucket(workouts, buckets);
  const setCounts = setsByBucket(workouts, buckets);
  const total = workouts.reduce((n, w) => n + vol(w), 0),
    totalSets = workouts.reduce((n, w) => n + w.sets.filter(done).length, 0),
    days = new Set(workouts.filter((w) => w.sets.some(done)).map((w) => cleanDate(w.date))).size;
  const before = previousWorkouts && {
    volume: previousWorkouts.reduce((n, w) => n + vol(w), 0),
    sets: previousWorkouts.reduce((n, w) => n + w.sets.filter(done).length, 0),
    days: new Set(previousWorkouts.filter((w) => w.sets.some(done)).map((w) => cleanDate(w.date)))
      .size,
  };
  const trendLabel = (what: string) => `${what} by period, ${buckets.length} points`;
  // A sparkline of one point or an all-zero period says nothing, so the card goes without it.
  const trend = (values: number[]) => (values.length > 1 && sum(values) > 0 ? values : undefined);
  return (
    <div
      className={`mb-6 grid grid-cols-2 gap-3 xl:gap-4 ${cardioSessions.length ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}
    >
      <KpiCard
        label="Workout days"
        value={String(days)}
        unit={days === 1 ? ' day' : ' days'}
        icon={<DayLogIcon className={ICON_SIZE.menu} />}
        change={(before && deltaOf(days, before.days)) || undefined}
        trend={trend(dayCounts)}
        trendLabel={trendLabel('Workout days')}
        foot="By recorded date"
      />
      <KpiCard
        label="Total volume"
        value={fmt(total)}
        unit="kg"
        icon={<Dumbbell className={ICON_SIZE.menu} />}
        change={(before && deltaOf(total, before.volume)) || undefined}
        trend={trend(volumes)}
        trendLabel={trendLabel('Volume')}
        foot="Total weight × reps"
      />
      <KpiCard
        label="Completed sets"
        value={String(totalSets)}
        unit={totalSets === 1 ? ' set' : ' sets'}
        icon={<Activity className={ICON_SIZE.menu} />}
        change={(before && deltaOf(totalSets, before.sets)) || undefined}
        trend={trend(setCounts)}
        trendLabel={trendLabel('Completed sets')}
        foot={plural(workouts.length, 'workout journal')}
      />
      <StatCard
        label="Goal achieved"
        value={String(goals.filter((g) => g.achieved).length)}
        unit={`/ ${goals.length}`}
        icon={<Target className={ICON_SIZE.menu} />}
        foot="Based on records within the goal period"
      />
      {/* #115: the fifth card fills a row of its own on phones. */}
      {cardioSessions.length > 0 && (
        <div className="max-lg:col-span-2 [&>*]:h-full">
          <CardioKpi sessions={cardioSessions} previous={previousCardio} buckets={buckets} />
        </div>
      )}
    </div>
  );
}
