import { Badge } from '../components/ui/badge';

// #477: sets of the log that was just saved that beat the earlier best estimated 1RM of their exercise.
export type NewRecord = {
  position: number;
  exercise: string;
  weight: number;
  reps: number;
  estimated_1rm: number;
  previous_best: number;
};

export function NewRecords({ records }: { records: NewRecord[] }) {
  if (!records.length) return null;
  return (
    <section
      aria-label="New records"
      className="mb-5 rounded-lg border border-border bg-card p-4 text-body-sm"
    >
      <ul className="grid gap-2">
        {records.map((r) => (
          <li key={r.position} className="flex flex-wrap items-center gap-x-2">
            <Badge>New record</Badge>
            <span className="font-medium">{r.exercise}</span>
            <span>
              {r.weight} kg × {r.reps}
            </span>
            <span className="text-muted-foreground">
              est. 1RM {r.estimated_1rm} kg (was {r.previous_best} kg)
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
