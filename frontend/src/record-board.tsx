import { useQuery } from '@tanstack/react-query';

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './components/table/table';
import { Badge } from './components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { EmptyState } from './components/ui/empty-state';
import { requestJson } from './lib/api';

// #484: per exercise the best estimated 1RM and the heaviest set, each with the date it was first reached.
type Best = { value: number; weight: number; reps: number; date: string; ties: number };
export type BoardEntry = {
  exercise: string;
  estimated_1rm: Best | null;
  max_weight: Best | null;
};
type Board = { today: string; records: BoardEntry[] };

const fmt = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);

function Cell({ best, text }: { best: Best | null; text: (b: Best) => string }) {
  if (!best) return <TableCell>-</TableCell>;
  return (
    <TableCell>
      {text(best)}
      <span className="block text-caption text-muted-foreground">{best.date}</span>
    </TableCell>
  );
}

export function RecordBoard() {
  const query = useQuery({
    queryKey: ['records'],
    queryFn: () => requestJson<Board>('/api/records'),
  });
  const records = query.data?.records ?? [];
  if (query.isPending || query.isError) return null;
  return (
    <Card role="region" aria-label="Record board" className="mt-5 gap-0 py-0 shadow-none">
      <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
        <CardTitle asHeading="h2" className="text-body font-semibold">
          Record board{' '}
          <Badge variant="secondary" className="ml-2 align-middle">
            {records.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pt-2 pb-3 md:px-6 md:pb-4">
        {!records.length ? (
          <EmptyState
            className="my-2"
            headingLevel="h3"
            title="No records yet"
            description="Save a completed set to see your bests here."
          />
        ) : (
          <div>
            <Table label="Best estimated 1RM and heaviest set per exercise">
              <TableCaption className="sr-only">
                Best estimated 1RM and heaviest set per exercise
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Exercise</TableHead>
                  <TableHead scope="col">Est. 1RM</TableHead>
                  <TableHead scope="col">Heaviest set</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.exercise}>
                    <TableHead scope="row">{r.exercise}</TableHead>
                    <Cell best={r.estimated_1rm} text={(b) => `${fmt(b.value)} kg`} />
                    <Cell best={r.max_weight} text={(b) => `${fmt(b.weight)} kg × ${b.reps}`} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
