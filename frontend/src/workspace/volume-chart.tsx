import { BarChart } from '../components/chart/chart';
import { fmt, type Workout } from './model';
import { periodBuckets, volumeByBucket } from './period-buckets';

/**
 * Training volume per bucket on the shared bar chart (#586): a tooltip on hover or touch, and the same values as
 * a table for screen readers. The buckets are the period's days, 12 weeks, or a chosen range's days, weeks or
 * months (#85, #101).
 */
export function VolumeChart({
  workouts,
  from,
  to,
  custom = false,
}: {
  workouts: Workout[];
  from: string;
  to: string;
  custom?: boolean;
}) {
  const buckets = periodBuckets(from, to, custom);
  const values = volumeByBucket(workouts, buckets);
  return (
    <div data-slot="volume-chart" className="px-4 pt-6 pb-5 md:px-6">
      <BarChart
        title="Volume by period"
        // #655: the card's own heading is the visible title; the caption stays for screen readers.
        className="[&_figcaption]:sr-only"
        valueLabel="Volume (kg)"
        data={buckets.map((b, i) => ({ label: b.label, value: values[i] ?? null }))}
        min={0}
        format={(v) => `${fmt(v)} kg`}
      />
      {!workouts.length && (
        <p className="mt-2 text-center text-caption">The chart fills in from your first record</p>
      )}
    </div>
  );
}
