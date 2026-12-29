import React, { useEffect, useRef } from 'react';

import { type Feedback, feedbackLevels, nth } from '../../../shared/contract';
import { AutosaveIndicator } from '../components/inline-edit/autosave-indicator';
import { toastWithUndo } from '../components/toasts/toasts';
import { ToggleChips } from '../components/toggle-chips';
import { SwipeToDelete } from '../components/touch-actions/swipe-to-delete';
import { AlertBanner } from '../components/ui/alert-banner';
import { Button } from '../components/ui/button';
import { Combobox } from '../components/ui/combobox';
import { FieldError } from '../components/ui/field';
import { invalidProps } from '../components/ui/field-props';
import { Notice } from '../components/ui/notice';
import { NumberValueInput } from '../components/ui/number-input';
import { Spinner } from '../components/ui/spinner';
import { UnsavedChangesDialog } from '../components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from '../components/unsaved-changes/use-unsaved-changes';
import { SimilarNameHint } from '../exercise-names';
import { AddIcon, CloseIcon, ICON_SIZE } from '../lib/icons';
import { cn } from '../lib/utils';
import { exerciseKey, type Progress, setReference } from '../progress-data';
import { LastTime } from './last-time';
import {
  done,
  feedbackLabels,
  type Machine,
  newGroupKey,
  officialLabel,
  setField,
  setFieldName,
  setGroups,
  type SetRow,
  statusNotice,
  weightStep,
  withLastSets,
} from './model';
import { UnfinishedSetsDialog } from './unfinished-sets-dialog';
import type { WorkoutDraftState } from './use-workout-draft';

/**
 * The editor for one workout journal and its sets. #530: it opens on the page itself, not in a modal. Focus moves to
 * its heading when it opens and returns to the control that opened it when it closes.
 */
