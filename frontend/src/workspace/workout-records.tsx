import { ArrowRight } from 'lucide-react';
import { useState } from 'react';

import { List, ListItem } from '../components/list';
import { toastWithUndo } from '../components/toasts/toasts';
import { SwipeToDelete } from '../components/touch-actions/swipe-to-delete';
import { AlertBanner } from '../components/ui/alert-banner';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardAction, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState } from '../components/ui/empty-state';
import { SkeletonList } from '../components/ui/skeleton';
import { monthNames } from '../date';
import { plural } from '../lib/format';
import { AddIcon, DayLogIcon, DeleteIcon, ICON_SIZE } from '../lib/icons';
import { api } from './api';
import {
  cleanDate,
  dateLabel,
  done,
  feedbackLabels,
  fmt,
  type Machine,
  repeatedWorkout,
  today,
  vol,
  type Workout,
} from './model';
import { useWrite } from './use-write';

export type RecordsProps = {
  workouts: Workout[];
  /** The first load of the period: nothing to show yet. */
  loading: boolean;
  /** Any load, also one behind rows that stay on screen (#735). */
  refreshing: boolean;
  /** The period could not be loaded; the page's banner says why (#736). */
  failed: boolean;
  /** Nothing was ever logged, so the empty list invites the first record. */
  newAccount: boolean;
  machines: Machine[];
  // A recoverable local draft blocks editing and a new record until it is restored or discarded.
  recovery: boolean;
  saving: boolean;
  newWorkout: () => void;
  setEditor: (value: Partial<Workout> | null) => void;
};

