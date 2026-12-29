import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useState } from 'react';

import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { type RequestError, requestJson } from '../lib/api';
import { formatDate } from '../lib/format';
import { activeWithout, type Plan } from './model';

export type PlanAction = 'delete' | 'end';

/** What can be done with an open saved plan (#753). */
export function PlanActions({
  plan,
  disabled,
  onCopy,
  onAsk,
}: {
  plan: Plan;
  disabled: boolean;
  onCopy: () => void;
  onAsk: (action: PlanAction, button: HTMLButtonElement) => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button variant="outline" size="sm" disabled={disabled} onClick={onCopy}>
        Duplicate and edit
      </Button>
      {plan.status === 'active' && (
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={(e) => onAsk('end', e.currentTarget)}
        >
          End routine
        </Button>
      )}
      <Button
        variant="destructive"
        size="sm"
        disabled={disabled}
        onClick={(e) => onAsk('delete', e.currentTarget)}
      >
        Delete routine
      </Button>
    </div>
  );
}

function deleteText(plans: Plan[], plan: Plan) {
  const next = activeWithout(plans, plan);
  const named = next && `“${next.name}” (started ${formatDate(next.start_date)})`;
  const after = !named
    ? 'No routine will be active.'
    : next.status === 'active'
      ? `${named} stays the active routine.`
      : `${named} becomes the active routine again.`;
  return `This removes the plan and its rest days and cannot be undone. ${after} Your saved workouts stay.`;
}

/** Asks before a routine is ended or deleted, and does it (#753). */
export function PlanDialog({
  asked,
  plans,
  returnFocusRef,
  onClose,
  onDone,
  onError,
}: {
  asked: { action: PlanAction; plan: Plan } | null;
  plans: Plan[];
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onDone: (action: PlanAction, plan: Plan) => void;
  onError: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  // Kept while the dialog closes, so its text does not change on the way out.
  const [shown, setShown] = useState(asked);
  if (asked && asked !== shown) setShown(asked);
  const run = useMutation<unknown, RequestError, { action: PlanAction; plan: Plan }>({
    mutationFn: ({ action, plan }) =>
      action === 'delete'
        ? requestJson(`/api/routines/${plan.id}`, { method: 'DELETE' })
        : requestJson(`/api/routines/${plan.id}/end`, { method: 'POST' }),
    onSuccess: async (_result, { action, plan }) => {
      void queryClient.invalidateQueries({ queryKey: ['routine-progress'] });
      // The plan names feed the exercise suggestions.
      if (action === 'delete') void queryClient.invalidateQueries({ queryKey: ['exercise-names'] });
      if (action === 'delete')
        queryClient.setQueryData<Plan[]>(['routines'], (rows = []) =>
          rows.filter((p) => p.id !== plan.id),
        );
      // Which routine is active now comes from the server.
      await queryClient.invalidateQueries({ queryKey: ['routines'] });
      onDone(action, plan);
    },
    onError: (e) => onError(e.message),
  });
  if (!shown) return null;
  const { action, plan } = shown;
  return (
    <ConfirmDialog
      open={asked !== null}
      onOpenChange={(open) => !open && onClose()}
      title={action === 'delete' ? `Delete “${plan.name}”?` : `End “${plan.name}”?`}
      description={
        action === 'delete'
          ? deleteText(plans, plan)
          : 'It stays in the list, marked as ended, and no longer sets today’s goal. No routine will be active, and an ended routine cannot be resumed. Your saved workouts stay.'
      }
      confirmLabel={action === 'delete' ? 'Delete routine' : 'End routine'}
      destructive={action === 'delete'}
      returnFocusRef={returnFocusRef}
      // A failure closes the dialog too: its message is on the page, above the plan.
      onConfirm={() => run.mutateAsync(shown).catch(() => undefined)}
    />
  );
}
