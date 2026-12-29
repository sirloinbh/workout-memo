import { useMutation, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { AlertBanner } from './components/ui/alert-banner';
import { Button } from './components/ui/button';
import { Card } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Spinner } from './components/ui/spinner';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { useCreateOnce } from './create-once';
import { RequestError, requestJson } from './lib/api';
import { AddIcon } from './lib/icons';
import { useApiQuery } from './lib/query';
import { cn } from './lib/utils';
import { RoutineDraftRecovery } from './routines/draft-recovery';
import { clearRoutineDraft, readRoutineDraft, writeRoutineDraft } from './routines/local-draft';
import {
  copyOf,
  type Machine,
  newPlan,
  payload,
  type Plan,
  routineSteps,
  type Split,
  stepName,
  type Steps,
} from './routines/model';
import { type PlanAction, PlanActions, PlanDialog } from './routines/plan-actions';
import { PlanList } from './routines/plan-list';
import { PlanView } from './routines/plan-view';
import { CardioPreview, Preview } from './routines/previews';
import { SplitEditor } from './routines/split-editor';
import { BasicsStep, ScheduleStep, WeeklyGoals } from './routines/steps';

const routinesPath = '/api/routines';

// #124: exercise name candidates come from the page (GET /api/exercise-names plus local names).
export function Routines({ exerciseNames = [] }: { exerciseNames?: readonly string[] }) {
  const queryClient = useQueryClient();
  const plansQuery = useApiQuery<Plan[]>(['routines'], '/api/routines');
  const plans = plansQuery.data ?? [];
  const loading = plansQuery.isPending;
  const [selected, setSelected] = useState<Plan | null>(null);
  const [draft, setDraft] = useState<Plan | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  // #753: the plan the user asked to end or delete.
  const [asked, setAsked] = useState<{ action: PlanAction; plan: Plan } | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  // Weight steps and machines are optional: a failed load leaves them empty. Machines share the journal's
  // cached list (#376).
  const stepsQuery = useApiQuery<{ exercise: string; weight_step: number }[]>(
    ['exercise-weight-steps'],
    '/api/exercise-weight-steps',
  );
  const steps: Steps = Array.isArray(stepsQuery.data)
    ? Object.fromEntries(stepsQuery.data.map((r) => [r.exercise, r.weight_step]))
    : {};
  const machinesQuery = useApiQuery<Machine[]>(['machines'], '/api/machines');
  const machines = Array.isArray(machinesQuery.data) ? machinesQuery.data : [];
  // #105: the form is entered one step at a time; only earlier steps can be revisited.
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const movedAt = useRef(0);
  useEffect(() => {
    // Focus follows a step change (not the form opening) so the new step is announced.
    if (moved.current) stepHeading.current?.focus();
    moved.current = false;
  }, [step]);
  // #753: Duplicate takes its own button away, so focus goes to the form it opened.
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    if (copies) stepHeading.current?.focus();
  }, [copies]);
  const goTo = (next: number) => {
    moved.current = true;
    movedAt.current = performance.now();
    setStep(next);
  };
  // #312, #323: what waits for the user to discard the open draft (a saved plan, or 'new' for a
  // fresh draft), and the button that asked.
  const [replacing, setReplacing] = useState<Plan | 'new' | null>(null);
  // The dialog wording, kept after replacing clears so the closing dialog does not switch text.
  const [asking, setAsking] = useState<'plan' | 'new'>('plan');
  const askToReplace = (next: Plan | 'new') => {
    setAsking(next === 'new' ? 'new' : 'plan');
    setReplacing(next);
  };
  const askedFrom = useRef<HTMLButtonElement | null>(null);
  // #647: what the new routine form started with; it is unsaved while it differs.
  const baseline = useRef<string | null>(null);
  // #669: a draft kept in this browser by an earlier visit, offered until it is restored or discarded.
  const [stored, setStored] = useState(readRoutineDraft);
  const discardStored = () => {
    clearRoutineDraft();
    setStored(null);
  };
  const startDraft = (fresh = newPlan()) => {
    baseline.current = JSON.stringify(fresh);
    setDraft(fresh);
    setStep(0);
    setSelected(null);
    setError('');
    setDone('');
  };
  // #577: opening a plan is a mutation, so its button can show it is waiting (#173) and a failure keeps the
  // plan that was open.
  const open = useMutation<Plan, RequestError, Plan>({
    mutationFn: (p) => requestJson<Plan>(`${routinesPath}/${p.id}`),
    onSuccess: (value) => {
      setSelected(value);
      setDraft(null);
    },
    onError: (e) => setError(e.message),
  });
  const opening = open.isPending ? (open.variables?.id ?? null) : null;
  const openPlan = (p: Plan) => {
    setError('');
    setDone('');
    open.mutate(p);
  };
  // Saving: the POST, then a re-read of the plan and the list. The POST has succeeded even if a read fails, so the
  // draft closes first (onSuccess) and retrying a read cannot duplicate the plan.
  const createOnce = useCreateOnce();
  const save = useMutation<{ id: number }, Error, Plan>({
    mutationFn: (value) => {
      const body = payload(value);
      return createOnce(
        body,
        (key) =>
          requestJson<{ id: number }>(routinesPath, {
            method: 'POST',
            body,
            headers: { 'Idempotency-Key': key },
          }),
        [['routines']],
      );
    },
    onSuccess: async (result, value) => {
      const saved = { ...(payload(value) as Plan), id: result.id };
      discardStored();
      setDone(`Routine #${result.id} saved.`);
      setDraft(null);
      setSelected(saved);
      queryClient.setQueryData<Plan[]>(['routines'], (previous = []) => [saved, ...previous]);
      // #732: the new plan may be the one today's routine card shows.
      void queryClient.invalidateQueries({ queryKey: ['routine-progress'] });
      const detail = await requestJson<Plan>(`${routinesPath}/${result.id}`);
      // A failed re-read is shown, not hidden: fetchQuery rejects where an invalidation would not.
      await queryClient.fetchQuery({
        queryKey: ['routines'],
        queryFn: () => requestJson<Plan[]>(routinesPath),
        staleTime: 0,
      });
      setSelected(detail);
    },
    onError: (e) => setError(e.message),
  });
  const saving = save.isPending;
  useEffect(() => {
    if (plansQuery.error) setError(plansQuery.error.message);
  }, [plansQuery.error]);
  const dirty = !!draft && baseline.current !== null && JSON.stringify(draft) !== baseline.current;
  const unsaved = useUnsavedChanges({ dirty });
  // #669: while the form has changes it is kept in this browser, so Back loses nothing.
  useEffect(() => {
    if (draft && dirty) writeRoutineDraft(draft, step);
  }, [draft, dirty, step]);
  const { guard } = unsaved;
  const navigate = useNavigate();
  // The routine form lives in this page, so a menu link would drop it. The app's router cannot block a link
  // (BrowserRouter has no useBlocker), so while the form has changes a click on an in-app link asks first.
  // The browser's own Back button cannot be blocked either, so the form is also kept as a local draft (#669)
  // and offered again on return; closing the tab or reloading asks as well (by the hook).
  useEffect(() => {
    if (!dirty) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank') return;
      if (link.origin !== window.location.origin || link.pathname === window.location.pathname)
        return;
      event.preventDefault();
      event.stopPropagation();
      guard(() => void navigate(link.pathname + link.search + link.hash));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty, guard, navigate]);
  const changeSplit = (index: number, value: Split) => {
    if (draft)
      setDraft({ ...draft, splits: draft.splits.map((s, i) => (i === index ? value : s)) });
  };
  return (
    <section data-slot="routine-page">
      <PageHeader
        className="mb-6 md:mb-9"
        title="Routine Builder"
        description="Plan your next 12 weeks."
      />
      {/* An open form shows its error beside its buttons, on whichever step it is. */}
      {error && !draft && <AlertBanner className="mb-5">{error}</AlertBanner>}
      <Notice className="mb-3" notice={done ? { kind: 'status', text: done } : undefined} />
      <Button
        ref={createButton}
        // A plan still opening would close the new draft when it arrives.
        disabled={saving || opening !== null}
        onClick={(e) => {
          askedFrom.current = e.currentTarget;
          if (draft) askToReplace('new');
          else startDraft();
        }}
      >
        <AddIcon aria-hidden />
        Create new routine
      </Button>
      {/* #173: row placeholders while the saved routines first load (reloads after a save do not
          show a loading state); the status line is for screen readers. */}
      {loading && (
        <div aria-busy="true" aria-label="Saved routines" className="mt-3 rounded-lg border p-4">
          <Notice className="sr-only" notice={{ kind: 'status', text: 'Loading routines…' }} />
          <SkeletonList rows={2} />
        </div>
      )}
      {!loading && !plans.length && (
        <p className="mt-3 text-body-sm text-muted-foreground">No saved routines.</p>
      )}
      {plans.length > 0 && (
        <PlanList
          plans={plans}
          // A plan still opening would close the new draft when it arrives.
          disabled={saving || opening !== null}
          opening={opening}
          onOpen={(p, button) => {
            askedFrom.current = button;
            if (draft) askToReplace(p);
            else openPlan(p);
          }}
        />
      )}
      <ConfirmDialog
        open={replacing !== null}
        onOpenChange={(open) => !open && setReplacing(null)}
        title="Discard the new routine you are entering?"
        description={
          asking === 'new'
            ? 'Starting over clears the new routine form, and what you entered is not saved.'
            : 'Opening this plan closes the new routine form, and what you entered is not saved.'
        }
        confirmLabel={asking === 'new' ? 'Discard and start over' : 'Discard and view plan'}
        cancelLabel="Keep editing"
        returnFocusRef={askedFrom}
        onConfirm={() => {
          // The user chose to throw the open form away, so its kept copy goes too.
          if (dirty) discardStored();
          if (replacing === 'new') startDraft();
          else if (replacing) openPlan(replacing);
        }}
      />
      {!draft && stored && (
        <RoutineDraftRecovery
          savedAt={stored.savedAt}
          onRestore={() => {
            baseline.current = JSON.stringify(newPlan());
            setDraft(stored.plan);
            setStep(stored.step);
            setSelected(null);
            setError('');
            setDone('');
            setStored(null);
          }}
          onDiscard={discardStored}
        />
      )}
      {draft && (
        <Card className="mt-5 gap-0 px-4 py-5 shadow-none md:px-6 md:py-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (saving) return;
              // Before the last step a submit (Next or Enter) only moves on. Only the current
              // step's fields are rendered, so the browser checks just those first.
              if (step < routineSteps.length - 1) {
                goTo(step + 1);
                return;
              }
              // Save takes Next's place, so a double tap on Next would save at once.
              if (performance.now() - movedAt.current < 400) return;
              setError('');
              save.mutate(draft);
            }}
          >
            <nav aria-label="Routine steps">
              <ol data-slot="routine-steps" className="mb-4 flex flex-wrap gap-2">
                {routineSteps.map((name, i) => (
                  <li key={name}>
                    {i < step ? (
                      <Button type="button" variant="outline" size="sm" onClick={() => goTo(i)}>
                        {i + 1}. {stepName(name, draft)}
                      </Button>
                    ) : (
                      // The current and later steps are not links: later ones open through Next.
                      <span
                        aria-current={i === step ? 'step' : undefined}
                        className={cn(
                          'inline-flex min-h-8 items-center rounded-md px-3 text-body-sm',
                          i === step
                            ? 'bg-primary font-semibold text-primary-foreground'
                            : 'text-muted-foreground',
                        )}
                      >
                        {i + 1}. {stepName(name, draft)}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
            <h3
              ref={stepHeading}
              tabIndex={-1}
              className="mb-3 text-body font-semibold outline-none"
            >
              Step {step + 1} of {routineSteps.length} ·{' '}
              {stepName(routineSteps[step] ?? routineSteps[0], draft)}
            </h3>
            {step === 0 && <BasicsStep draft={draft} setDraft={setDraft} />}
            {step === 1 && <ScheduleStep draft={draft} setDraft={setDraft} />}
            {step === 2 &&
              draft.splits.map((s, i) => (
                <SplitEditor
                  key={i}
                  split={s}
                  index={i}
                  progression={draft.progression}
                  machines={machines}
                  exerciseNames={exerciseNames}
                  onChange={(value) => changeSplit(i, value)}
                />
              ))}
            {step === 3 && draft.progression === 'auto' && (
              <>
                <Preview plan={draft} steps={steps} />
              </>
            )}
            {step === 3 && <CardioPreview splits={draft.splits} />}
            {step === 3 && draft.progression !== 'auto' && (
              <WeeklyGoals draft={draft} setDraft={setDraft} />
            )}
            {/* #105: a server check can be about an earlier step, which the step list reaches. */}
            {error && <AlertBanner className="mt-5 mb-0">{error}</AlertBanner>}
            <div className="mt-5 flex flex-wrap gap-2">
              {step > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => goTo(step - 1)}
                >
                  Previous
                </Button>
              )}
              {step < routineSteps.length - 1 ? (
                <Button type="submit">Next</Button>
              ) : (
                <Button type="submit" disabled={saving}>
                  {saving && <Spinner size="sm" aria-hidden />}
                  {saving ? 'Saving…' : 'Save routine'}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  // #647: a form with changes asks before it is thrown away.
                  guard(() => {
                    // A failed save's error belongs to the closed draft.
                    setError('');
                    if (dirty) discardStored();
                    setDraft(null);
                  });
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}
      <UnsavedChangesDialog
        {...unsaved.dialogProps}
        title="Discard this routine's unsaved changes?"
      />
      <PlanDialog
        asked={asked}
        plans={plans}
        returnFocusRef={askedFrom}
        onClose={() => setAsked(null)}
        onDone={(action, plan) => {
          // The button that asked goes away with the change.
          askedFrom.current = createButton.current;
          setDone(`Routine “${plan.name}” ${action === 'delete' ? 'deleted' : 'ended'}.`);
          if (action === 'delete') setSelected(null);
        }}
        onError={setError}
      />
      {selected && (
        <PlanView
          selected={selected}
          machines={machines}
          steps={steps}
          actions={
            <PlanActions
              // The list is refreshed after every change, so it knows where the plan stands now.
              plan={plans.find((p) => p.id === selected.id) ?? selected}
              disabled={saving || opening !== null}
              onCopy={() => {
                startDraft(copyOf(selected, machinesQuery.isSuccess ? machines : undefined));
                setCopies((n) => n + 1);
              }}
              onAsk={(action, button) => {
                askedFrom.current = button;
                setError('');
                setDone('');
                setAsked({ action, plan: selected });
              }}
            />
          }
        />
      )}
    </section>
  );
}