export function WorkoutEditor({
  draft,
  active,
  saving,
  machines,
  exerciseNames,
  titles,
  progress,
}: {
  draft: WorkoutDraftState;
  /** False while a page change keeps the editor mounted but hidden (#754). */
  active: boolean;
  saving: boolean;
  machines: Machine[];
  exerciseNames: readonly string[];
  /** Journal titles already used in the loaded period, offered as suggestions (#506). */
  titles: readonly string[];
  progress: Progress | null;
}) {
  const { setIssues, setEditor, saveWorkout, renameSet, markSet, saveState, saveError, issues } =
    draft;
  const storageWarning = draft.storageWarning;
  const editor = draft.editor!;
  const invalid = (key: string) => invalidProps(key, issues[key]);
  const issue = (key: string) => <FieldError name={key}>{issues[key]}</FieldError>;
  const heading = useRef<HTMLHeadingElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  // The editor as it is now, for an Undo pressed some seconds after a set was deleted. Null once this editor closes.
  const latest = useRef<typeof editor | null>(editor);
  useEffect(() => {
    latest.current = editor;
    return () => {
      latest.current = null;
    };
  }, [editor]);
  /** #584: removes set `i` at once; Undo puts it back at the same place while the editor is still open. */
  const removeSet = (i: number) => {
    const sets = editor.sets ?? [];
    const removed = sets[i];
    if (!removed || sets.length <= 1) return;
    setEditor({ ...editor, sets: sets.filter((_, j) => j !== i) });
    toastWithUndo({
      message: `Set ${i + 1} deleted`,
      onUndo: () => {
        const current = latest.current;
        if (!current) return;
        const now = current.sets ?? [];
        const at = Math.min(i, now.length);
        setEditor({ ...current, sets: [...now.slice(0, at), removed, ...now.slice(at)] });
      },
    });
  };
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement;
    heading.current?.focus();
    return () => {
      // A new record leaves a local draft, which disables "Log workout"; focus then goes to the page content.
      const usable =
        opener instanceof HTMLElement && opener.isConnected && !opener.matches(':disabled');
      if (usable) opener.focus();
      else {
        const main = document.querySelector<HTMLElement>('main');
        main?.setAttribute('tabindex', '-1');
        main?.focus();
      }
    };
  }, [active]);
  // #733: after a refused save the first wrong field gets focus, which also scrolls to it.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(issues).length)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [issues]);
  const title = editor.id ? 'Edit workout journal' : 'New workout record';
  // #585: closing with changes asks first; the local draft is what "Discard" deletes. Route links do not need a guard:
  // a page change parks the editor with its input (#754).
  const unsaved = useUnsavedChanges({ dirty: draft.dirty });
  const close = () => {
    setIssues({});
    setEditor(null);
  };
  const discard = () => {
    setIssues({});
    draft.discardEditor();
  };
  // #754: closes the editor and leaves the draft to the recovery card.
  const closeKeepingDraft = () => {
    unsaved.dialogProps.onKeepEditing();
    close();
  };
  // Escape closes the editor, except while a save runs. A field that uses Escape itself (an open name list)
  // stops the event first.
  const requestClose = () => unsaved.guard(draft.dirty ? discard : close);
  const escape = useRef<(e: KeyboardEvent) => void>(() => {});
  escape.current = (e) => {
    // While a question is open, Escape belongs to it (it keeps editing).
    const asking = unsaved.dialogProps.open || draft.askUnfinished;
    if (active && e.key === 'Escape' && !e.defaultPrevented && !saving && !asking) requestClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => escape.current(e);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    // The "modal" class only carries the form field styles in style.css; this is a page section, not a dialog.
    <section
      aria-labelledby="workout-editor-title"
      data-slot="workout-editor"
      className="modal mb-6"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2
          id="workout-editor-title"
          ref={heading}
          tabIndex={-1}
          className="text-title font-semibold outline-none"
        >
          {title}
        </h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={requestClose}>
          <CloseIcon className={ICON_SIZE.inline} />
        </Button>
      </div>
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          void saveWorkout();
        }}
      >
        {/* #173: a spinner beside the status line while the save request is in flight. The
                wrapper stays mounted so the role="status" line is not replaced and still announces
                each change. */}
        <div className={cn('flex items-center gap-2', (saving || saveState) && 'mb-3')}>
          {saving && <Spinner size="sm" aria-hidden className="text-muted-foreground" />}
          <Notice notice={statusNotice(saveState)} />
        </div>
        {storageWarning && <AlertBanner className="mb-3">{storageWarning}</AlertBanner>}
        {saveError && (
          <AlertBanner
            className="mb-3"
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                // The question about unfinished sets was answered before the first try.
                onClick={() => void saveWorkout('as-is')}
              >
                Retry save
              </Button>
            }
          >
            {saveError}
          </AlertBanner>
        )}
        <fieldset disabled={saving} className="workout-fields">
          <div className="form-grid">
            <label>
              Workout date
              <input
                type="date"
                required
                value={editor.date}
                onChange={(e) => setEditor({ ...editor, date: e.target.value })}
                {...invalid('date')}
              />
            </label>
            {issue('date')}
            <label htmlFor="journal-title">
              Journal title
              {/* #506: earlier titles are offered; a new title can still be typed. */}
              <Combobox
                id="journal-title"
                className="md:pointer-coarse:text-body"
                required
                maxLength={120}
                value={editor.title ?? ''}
                options={titles}
                listLabel="Previously used titles"
                onValueChange={(title) => setEditor({ ...editor, title })}
                {...invalid('title')}
              />
            </label>
            {issue('title')}
          </div>
          <div className="mb-4 flex flex-col items-start gap-2 text-caption text-muted-foreground">
            <span>Effort feedback (optional)</span>
            <ToggleChips
              type="single"
              label="Effort feedback"
              options={feedbackLevels}
              renderOption={(level) => feedbackLabels[level as Feedback]}
              value={editor.feedback ?? null}
              // A new press replaces the old level; pressing it again clears it to not recorded.
              onValueChange={(next) => setEditor({ ...editor, feedback: next as Feedback | null })}
            />
          </div>
          {issue('feedback')}
          {issue('sets')}
          <p className="form-hint">
            Completed {editor.sets?.filter(done).length ?? 0} / {editor.sets?.length ?? 0} sets
          </p>
          {setGroups(editor.sets ?? []).map((group) => {
            const first = nth(group.indexes, 0);
            const head = nth(editor.sets ?? [], first);
            const lastIndex = group.indexes.at(-1)!;
            const doneCount = group.indexes.filter((i) => done(nth(editor.sets ?? [], i))).length;
            // The group's machine and name apply to every set in it.
            const patchGroup = (patch: Partial<SetRow>) =>
              setEditor({
                ...editor,
                sets: editor.sets!.map((x, j) =>
                  group.indexes.includes(j) ? { ...x, ...patch } : x,
                ),
              });
            return (
              <div
                data-slot="exercise-group"
                role="group"
                aria-label={head.exercise || 'Unnamed exercise'}
                className="mb-4 rounded-lg border border-border bg-muted/30 p-3"
                key={group.key}
              >
                {/* #531: the exercise name and machine are entered once; its sets share them. */}
                <div className="mb-3 grid gap-x-3 gap-y-2.5 md:grid-cols-2">
                  {/* The hint stays in the name's grid cell so Machine keeps its place beside it. */}
                  <div>
                    <label htmlFor={`set-${first}-exercise`} className={setField}>
                      <span className={setFieldName}>Exercise name</span>
                      {/* #124: suggestions from earlier journals, goals, routines and machines. */}
                      <Combobox
                        id={`set-${first}-exercise`}
                        className="md:pointer-coarse:text-body"
                        required
                        value={head.exercise}
                        options={exerciseNames}
                        listLabel="Previously used names"
                        onValueChange={(exercise) => renameSet(first, exercise)}
                        {...invalid(`sets.${first}.exercise`)}
                      />
                    </label>
                    {issue(`sets.${first}.exercise`)}
                    <SimilarNameHint
                      value={head.exercise}
                      names={exerciseNames}
                      onReplace={(exercise) => renameSet(first, exercise)}
                    />
                  </div>
                  <label className={setField}>
                    <span className={setFieldName}>Machine</span>
                    <select
                      className="h-9 px-2 py-0 text-body-sm pointer-coarse:text-body"
                      value={head.machine_id ?? ''}
                      onChange={(e) => {
                        const m = machines.find((m) => m.id === Number(e.target.value));
                        patchGroup({
                          machine_id: m?.id ?? null,
                          exercise: head.exercise || m?.name || '',
                        });
                      }}
                    >
                      <option value="">Free workout</option>
                      {machines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brand} · {m.name} (base weight{' '}
                          {m.base_weight === null ? 'unconfirmed' : `${m.base_weight} kg`})
                          {m.official_status
                            ? ` · Official reference ${officialLabel({
                                status: m.official_status,
                                raw_value: m.official_raw_value,
                                raw_unit: m.official_raw_unit,
                                weight_kg: m.official_weight_kg,
                                basis: m.official_basis,
                              })}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {setReference(progress, head.exercise) && (
                    <p className="m-0 text-meta text-muted-foreground md:col-span-2">
                      {setReference(progress, head.exercise)}
                    </p>
                  )}
                  <LastTime
                    exercise={head.exercise}
                    date={editor.date ?? ''}
                    workoutId={editor.id}
                    fallback={
                      editor.id ? undefined : progress?.previous?.[exerciseKey(head.exercise)]
                    }
                    doneCount={doneCount}
                    onUse={(last) =>
                      setEditor({
                        ...editor,
                        sets: withLastSets(
                          editor.sets ?? [],
                          group.indexes,
                          last,
                          new Set(machines.map((m) => m.id)),
                        ),
                      })
                    }
                  />
                </div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-meta text-muted-foreground">
                    Completed {doneCount} / {group.indexes.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Mark all ${head.exercise || 'exercise'} sets done`}
                    disabled={doneCount === group.indexes.length}
                    onClick={() => draft.markSetsDone(group.indexes)}
                  >
                    Mark all done
                  </Button>
                </div>
                {group.indexes.map((i) => {
                  const s = nth(editor.sets ?? [], i);
                  // The gap under a swipeable card belongs to its wrapper, so the hidden Delete button never shows in it.
                  const swipeable = (editor.sets?.length ?? 0) > 1;
                  const setLabel = `Set ${i + 1}${head.exercise ? `, ${head.exercise}` : ''}`;
                  const row = (
                    // #105: one card per set; weight and reps take − / + presses and a number
                    // keypad, and the completion button spans the card for a one-handed tap.
                    <div
                      data-slot="set-row"
                      // #738: the fields repeat the same names in every set, so the card says which set they are in.
                      role="group"
                      aria-label={setLabel}
                      className={cn(
                        'grid gap-x-3 gap-y-2.5 rounded-lg border border-border bg-card p-3 md:grid-cols-2',
                        !swipeable && 'mb-3',
                        done(s) && 'border-primary/60',
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 md:col-span-2">
                        <span
                          className={cn(
                            'text-meta text-muted-foreground',
                            done(s) && 'font-bold text-foreground',
                          )}
                        >
                          Set {i + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            disabled={editor.sets!.length === 1}
                            aria-label={`Delete set ${i + 1}`}
                            onClick={() => removeSet(i)}
                          >
                            <CloseIcon className={ICON_SIZE.inline} />
                          </Button>
                        </div>
                      </div>
                      {/* Stacked on phones: two − / + fields side by side leave no room for the digits.
                      #268: there each label sits beside its field rather than above it. */}
                      <div className="grid gap-3 min-[480px]:grid-cols-2 md:col-span-2">
                        <div className="flex min-w-0 items-center gap-2 min-[480px]:flex-col min-[480px]:items-stretch">
                          <label
                            htmlFor={`set-${i}-weight`}
                            className={cn('mb-0 text-meta', setFieldName)}
                          >
                            Total weight kg
                          </label>
                          <NumberValueInput
                            id={`set-${i}-weight`}
                            label="Total weight kg"
                            className="min-w-0 max-[480px]:flex-1 md:pointer-coarse:[&_input]:text-body"
                            step={weightStep}
                            // A whole-number step would pick the digits-only keypad; 0.25 kg still needs a point.
                            inputMode="decimal"
                            min={0}
                            max={99999}
                            required
                            allowEmpty
                            value={s.weight}
                            onValueChange={(weight) => {
                              const sets = [...editor.sets!];
                              sets[i] = { ...s, weight };
                              setEditor({ ...editor, sets });
                            }}
                            {...invalid(`sets.${i}.weight`)}
                          />
                        </div>
                        <div className="flex min-w-0 items-center gap-2 min-[480px]:flex-col min-[480px]:items-stretch">
                          <label
                            htmlFor={`set-${i}-reps`}
                            className={cn('mb-0 text-meta', setFieldName)}
                          >
                            Reps
                          </label>
                          <NumberValueInput
                            id={`set-${i}-reps`}
                            label="Reps"
                            className="min-w-0 max-[480px]:flex-1 md:pointer-coarse:[&_input]:text-body"
                            min={1}
                            max={1000}
                            required
                            allowEmpty
                            value={s.reps}
                            onValueChange={(reps) => {
                              const sets = [...editor.sets!];
                              sets[i] = { ...s, reps };
                              setEditor({ ...editor, sets });
                            }}
                            {...invalid(`sets.${i}.reps`)}
                          />
                        </div>
                      </div>
                      {(['weight', 'reps', 'rpe'] as const).map((field) => (
                        <React.Fragment key={field}>{issue(`sets.${i}.${field}`)}</React.Fragment>
                      ))}
                      {/* #532: new sets have no memo of their own; a memo saved on an older set stays visible
                          and is kept when the workout is saved. */}
                      {s.notes && (
                        <p className="m-0 text-meta text-muted-foreground md:col-span-2">
                          Earlier set memo: {s.notes}
                        </p>
                      )}
                      <Button
                        type="button"
                        size="lg"
                        variant={done(s) ? 'default' : 'outline'}
                        className="h-auto min-h-12 w-full py-2 text-body whitespace-normal md:col-span-2"
                        aria-pressed={done(s)}
                        aria-label={`Set ${i + 1} done`}
                        onClick={() => markSet(i, !done(s))}
                      >
                        {done(s) ? 'Done · tap again to cancel' : 'Done'}
                      </Button>
                    </div>
                  );
                  // #584: swipe left (or Tab to the hidden button) deletes the set and offers Undo. The last
                  // set stays, so a lone set is a plain card.
                  return swipeable ? (
                    <SwipeToDelete
                      key={s._key ?? i}
                      // Not the name of the card's own delete button.
                      itemLabel={`${setLabel} (swiped)`}
                      className="mb-3 rounded-lg"
                      onDelete={() => removeSet(i)}
                    >
                      {row}
                    </SwipeToDelete>
                  ) : (
                    <React.Fragment key={s._key ?? i}>{row}</React.Fragment>
                  );
                })}
                <button
                  type="button"
                  className="subtle-button"
                  disabled={editor.sets!.length >= 200}
                  onClick={() => {
                    // The next set of this exercise is planned until it is marked completed; it follows the group.
                    const sets = [...editor.sets!];
                    sets.splice(lastIndex + 1, 0, {
                      ...nth(editor.sets ?? [], lastIndex),
                      completed: false,
                      rpe: null,
                      // The memo belongs to the whole workout, so a new set does not copy an older set's memo.
                      notes: '',
                    });
                    setEditor({ ...editor, sets });
                  }}
                >
                  <AddIcon className={ICON_SIZE.inline} />
                  Add set
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="subtle-button"
            disabled={editor.sets!.length >= 200}
            onClick={() =>
              setEditor({
                ...editor,
                sets: [
                  ...editor.sets!,
                  {
                    exercise: '',
                    machine_id: null,
                    weight: 0,
                    reps: 10,
                    notes: '',
                    completed: false,
                    rpe: null,
                    _group: newGroupKey(),
                  },
                ],
              })
            }
          >
            <AddIcon className={ICON_SIZE.inline} />
            Add another exercise
          </button>
          {/* #532: the one memo for the day, next to the save action. */}
          <label>
            Workout memo
            <textarea
              maxLength={4000}
              value={editor.notes}
              onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
            />
          </label>
          <div
            data-slot="editor-footer"
            className="sticky bottom-0 z-10 border-t bg-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:bottom-[calc(env(safe-area-inset-bottom)+3.5rem+1px)] max-md:pb-3"
          >
            {/* #733: the full message is at the top of the form, out of sight from here. The status line and the alert
                there announce it, so this copy has no role. */}
            {draft.failure && (
              <p
                data-slot="save-failure"
                className="mb-2 text-caption font-semibold text-destructive"
              >
                {draft.failure}
              </p>
            )}
            {/* #585: whether the input is kept as a draft in this browser while the person types. */}
            <div className="mb-2 flex items-center gap-2 text-caption text-muted-foreground">
              <span>Draft on this device</span>
              <AutosaveIndicator
                status={saving || saveError ? 'idle' : draft.draftStatus}
                onRetry={draft.retryDraft}
              />
            </div>
            <Button ref={saveButton} type="submit" className="w-full" disabled={saving}>
              {saving && <Spinner size="sm" aria-hidden />}
              {saving ? 'Saving…' : 'Save record'}
            </Button>
          </div>
        </fieldset>
      </form>
      <UnfinishedSetsDialog
        open={active && draft.askUnfinished}
        count={editor.sets?.filter((s) => !done(s)).length ?? 0}
        onCancel={() => draft.setAskUnfinished(false)}
        onAnswer={(answer) => void saveWorkout(answer)}
        returnFocusRef={saveButton}
      />
      <UnsavedChangesDialog
        {...unsaved.dialogProps}
        open={active && unsaved.dialogProps.open}
        title="Close with unsaved changes?"
        saveLabel="Close and keep draft"
        onSave={closeKeepingDraft}
      />
    </section>
  );
}