/** The "Workout records" card; the dashboard adds a link to the journal. */
export function WorkoutRecords({
  workouts: all,
  loading,
  refreshing,
  failed,
  newAccount,
  machines,
  recovery,
  saving: busy,
  newWorkout,
  setEditor,
  onAll,
}: RecordsProps & { onAll?: () => void }) {
  // #576: the card owns its delete; the workout lists refetch.
  const write = useWrite();
  const saving = busy || write.saving;
  // #584: a deleted journal is hidden at once and sent to the server when the Undo toast ends.
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const workouts = hidden.size ? all.filter((w) => !hidden.has(w.id)) : all;
  const unhide = (id: number) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  const remove = (w: Workout) => {
    setHidden((current) => new Set(current).add(w.id));
    toastWithUndo({
      message: `Deleted "${w.title}"`,
      onUndo: () => unhide(w.id),
      onExpire: () =>
        void write.run(
          async () => {
            try {
              await api('/workouts/' + w.id, 'DELETE');
            } catch (cause) {
              // The journal comes back, and the error shows above the list.
              unhide(w.id);
              throw cause;
            }
          },
          () => unhide(w.id),
        ),
    });
  };
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
        <CardTitle asHeading="h2" className="flex items-center gap-2 text-body font-semibold">
          Workout records {!failed && <Badge variant="secondary">{workouts.length}</Badge>}
        </CardTitle>
        {onAll && (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={onAll}>
              All records <ArrowRight aria-hidden />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {write.error && <AlertBanner className="mx-4 mb-4 md:mx-6">{write.error}</AlertBanner>}
      {refreshing && !loading && (
        <p role="status" className="sr-only">
          Loading records…
        </p>
      )}
      {loading ? (
        // #173: row placeholders while the list loads; the hidden line keeps the status.
        <div aria-busy="true" aria-label="Workout record list" className="px-6 py-6">
          <p role="status" className="sr-only">
            Loading records…
          </p>
          <SkeletonList />
        </div>
      ) : failed ? null : workouts.length === 0 ? (
        <EmptyState
          className="m-4 md:m-6"
          headingLevel="h3"
          icon={<DayLogIcon />}
          title={newAccount ? 'Log your first record' : 'No workout records in the selected period'}
          action={
            <Button
              variant="secondary"
              size="icon"
              aria-label="Log workout"
              title="Log workout"
              disabled={recovery}
              onClick={newWorkout}
            >
              <AddIcon aria-hidden />
            </Button>
          }
        />
      ) : (
        <List aria-label="Workout records" className="px-4 py-1 md:px-6 md:py-3">
          {workouts.map((w) => (
            <ListItem data-slot="workout-row" className="block py-0" key={w.id}>
              <SwipeToDelete
                itemLabel={`journal ${w.title}`}
                onDelete={() => remove(w)}
                className="w-full"
              >
                <div className="flex min-h-11 flex-wrap items-center gap-3 py-4 md:flex-nowrap md:gap-4">
                  <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-md bg-muted">
                    <strong className="text-title leading-none font-medium">
                      {Number(cleanDate(w.date).slice(8))}
                    </strong>
                    <small className="mt-1 text-meta leading-none text-foreground">
                      {monthNames[Number(cleanDate(w.date).slice(5, 7)) - 1]}
                    </small>
                  </div>
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere] max-md:basis-[calc(100%-3.625rem)]">
                    <h3 className="text-body-sm font-semibold">{w.title}</h3>
                    <p className="mt-1 text-meta text-muted-foreground">
                      {dateLabel(w.date)} ·{' '}
                      {Array.from(new Set(w.sets.map((s) => s.exercise))).join(', ')}
                    </p>
                    {w.feedback && (
                      <p className="mt-1 text-meta text-muted-foreground">
                        Effort {feedbackLabels[w.feedback]}
                      </p>
                    )}
                    {w.notes && <p className="mt-1 text-meta text-muted-foreground">{w.notes}</p>}
                    <details className="mt-1 text-body-sm">
                      <summary>View set records</summary>
                      <ol>
                        {w.sets.map((s, i) => (
                          <li key={i}>
                            {s.exercise} · {fmt(Number(s.weight))}kg × {plural(s.reps ?? 0, 'rep')}{' '}
                            · {machines.find((m) => m.id === s.machine_id)?.name ?? 'No machine'}
                            {s.rpe != null && ` · RPE ${fmt(Number(s.rpe))}`}
                            {!done(s) && ' · Incomplete (excluded from stats)'}
                            {s.notes && <p>{s.notes}</p>}
                          </li>
                        ))}
                      </ol>
                    </details>
                  </div>
                  <div className="text-right text-meta text-muted-foreground max-md:mr-auto max-md:ml-14.5 max-md:text-left">
                    <strong className="text-body-sm font-medium text-foreground">
                      {fmt(vol(w))} <small className="text-meta text-muted-foreground">kg</small>
                    </strong>
                    <span className="mt-1 block">{plural(w.sets.filter(done).length, 'set')}</span>
                    {w.sets.some((s) => !done(s)) && (
                      <span className="mt-1 block">
                        Incomplete {w.sets.filter((s) => !done(s)).length}
                      </span>
                    )}
                  </div>
                  {/* One group, so the three actions wrap together on a phone (#756). */}
                  <div className="-mr-2 ml-auto flex shrink-0 items-center md:mr-0 md:gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={recovery || saving}
                      onClick={() =>
                        !recovery &&
                        setEditor({
                          ...w,
                          version: w.version ?? 1,
                          date: cleanDate(w.date),
                          sets: w.sets.map((s) => ({
                            ...s,
                            weight: Number(s.weight),
                            completed: done(s),
                            rpe: s.rpe == null ? null : Number(s.rpe),
                          })),
                        })
                      }
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Log ${w.title} again`}
                      disabled={recovery || saving}
                      onClick={() =>
                        setEditor(repeatedWorkout(w, today(), new Set(machines.map((m) => m.id))))
                      }
                    >
                      Log again
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground"
                      aria-label={`Delete ${w.title}`}
                      disabled={saving}
                      onClick={() => remove(w)}
                    >
                      <DeleteIcon className={ICON_SIZE.inline} />
                    </Button>
                  </div>
                </div>
              </SwipeToDelete>
            </ListItem>
          ))}
        </List>
      )}
    </Card>
  );
}
