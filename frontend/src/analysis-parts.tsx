import { type Exercise, fmt, type Week } from './analysis-model';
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
export function Trend({ exercise }: { exercise: Exercise }) {
  if (!exercise.trend.length)
    return (
      <p className="mt-3 text-body-sm text-muted-foreground">No records in the selected period</p>
    );
  const max = Math.max(1, ...exercise.trend.map((t) => t.max_weight ?? 0));
  return (
    <div
      data-slot="trend"
      className="mt-3 flex min-h-[100px] items-end gap-2 overflow-x-auto"
      role="img"
      aria-label={`${exercise.exercise} period trend: ${exercise.trend
        .map(
          (t) =>
            `${t.date} best weight ${t.max_weight === null ? 'none' : fmt(t.max_weight) + 'kg'}, max reps ${t.max_reps}, est. 1RM ${t.estimated_1rm === null ? 'excluded' : fmt(t.estimated_1rm) + 'kg'}`,
        )
        .join('; ')}`}
    >
      {exercise.trend.map((t) => (
        <div className="flex flex-col items-center text-meta text-muted-foreground" key={t.date}>
          <div
            className="w-4 rounded-t-sm bg-primary"
            style={{ height: Math.max(t.max_weight ? 3 : 0, ((t.max_weight ?? 0) / max) * 80) }}
            title={`${t.date}: ${fmt(t.max_weight ?? 0)}kg`}
          />
          <span>{t.date.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}
