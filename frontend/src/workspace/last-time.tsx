import { useEffect, useState } from 'react';

import { Button } from '../components/ui/button';
import { useApiQuery } from '../lib/query';
import { lastText, type Previous } from '../progress-data';
import type { LastSets } from './model';

/**
 * #756: the sets of the last workout with this exercise, and a button that puts them into the set cards. `fallback` (the
 * routine's own answer) shows until the server answers, or when it cannot.
 */
export function LastTime({
  exercise,
  date,
  workoutId,
  fallback,
  doneCount,
  onUse,
}: {
  exercise: string;
  date: string;
  /** The saved workout being edited; only earlier ones count. */
  workoutId: number | undefined;
  fallback: Previous | undefined;
  doneCount: number;
  onUse: (last: LastSets) => void;
}) {
  // A name being typed is not looked up on every key.
  const typed = exercise.trim();
  const [name, setName] = useState(typed);
  useEffect(() => {
    const id = setTimeout(() => setName(typed), 300);
    return () => clearTimeout(id);
  }, [typed]);
  const params = new URLSearchParams({
    exercise: name,
    date,
    ...(workoutId ? { before: String(workoutId) } : {}),
  }).toString();
  const query = useApiQuery<{ last: LastSets | null }>(
    ['last-sets', params],
    `/api/last-sets?${params}`,
    { enabled: name !== '' && date !== '' },
  );
  const last = name === typed ? (query.data ? query.data.last : fallback) : undefined;
  if (!last?.sets.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground md:col-span-2">
      <p className="m-0 min-w-0">{lastText(last)}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Use the last sets of ${typed}`}
        // Finished sets are never replaced, so there is nothing left to fill in.
        disabled={doneCount >= last.sets.length}
        onClick={() => onUse(last)}
      >
        Use
      </Button>
    </div>
  );
}
