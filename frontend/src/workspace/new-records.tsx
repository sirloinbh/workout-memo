import { useState } from 'react';

import { CompletionStamp } from '../components/achievement/completion-stamp';
import { Confetti } from '../components/success/confetti';

// #477: sets of the log that was just saved that beat the earlier best estimated 1RM of their exercise.
export type NewRecord = {
  position: number;
  exercise: string;
  weight: number;
  reps: number;
  estimated_1rm: number;
  previous_best: number;
};

/**
 * #587: each new record carries a still completion stamp, and a short confetti burst plays once per save (not under
 * reduced motion, where the Confetti shows nothing). The text is the feedback: the section is a live region, so a
 * screen reader announces the records, and the burst is decorative.
 */
function RecordsCard({ records }: { records: NewRecord[] }) {
  const [playing, setPlaying] = useState(true);
  return (
    <section
      aria-label="New records"
      role="status"
      className="relative mb-5 rounded-lg border border-border bg-card p-4 text-body-sm"
    >
      <Confetti active={playing} onDone={() => setPlaying(false)} />
      <ul className="grid gap-3">
        {records.map((r) => (
          <li key={r.position} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <CompletionStamp label="New record" />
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

export function NewRecords({ records }: { records: NewRecord[] }) {
  if (!records.length) return null;
  // A new save is a new set of records: remount so the burst plays again.
  return (
    <RecordsCard
      key={records.map((r) => `${r.position}:${r.exercise}:${r.estimated_1rm}`).join('|')}
      records={records}
    />
  );
}
