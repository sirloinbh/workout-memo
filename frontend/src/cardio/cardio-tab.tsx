import { useState } from 'react';

import type { CardioPreset } from '../routine-cardio';
import type { CardioSession } from './api';
import type { LinkableWorkout } from './cardio-form';
import { type CardioListStatus, CardioPanel } from './cardio-panel';
import { CardioStats } from './cardio-stats';

// #115 PR ③: the journal's Cardio tab. CardioPanel loads the period and keeps its list; the
// statistics reuse that list (no second request) and the personal records reload after every
// save, delete or import through the cardio query key.
export function CardioTab({
  from,
  to,
  today,
  workouts,
  onChanged,
  preset,
  onPresetUsed,
}: {
  from: string;
  to: string;
  today?: string | undefined;
  workouts: readonly LinkableWorkout[];
  // After a save or delete, e.g. so the dashboard summary loads the period again.
  onChanged?: (() => void) | undefined;
  // #117: a cardio record to start from today's routine card (see CardioPanel).
  preset?: CardioPreset | null | undefined;
  onPresetUsed?: (() => void) | undefined;
}) {
  const [list, setList] = useState<{ sessions: CardioSession[]; status: CardioListStatus }>({
    sessions: [],
    status: 'loading',
  });
  return (
    <div className="flex flex-col gap-6">
      <CardioPanel
        from={from}
        to={to}
        today={today}
        workouts={workouts}
        preset={preset}
        onPresetUsed={onPresetUsed}
        onSessionsChange={(sessions, status) => setList({ sessions, status })}
        onChanged={() => {
          onChanged?.();
        }}
      />
      {/* A failed load is reported by the panel above, so the statistics must not claim "no
          sessions" for it. While a period loads they stay mounted (keeping the chosen metric and
          the loaded personal records) and say they are loading. */}
      {list.status !== 'error' && (
        <CardioStats
          from={from}
          to={to}
          sessions={list.sessions}
          pending={list.status === 'loading'}
        />
      )}
    </div>
  );
}
