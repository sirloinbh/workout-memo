import { Target } from 'lucide-react';
import { useState } from 'react';

import { CardioGoals } from '../cardio-goals';
import { Modal } from '../components/modal';
import { AlertBanner } from '../components/ui/alert-banner';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardTitle } from '../components/ui/card';
import { EmptyState } from '../components/ui/empty-state';
import { PageHeader } from '../components/ui/page-header';
import { SkeletonCard } from '../components/ui/skeleton';
import { useConfirmDelete } from '../components/use-confirm-delete';
import { useCreateOnce } from '../create-once';
import { AddIcon } from '../lib/icons';
import { api, changed } from './api';
import { GoalForm } from './goal-form';
import { GoalProgress } from './goal-progress';
import { cleanDate, extendedDeadline, type Goal, type ListState, today } from './model';
import { useWrite } from './use-write';

/** Strength goals as cards, then the cardio goals, which load and save on their own (#116). */
export function GoalsPage({
  goals,
  state,
  to,
  exerciseNames,
}: {
  goals: Goal[];
  state: ListState;
  to: string;
  exerciseNames: readonly string[];
}) {
  // #576: the page owns its header and its deletes; the dialog owns its save. Only the goal lists refetch.
  const write = useWrite();
  const saving = write.saving;
  // The open dialog: a new goal, or the saved one to edit with the values it starts from (#757).
  const [editing, setEditing] = useState<'new' | Goal | null>(null);
  // #381: one request per delete, asked in a dialog instead of the browser's confirm().
  const deleting = useConfirmDelete<Goal>({
    title: () => 'Delete this goal?',
    onConfirm: (g) => write.run(() => api('/goals/' + g.id, 'DELETE'), undefined, changed.goals),
  });
  return (
    <>
      <PageHeader
        className="mb-6 md:mb-9"
        title="My Goals"
        actions={
          <Button
            // #533: icon only; the accessible name and tooltip carry the action's text.
            size="icon"
            aria-label="Add goal"
            title="Add goal"
            onClick={() => setEditing('new')}
          >
            <AddIcon aria-hidden />
          </Button>
        }
      />
      {write.error && <AlertBanner className="mb-5">{write.error}</AlertBanner>}
      {state === 'loading' ? (
        <div aria-busy="true" aria-label="Strength goals" className="grid gap-5 md:grid-cols-2">
          <p role="status" className="sr-only">
            Loading goals…
          </p>
          <SkeletonCard />
        </div>
      ) : state === 'failed' ? null : goals.length === 0 ? (
        <EmptyState icon={<Target />} title="Set a goal for your next workout" />
      ) : (
        <div data-slot="goal-grid" className="grid gap-5 md:grid-cols-2">
          {goals.map((g) => {
            const ended = !g.achieved && cleanDate(g.deadline) < today();
            return (
              <Card key={g.id} className="items-start gap-0 px-6 py-6 shadow-none md:px-7 md:py-7">
                <Badge
                  variant={g.achieved ? 'success' : ended ? 'warning' : 'outline'}
                  className="mb-5"
                >
                  {g.achieved ? 'Achieved' : ended ? 'Period ended' : 'In progress'}
                </Badge>
                <CardTitle asHeading="h2" className="text-body font-semibold">
                  {g.exercise}
                </CardTitle>
                <div className="mt-5 text-[32px] leading-tight">
                  {g.target_weight}
                  <small className="text-body-sm text-muted-foreground"> kg × </small>
                  {g.target_reps}
                  <small className="text-body-sm text-muted-foreground"> reps</small>
                </div>
                <GoalProgress goal={g} className="mt-4 w-full" />
                <p className="mt-3 text-body-sm text-muted-foreground">
                  {cleanDate(g.start_date)} — {cleanDate(g.deadline)}
                </p>
                <div className="mt-3 flex flex-wrap gap-x-5">
                  {ended && (
                    <Button
                      variant="link"
                      size="sm"
                      className="px-0"
                      aria-label={`Extend ${g.exercise} goal`}
                      disabled={saving}
                      onClick={() => setEditing({ ...g, deadline: extendedDeadline(today()) })}
                    >
                      Extend
                    </Button>
                  )}
                  <Button
                    variant="link"
                    size="sm"
                    className="px-0"
                    aria-label={`Edit ${g.exercise} goal`}
                    disabled={saving}
                    onClick={() => setEditing(g)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    className="px-0"
                    aria-label={`Delete ${g.exercise} goal`}
                    disabled={saving}
                    onClick={(e) => deleting.ask(g, e.currentTarget)}
                  >
                    Delete goal
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {/* #116: cardio goals load and save on their own, below the strength goals. */}
      <CardioGoals deadline={to} />
      {deleting.dialog}
      {editing && (
        <GoalDialog
          deadline={to}
          goal={editing === 'new' ? undefined : editing}
          names={exerciseNames}
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** #734: the write lives with the open dialog, so its error shows there and is gone when it opens again. */
function GoalDialog({
  deadline,
  goal: edited,
  names,
  close,
}: {
  deadline: string;
  goal: Goal | undefined;
  names: readonly string[];
  close: () => void;
}) {
  const write = useWrite();
  const createOnce = useCreateOnce();
  return (
    <Modal title={edited ? 'Edit goal' : 'Progressive overload goals'} close={close}>
      <GoalForm
        deadline={deadline}
        initial={
          edited && {
            exercise: edited.exercise,
            target_weight: Number(edited.target_weight),
            target_reps: edited.target_reps,
            start_date: cleanDate(edited.start_date),
            deadline: cleanDate(edited.deadline),
          }
        }
        saving={write.saving}
        error={write.error}
        names={names}
        onSave={(goal) =>
          void write.run(
            () =>
              edited
                ? api('/goals/' + edited.id, 'PUT', goal)
                : createOnce(goal, (key) => api('/goals', 'POST', goal, key), changed.goals),
            close,
            changed.goals,
          )
        }
      />
    </Modal>
  );
}
