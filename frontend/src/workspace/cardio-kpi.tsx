import { Footprints } from 'lucide-react';

import type { CardioSession } from '../cardio/api';
import { formatDistance, formatDuration } from '../cardio/format';
import { totalsOf } from '../cardio/stats';
import { KpiCard } from '../components/kpi-card/kpi-card';
import { plural } from '../lib/format';
import { ICON_SIZE } from '../lib/icons';
import { cleanDate } from './model';
import { deltaOf, type PeriodBucket } from './period-buckets';

// #115 decision 5: the dashboard's one cardio card — distance, count and time of the period, with the change
// from the previous period and a sparkline (#586). Nothing is drawn without a session. Sessions without any
// distance (e.g. indoor cycling only) lead with the count instead of "0 km", and compare counts.
export function CardioKpi({
  sessions,
  previous,
  buckets,
}: {
  sessions: readonly CardioSession[];
  previous: readonly CardioSession[] | undefined;
  buckets: readonly PeriodBucket[];
}) {
  const total = totalsOf(sessions);
  if (!total.count) return null;
  const byDistance = total.distance_km > 0;
  const measure = (list: readonly CardioSession[]) => {
    const t = totalsOf(list);
    return byDistance ? t.distance_km : t.count;
  };
  const series = buckets.map((b) =>
    measure(sessions.filter((s) => cleanDate(s.date) >= b.start && cleanDate(s.date) < b.end)),
  );
  const trend = series.length > 1 && series.some((v) => v > 0) ? series : undefined;
  const change = (previous && deltaOf(measure(sessions), measure(previous))) || undefined;
  const common = {
    label: 'Cardio',
    icon: <Footprints className={ICON_SIZE.menu} />,
    change,
    trend,
    trendLabel: `Cardio ${byDistance ? 'distance' : 'sessions'} by period, ${buckets.length} points`,
  };
  if (!byDistance)
    return (
      <KpiCard
        {...common}
        value={String(total.count)}
        unit={total.count === 1 ? ' session' : ' sessions'}
        foot={`${formatDuration(total.duration_sec)} · No distance`}
      />
    );
  // "12.3 km" → the number and its unit, as the card shows them apart.
  const [distance = '', unit] = formatDistance('running', total.distance_km)!.split(' ');
  return (
    <KpiCard
      {...common}
      value={distance}
      unit={unit}
      foot={`${plural(total.count, 'session')} · ${formatDuration(total.duration_sec)}`}
    />
  );
}
