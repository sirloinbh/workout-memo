import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { type CardioGoalInput } from '../../../shared/contract';
import { Modal } from '../components/modal';
import { AlertBanner } from '../components/ui/alert-banner';
import { Button } from '../components/ui/button';
import { EmptyState } from '../components/ui/empty-state';
import { Notice } from '../components/ui/notice';
import { SkeletonCard } from '../components/ui/skeleton';
import { useConfirmDelete } from '../components/use-confirm-delete';
import { useCreateOnce } from '../create-once';
import { serviceToday } from '../lib/format';
import { AddIcon, TimeIcon } from '../lib/icons';
import { useApiQuery } from '../lib/query';
import { GoalCard } from './goal-card';
import { CardioGoalForm } from './goal-form';
import { type GoalShape, request, type StoredGoal } from './model';

export function CardioGoals({ deadline }: { deadline: string }) {
  const queryClient = useQueryClient();
  const query = useApiQuery<StoredGoal[]>(['cardio-goals'], '/api/cardio-goals');
  const goals = query.data ?? [];
  const loading = query.isFetching;
  const [actionError, setError] = useState('');
  // A reload that works clears an earlier failed delete, as a fresh load always did.
  useEffect(() => setError(''), [query.dataUpdatedAt]);
  const error =
    actionError || (query.error ? `Could not load cardio goals: ${query.error.message}` : '');
  const [status, setStatus] = useState('');
  // The form: empty, filled with a suggested next goal (#251), or the saved goal `id` to edit (#757).
  const [editor, setEditor] = useState<{ initial: GoalShape | null; id?: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const today = serviceToday();

  const load = () => query.refetch();
  // A saved goal stays saved even if the list refetch fails: the mutation only waits for the refetch.
  const write = useMutation({
    mutationFn: (send: () => Promise<unknown>) => send(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cardio-goals'] }),
  });

  const createOnce = useCreateOnce();

  async function save(goal: CardioGoalInput) {
    setSaving(true);
    try {
      await write.mutateAsync(() =>
        editor?.id
          ? request('/' + editor.id, 'PUT', goal)
          : createOnce(goal, (key) => request('', 'POST', goal, key), [['cardio-goals']]),
      );
      setEditor(null);
      setStatus('Cardio goal saved.');
    } finally {
      setSaving(false);
    }
  }
  async function remove(goal: StoredGoal) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await write.mutateAsync(() => request('/' + goal.id, 'DELETE'));
      setStatus('Cardio goal deleted.');
    } catch (e) {
      setError(`Could not delete the cardio goal: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  const deleting = useConfirmDelete<StoredGoal>({
    title: () => 'Delete this cardio goal?',
    onConfirm: remove,
  });

  return (
    <section aria-labelledby="cardio-goals-title" className="mt-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="cardio-goals-title" className="text-body font-semibold">
            Cardio goals
          </h2>
        </div>
        <Button variant="outline" onClick={() => setEditor({ initial: null })}>
          <AddIcon aria-hidden />
          Add cardio goal
        </Button>
      </div>
      {error && (
        <AlertBanner
          className="mb-5"
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              Reconnect
            </Button>
          }
        >
          {error}
        </AlertBanner>
      )}
      <Notice className="mb-3" notice={status ? { kind: 'status', text: status } : undefined} />
      {loading && goals.length === 0 ? (
        <div aria-busy="true" aria-label="Cardio goals" className="grid gap-5 md:grid-cols-2">
          <p role="status" className="sr-only">
            Loading cardio goals…
          </p>
          <SkeletonCard />
        </div>
      ) : goals.length === 0 ? (
        !error && <EmptyState icon={<TimeIcon />} title="No cardio goals" />
      ) : (
        <div data-slot="cardio-goal-grid" className="grid gap-5 md:grid-cols-2">
          {goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              today={today}
              saving={saving}
              remove={(goal, button) => deleting.ask(goal, button)}
              suggest={(next) => setEditor({ initial: next })}
              edit={(goal) => setEditor({ initial: goal, id: goal.id })}
            />
          ))}
        </div>
      )}
      {editor && (
        <Modal
          title={editor.id ? 'Edit cardio goal' : 'Cardio goals'}
          close={() => setEditor(null)}
        >
          <CardioGoalForm
            deadline={deadline}
            initial={editor.initial}
            saving={saving}
            onSave={save}
          />
        </Modal>
      )}
      {deleting.dialog}
    </section>
  );
}
