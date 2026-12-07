import { type Exercise, fmt, type Week } from './analysis-model';
import { BarChart } from './components/chart/chart';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './components/table/table';
import { bodyPartLabel } from './labels';
import { plural } from './lib/format';

export function PartTable({ rows }: { rows: Week['parts'] }) {
  return (
    <Table label="Body part totals">
      <TableCaption className="sr-only">Body part totals</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Body part</TableHead>
          <TableHead>Sets</TableHead>
          <TableHead>Volume</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((p) => (
          <TableRow className="text-muted-foreground" key={p.body_part}>
            <TableCell>{bodyPartLabel(p.body_part)}</TableCell>
            <TableCell>{plural(p.sets, 'set')}</TableCell>
            <TableCell>{fmt(p.volume)}kg</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
// #653: the best weight per training date on the shared bar chart: a tooltip and a table for screen readers. Max reps and
// the estimated 1RM ride along as the point's note. The wrapper scrolls inside the card, so the label row can never widen the page.
export function Trend({ exercise }: { exercise: Exercise }) {
  if (!exercise.trend.length)
    return (
      <p className="mt-3 text-body-sm text-muted-foreground">No records in the selected period</p>
    );
  return (
    <div data-slot="trend" className="relative mt-3 max-w-full min-w-0 overflow-x-auto">
      <BarChart
        title={`${exercise.exercise} best weight by date`}
        valueLabel="Best weight (kg)"
        data={exercise.trend.map((t) => ({
          label: `${Number(t.date.slice(5, 7))}/${Number(t.date.slice(8, 10))}`,
          value: t.max_weight,
          note: `${t.date}, max reps ${t.max_reps}, est. 1RM ${t.estimated_1rm === null ? 'excluded' : fmt(t.estimated_1rm) + ' kg'}`,
        }))}
        min={0}
        format={(v) => `${fmt(v)} kg`}
      />
    </div>
  );
}
