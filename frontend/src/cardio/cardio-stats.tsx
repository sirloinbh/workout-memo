import { ChartLine } from 'lucide-react';
import { useState } from 'react';

import type { CardioKind } from '../../../shared/contract';
import { BarChart } from '../components/chart/chart';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/table/table';
import { Card, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState } from '../components/ui/empty-state';
import { SegmentedControl, type SegmentOption } from '../components/ui/segmented-control';
import { SkeletonCard } from '../components/ui/skeleton';
import { rangeDays } from '../date-range';
import { plural } from '../lib/format';
import { RangeLineChart } from '../range-line-chart';
import type { CardioSession } from './api';
import { CardioRecords } from './cardio-records';
import { cardioKindLabels, formatDistance, formatDuration, formatPace } from './format';
import {
  type Bucket,
  bucketsOf,
  kindsOf,
  runningPaces,
  type StatUnit,
  type Totals,
  totalsOf,
} from './stats';

// #115 PR ②: the statistics of the cardio tab, self-contained so the journal tab (PR ③) only
// places it next to CardioPanel with the same period and sessions. Totals, the weekly or monthly
// trend (all kinds and per kind) and the running pace come from `sessions`; the all-time
// personal records are loaded by CardioRecords.

type Metric = 'distance' | 'duration' | 'count';
const units: SegmentOption<StatUnit>[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];
const metrics: SegmentOption<Metric>[] = [
  { value: 'distance', label: 'Distance' },
  { value: 'duration', label: 'Time' },
  { value: 'count', label: 'Sessions' },
];

// Distance in km for a mix of kinds; swimming alone in m like everywhere else (format.ts).
const distanceText = (kind: CardioKind | null, km: number) =>
  formatDistance(kind ?? 'running', km)!;
const value = (t: Totals, metric: Metric) =>
  metric === 'distance' ? t.distance_km : metric === 'duration' ? t.duration_sec : t.count;
const text = (t: Totals, metric: Metric, kind: CardioKind | null) =>
  metric === 'distance'
    ? distanceText(kind, t.distance_km)
    : metric === 'duration'
      ? formatDuration(t.duration_sec)
      : `${plural(t.count, 'session')}`;

