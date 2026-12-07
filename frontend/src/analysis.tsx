import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';

import {
  analysisRange,
  card,
  cardContent,
  cardHeader,
  fmt,
  hint,
  legacyParts,
  parts,
  record,
  request,
  type Result,
  summary,
  value,
} from './analysis-model';
import { PartTable, Trend } from './analysis-parts';
import { ToggleChips } from './components/toggle-chips';
import { AlertBanner } from './components/ui/alert-banner';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { DateStepper, RangeSummary } from './components/ui/date-stepper';
import { EmptyState } from './components/ui/empty-state';
import { PageHeader } from './components/ui/page-header';
import { SegmentedControl } from './components/ui/segmented-control';
import { SkeletonCard } from './components/ui/skeleton';
import { Spinner } from './components/ui/spinner';
import { bodyPartLabel } from './labels';
import { plural, serviceToday } from './lib/format';
import { PreviousIcon } from './lib/icons';
import { cn } from './lib/utils';
import { RecordBoard } from './record-board';

// #102: the whole analysis page is on the common components: period controls from #224
// (DateStepper, RangeSummary), the load error from #223 (AlertBanner), cards and PR rows.
export function Analysis() {
  const [anchor, setAnchor] = useState(serviceToday());
  const [weeks, setWeeks] = useState(1);
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ exercise: string; key: string; parts: string[] } | null>(
    null,
  );
  // #125: the exercise picked from the list; null shows the list on phones.
  const [selected, setSelected] = useState<string | null>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const listButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<{ to: 'detail' } | { to: 'list'; key: string } | null>(null);
  useEffect(() => {
    // On phones the list and the detail replace each other, so focus follows the one shown:
    // the detail heading after a pick, the picked exercise's button after going back.
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target?.to === 'detail') {
      detailHeading.current?.focus();
      detailHeading.current?.scrollIntoView?.({ block: 'start' });
    } else if (target) listButtons.current.get(target.key)?.focus();
  }, [selected]);
  const { from, to } = analysisRange(anchor, weeks);
  // The range is part of the key, so an older range's late answer never replaces the latest one; the
  // previous cards stay on screen while the next range loads.
  const query = useQuery({
    queryKey: ['analysis', from, to],
    queryFn: () => request<Result>(`/analysis?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });
  const data = query.data ?? null;
  const error = query.error?.message ?? '';
  const loading = query.isFetching;
  const load = () => query.refetch();
  const saveBodyParts = useMutation({
    mutationFn: (body: { exercise: string; body_parts: string[] }) =>
      request('/exercise-body-parts', body),
    // The mapping also picks the rest of a set in the journal.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analysis'] }),
        queryClient.invalidateQueries({ queryKey: ['exercise-body-parts'] }),
      ]),
  });
  async function saveParts() {
    if (!editing || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await saveBodyParts.mutateAsync({
        exercise: editing.exercise,
        body_parts: [...legacyParts, ...parts].filter((p) => editing.parts.includes(p)),
      });
      setEditing(null);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  // #125: one exercise in detail at a time. Phones show the list first and the detail after a
  // tap; from 768px both sit side by side and the first exercise is shown until one is picked.
  const shown = data?.exercises.find((x) => x.key === selected) ?? data?.exercises[0];
  function pick(key: string | null) {
    if (key === selected) return;
    const previous = selected;
    setSelected(key);
    setEditing(null);
    // From 768px the list and the detail stay side by side, so focus stays on the list.
    const narrow = window.matchMedia('(max-width: 767px)').matches;
    focusAfter.current = !narrow
      ? null
      : key !== null
        ? { to: 'detail' }
        : previous !== null
          ? { to: 'list', key: previous }
          : null;
  }
  return (
    <section data-slot="analysis-page">
      {/* #652: the page's h1 like the other pages. */}
      <PageHeader
        className="mb-6 md:mb-9"
        title="Exercise Analysis"
        description="PRs and weekly volume by body part"
      />
      {/* #224's period controls; like the dashboard, the date wraps under the tabs on phones. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Analysis period"
          options={[1, 4, 12].map((n) => ({
            value: String(n),
            label: n === 1 ? '1 week' : `${n} weeks`,
          }))}
          value={String(weeks)}
          onValueChange={(value) => setWeeks(Number(value))}
        />
        <DateStepper label="Analysis reference date" value={anchor} onValueChange={setAnchor} />
      </div>
      <RangeSummary from={from} to={to} />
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
      {saveError && (
        <AlertBanner className="mb-5">Could not save the body parts: {saveError}</AlertBanner>
      )}
      <RecordBoard />
      {/* #173: placeholders in the shape of the two cards on the first load; a reload keeps the
          cards and shows a short status line instead. */}
      {loading && !data && (
        <div aria-busy="true" aria-label="Exercise Analysis" className="mt-4 flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading analysis…
          </p>
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}
      {loading && data && (
        <p
          role="status"
          className="mt-2 flex items-center gap-2 text-body-sm text-muted-foreground"
        >
          <Spinner size="sm" aria-hidden />
          Loading analysis…
        </p>
      )}
      {data && (
        <>
          <Card role="region" aria-label="PRs by exercise" className={card}>
            <CardHeader className={cardHeader}>
              <CardTitle asHeading="h2" className="text-body font-semibold">
                PRs by exercise{' '}
                <Badge variant="secondary" className="ml-2 align-middle">
                  {data.exercises.length}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className={cardContent}>
              {!shown ? (
                <EmptyState
                  className="my-2"
                  headingLevel="h3"
                  title="No records to analyze"
                  description="Save a workout journal to see PRs per exercise."
                />
              ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                  <ul
                    aria-label="Exercise list"
                    className={cn('flex flex-col gap-1 py-2', selected !== null && 'max-md:hidden')}
                  >
                    {data.exercises.map((x) => (
                      <li key={x.key}>
                        <button
                          type="button"
                          ref={(el) => {
                            if (el) listButtons.current.set(x.key, el);
                            else listButtons.current.delete(x.key);
                          }}
                          // The first exercise is shown on wide screens before any pick; only
                          // a picked one is announced as current.
                          aria-current={x.key === selected ? 'true' : undefined}
                          data-shown={x.key === shown.key || undefined}
                          className="flex w-full flex-col items-start gap-1 rounded-md px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 md:data-shown:bg-accent pointer-coarse:min-h-11"
                          onClick={() => pick(x.key)}
                        >
                          <span className="text-body-sm font-medium [overflow-wrap:anywhere]">
                            {x.exercise}
                          </span>
                          <span className="text-meta text-muted-foreground">{summary(x)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className={cn('min-w-0', selected === null && 'max-md:hidden')}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-2 -ml-2 md:hidden"
                      onClick={() => pick(null)}
                    >
                      <PreviousIcon aria-hidden />
                      Exercise list
                    </Button>
                    <article data-slot="exercise-pr" className="py-2" key={shown.key}>
                      <h3
                        ref={detailHeading}
                        tabIndex={-1}
                        className="text-body font-semibold [overflow-wrap:anywhere] outline-none"
                      >
                        {shown.exercise}
                      </h3>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-body-sm text-muted-foreground">
                        Body parts:{' '}
                        {
                          shown.body_parts.length
                            ? shown.body_parts.map(bodyPartLabel).join(', ')
                            : bodyPartLabel('미분류') /* korean-ok: stored key, shown as English */
                        }{' '}
                        · {plural(shown.set_count, 'set')} total
                        <Button
                          variant="link"
                          size="sm"
                          className="px-0"
                          aria-label={`Set body part for ${shown.exercise}`}
                          disabled={saving}
                          onClick={() =>
                            setEditing({
                              exercise: shown.exercise,
                              key: shown.key,
                              parts: [...shown.body_parts],
                            })
                          }
                        >
                          Set body part
                        </Button>
                      </p>
                      {editing?.key === shown.key && (
                        <div className="my-2 flex flex-wrap items-center gap-2">
                          <ToggleChips
                            label={`Body part for ${shown.exercise}`}
                            options={[
                              ...parts,
                              ...legacyParts.filter((p) => editing.parts.includes(p)),
                            ]}
                            renderOption={bodyPartLabel}
                            value={editing.parts}
                            onValueChange={(next) => setEditing({ ...editing, parts: next })}
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={saving}
                            onClick={() => void saveParts()}
                          >
                            {saving && <Spinner size="sm" aria-hidden />}
                            Save body parts
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      )}
                      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-body-sm">
                        <dt className="text-muted-foreground">Best weight</dt>
                        <dd className={value}>
                          {record(
                            shown.prs.max_weight,
                            (r) => `${fmt(r.value)}kg × ${plural(r.reps, 'rep')}`,
                            'No weight recorded',
                          )}
                        </dd>
                        <dt className="text-muted-foreground">Most reps</dt>
                        <dd className={value}>
                          {record(
                            shown.prs.max_reps,
                            (r) => `${plural(r.value, 'rep')} · ${fmt(r.weight)}kg`,
                            'No records',
                          )}
                        </dd>
                        <dt className="text-muted-foreground">Best set volume</dt>
                        <dd className={value}>
                          {record(
                            shown.prs.max_set_volume,
                            (r) =>
                              `${fmt(r.value)}kg (${fmt(r.weight)}kg × ${plural(r.reps, 'rep')})`,
                            'No weight recorded',
                          )}
                        </dd>
                        <dt className="text-muted-foreground">Measured 1RM</dt>
                        <dd className={value}>
                          {record(
                            shown.prs.actual_1rm,
                            (r) => `${fmt(r.value)}kg`,
                            'No 1-rep set recorded',
                          )}
                        </dd>
                        <dt className="text-muted-foreground">Est. 1RM (Epley)</dt>
                        <dd className={value}>
                          {record(
                            shown.prs.estimated_1rm,
                            (r) =>
                              `${fmt(r.value)}kg est. (${fmt(r.weight)}kg × ${plural(r.reps, 'rep')})`,
                            'No sets to calculate',
                          )}
                        </dd>
                      </dl>
                      {shown.unknown_base_sets > 0 && (
                        <p className={cn(hint, 'mt-2')}>
                          {plural(shown.unknown_base_sets, 'set')} on machines with unconfirmed base
                          weight {shown.unknown_base_sets === 1 ? 'is' : 'are'} excluded from the
                          1RM calculation.
                        </p>
                      )}
                      {shown.bodyweight_sets > 0 && (
                        <p className={cn(hint, 'mt-2')}>
                          {plural(shown.bodyweight_sets, 'set')} at 0kg{' '}
                          {shown.bodyweight_sets === 1 ? 'is' : 'are'} included only in rep PRs and
                          excluded from weight, volume, and 1RM.
                        </p>
                      )}
                      <Trend exercise={shown} />
                    </article>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          <Card role="region" aria-label="Weekly volume by body part" className={card}>
            <CardHeader className={cardHeader}>
              <CardTitle asHeading="h2" className="text-body font-semibold">
                Weekly volume by body part
              </CardTitle>
            </CardHeader>
            <CardContent className={cardContent}>
              {data.weeks.map((w) => {
                const done = w.parts.filter((p) => p.sets > 0);
                const empty = w.parts.filter((p) => p.sets === 0);
                return (
                  <article
                    data-slot="analysis-week"
                    className="border-b py-3 last:border-b-0"
                    key={w.week_start}
                  >
                    <h3 className="text-body-sm font-semibold">
                      {w.week_start} — {w.week_end} · Total {plural(w.sets, 'set')} ·{' '}
                      {fmt(w.volume)}kg
                    </h3>
                    {done.length > 0 && <PartTable rows={done} />}
                    {/* #125: parts without a set this week fold away. */}
                    {empty.length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer py-1 text-meta text-muted-foreground pointer-coarse:py-3">
                          Body parts with no records ({empty.length}) ·{' '}
                          {empty.map((p) => bodyPartLabel(p.body_part)).join(', ')}
                        </summary>
                        <PartTable rows={empty} />
                      </details>
                    )}
                  </article>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