export function CardioStats({
  from,
  to,
  sessions: given,
  pending = false,
}: {
  from: string;
  to: string;
  // The sessions of from..to as CardioPanel loads them (useCardioSessions).
  sessions: readonly CardioSession[];
  // The period's list is still loading: show that instead of "no sessions". The component
  // stays mounted meanwhile, so the chosen metric and the loaded records are kept.
  pending?: boolean;
}) {
  // Every figure below uses only the sessions of from..to, so totals, buckets and the per-kind
  // views always agree even if a caller passes a wider list.
  const sessions = given.filter((s) => s.date.slice(0, 10) >= from && s.date.slice(0, 10) <= to);
  // Long periods start per month, like the volume chart's groups (rangeBuckets). A new period
  // starts again from its own default; a choice made by the user holds within the period.
  const period = `${from}~${to}`;
  const defaultUnit: StatUnit = rangeDays(from, to) > 92 ? 'month' : 'week';
  const [chosen, setChosen] = useState<{ period: string; unit: StatUnit } | null>(null);
  const unit = chosen?.period === period ? chosen.unit : defaultUnit;
  const setUnit = (next: StatUnit) => setChosen({ period, unit: next });
  const [metric, setMetric] = useState<Metric>('distance');
  const kinds = kindsOf(sessions);
  const total = totalsOf(sessions);
  const unitName = unit === 'week' ? 'Weekly' : 'Monthly';
  const metricName = metrics.find((m) => m.value === metric)!.label.toLowerCase();

  return (
    <section aria-label="Cardio stats" className="flex flex-col gap-4">
      <Card className="gap-0 py-0 shadow-none">
        <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
          <CardTitle asHeading="h2" className="text-body font-semibold">
            Cardio stats
          </CardTitle>
          <CardDescription className="text-caption">
            {from} ~ {to}
          </CardDescription>
        </CardHeader>
        {pending && sessions.length === 0 ? (
          // #173: a card-shaped placeholder while the first stats load.
          <div aria-busy="true" aria-label="Cardio stats" className="px-4 pb-5 md:px-6 md:pb-6">
            <p role="status" className="sr-only">
              Loading stats…
            </p>
            <SkeletonCard />
          </div>
        ) : sessions.length === 0 ? (
          <EmptyState
            className="m-4 md:m-6"
            headingLevel="h3"
            icon={<ChartLine />}
            title="No cardio records to summarize in the selected period"
          />
        ) : (
          <div className="flex flex-col gap-6 px-4 pt-4 pb-5 md:px-6 md:pb-6">
            <dl aria-label="Period total" className="grid grid-cols-3 gap-3">
              {(
                [
                  ['Distance', distanceText(null, total.distance_km)],
                  ['Time', formatDuration(total.duration_sec)],
                  ['Sessions', plural(total.count, 'session')],
                ] as const
              ).map(([label, shown]) => (
                <div key={label} className="min-w-0 rounded-md bg-muted px-3 py-3">
                  <dt className="text-meta text-muted-foreground">{label}</dt>
                  <dd className="text-body font-semibold break-words tabular-nums">{shown}</dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-wrap gap-2">
              <SegmentedControl
                label="Group by"
                options={units}
                value={unit}
                onValueChange={setUnit}
              />
              <SegmentedControl
                label="Metric"
                options={metrics}
                value={metric}
                onValueChange={setMetric}
              />
            </div>

            <Trend
              title={`Total ${unitName.toLowerCase()} ${metricName}`}
              buckets={bucketsOf(sessions, from, to, unit)}
              metric={metric}
              kind={null}
            />

            {kinds.length > 1 && (
              <div>
                <h3 className="mb-3 text-body-sm font-semibold">
                  {unitName} {metricName} by type
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {kinds.map((kind) => (
                    <Trend
                      key={kind}
                      title={`${cardioKindLabels[kind]} ${unitName.toLowerCase()} ${metricName}`}
                      buckets={bucketsOf(
                        sessions.filter((s) => s.kind === kind),
                        from,
                        to,
                        unit,
                      )}
                      metric={metric}
                      kind={kind}
                      small
                    />
                  ))}
                </div>
              </div>
            )}

            <KindTable sessions={sessions} kinds={kinds} />
            <PaceTrend sessions={sessions} />
          </div>
        )}
      </Card>
      <CardioRecords />
    </section>
  );
}

// #654: the shared bar chart (tooltip, and a table for screen readers) under the heading. Kinds share one monochrome
// palette, so each kind gets its own small chart instead of a coloured stack. X labels are the buckets' short labels.
export function Trend({
  title,
  buckets,
  metric,
  kind,
  small = false,
}: {
  title: string;
  buckets: Bucket[];
  metric: Metric;
  kind: CardioKind | null;
  small?: boolean;
}) {
  const Heading = small ? 'h4' : 'h3';
  const values = buckets.map((b) => value(b, metric));
  // No buckets gives no bars, not -Infinity heights and a label with nothing after the title (#386).
  const max = values.length ? Math.max(...values) : 0;
  const best = buckets[values.indexOf(max)];
  const show = (n: number) =>
    text({ distance_km: n, duration_sec: Math.round(n), count: Math.round(n) }, metric, kind);
  return (
    <div data-slot="cardio-trend" className="m-0 flex flex-col gap-2">
      <div className="flex justify-between gap-2 text-meta text-muted-foreground">
        <Heading className="text-body-sm font-semibold text-foreground">{title}</Heading>
        {max > 0 && best && <span>Max {text(best, metric, kind)}</span>}
      </div>
      {max === 0 ? (
        // No buckets, or only for distance: the sessions here have time but no distance.
        <p className="text-body-sm text-muted-foreground">
          {buckets.length ? 'No records with a distance' : 'No records in this period'}
        </p>
      ) : (
        <div className="max-w-full min-w-0 overflow-x-auto">
          <BarChart
            title={title}
            valueLabel={
              metric === 'distance' ? 'Distance' : metric === 'duration' ? 'Time' : 'Sessions'
            }
            data={buckets.map((b, i) => ({
              label: b.label,
              value: values[i] ?? 0,
            }))}
            min={0}
            // Whole sessions on every axis tick: an even top makes the middle tick whole too.
            {...(metric === 'count' ? { max: Math.max(2, Math.ceil(max / 2) * 2) } : {})}
            format={show}
            className="[&_figcaption]:sr-only"
          />
        </div>
      )}
    </div>
  );
}

// The period's totals per kind as text: the split the per-kind charts draw.
function KindTable({
  sessions,
  kinds,
}: {
  sessions: readonly CardioSession[];
  kinds: CardioKind[];
}) {
  return (
    <div>
      <Table label="Totals by type">
        <TableCaption>Totals by type</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Type</TableHead>
            <TableHead scope="col">Sessions</TableHead>
            <TableHead scope="col">Time</TableHead>
            <TableHead scope="col">Distance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {kinds.map((kind) => {
            const own = sessions.filter((s) => s.kind === kind);
            const t = totalsOf(own);
            const measured = own.some((s) => s.distance_km !== null);
            return (
              <TableRow key={kind}>
                <TableHead scope="row">{cardioKindLabels[kind]}</TableHead>
                <TableCell>{plural(t.count, 'session')}</TableCell>
                <TableCell>{formatDuration(t.duration_sec)}</TableCell>
                <TableCell>
                  {measured ? distanceText(kind, t.distance_km) : 'No distance'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

// Running pace per session (m:ss/km), faster drawn higher. Sessions without distance have no
// pace and are left out; the line is drawn in the body trend's SVG style.
function PaceTrend({ sessions }: { sessions: readonly CardioSession[] }) {
  const points = runningPaces(sessions);
  const heading = (
    <h3 className="text-body-sm font-semibold text-foreground">Running pace trend</h3>
  );
  if (!points.length)
    return (
      <div>
        {heading}
        <p className="mt-2 text-body-sm text-muted-foreground">
          No running records with a distance, so the pace cannot be calculated
        </p>
      </div>
    );
  const paces = points.map((p) => p.pace);
  const low = Math.min(...paces),
    high = Math.max(...paces);
  // The shared line chart draws a bigger value higher, and a faster (smaller) pace should sit higher, so the
  // pace is plotted negated and shown positive in the axis, the tooltip and the table (#588).
  const half = 30;
  const min = -(Math.ceil(high / half) * half) - (low === high ? half : 0);
  const max = -(Math.floor(low / half) * half);
  const top = high;
  return (
    <div data-slot="cardio-pace" className="flex flex-col gap-2">
      <div className="flex justify-between gap-2 text-meta text-muted-foreground">
        {heading}
        <span>Fastest {formatPace(low)}</span>
      </div>
      <RangeLineChart
        title="Running pace (faster is higher)"
        valueLabel="Pace"
        // "11/3" for "2026-11-03": full dates would widen the label row past a phone.
        data={points.map((p) => ({
          label: `${Number(p.date.slice(5, 7))}/${Number(p.date.slice(8, 10))}`,
          value: -p.pace,
        }))}
        // The overview strip cannot draw negative values: it plots `top - pace` (faster is higher) and reads it back.
        overview={points.map((p) => ({
          label: `${Number(p.date.slice(5, 7))}/${Number(p.date.slice(8, 10))}`,
          value: top - p.pace,
        }))}
        overviewFormat={(v) => formatPace(top - v) ?? ''}
        min={min}
        max={max}
        format={(v) => formatPace(Math.abs(v)) ?? ''}
      />
    </div>
  );
}
