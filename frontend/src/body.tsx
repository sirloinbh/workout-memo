import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import React, { type MouseEvent, useEffect, useRef, useState } from 'react';

import { fieldLabel, formHint as hint, touchText } from './components/form-styles';
import { List, ListItem } from './components/list';
import { Modal, ModalFooter } from './components/modal';
import { AlertBanner } from './components/ui/alert-banner';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardHeader, CardTitle } from './components/ui/card';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Spinner } from './components/ui/spinner';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { useConfirmDelete } from './components/use-confirm-delete';
import { InbodyImport } from './inbody-import';
import { requestJson } from './lib/api';
import { serviceToday } from './lib/format';
import { AddIcon } from './lib/icons';
import { useReturnFocus } from './lib/use-return-focus';
import { cn } from './lib/utils';
import { RangeLineChart } from './range-line-chart';

export type BodyRecord = {
  id: number;
  date: string;
  body_weight_kg: number | null;
  body_fat_percent: number | null;
  skeletal_muscle_kg: number | null;
};
type MetricKey = 'body_weight_kg' | 'body_fat_percent' | 'skeletal_muscle_kg';
type Draft = { id?: number; date: string } & Record<MetricKey, string>;
type WorkoutLike = {
  date: string;
  sets: { weight: number | string | undefined; reps: number | undefined; completed?: boolean }[];
};

// Units match the API: kg and %, stored with at most two decimals.
const metrics: { key: MetricKey; label: string; unit: string; min: string; max: string }[] = [
  { key: 'body_weight_kg', label: 'Weight', unit: 'kg', min: '0.01', max: '999.99' },
  { key: 'body_fat_percent', label: 'Body fat', unit: '%', min: '0', max: '100' },
  {
    key: 'skeletal_muscle_kg',
    label: 'Skeletal muscle mass',
    unit: 'kg',
    min: '0.01',
    max: '999.99',
  },
];
const fmt = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);

const request = <T,>(path: string, method = 'GET', body?: unknown) =>
  requestJson<T>('/api/body-measurements' + path, { method, body, timeoutMs: 15000 });

export function BodyMeasurements({
  from,
  to,
  workouts,
  controls,
}: {
  from: string;
  to: string;
  workouts: WorkoutLike[];
  controls: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  // The period is part of the key, so only the newest period's answer is shown; the old list stays on
  // screen while the next one loads.
  const query = useQuery({
    queryKey: ['body-measurements', from, to],
    queryFn: () => request<BodyRecord[]>(`?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });
  const rows = query.data ?? [];
  const loading = query.isFetching;
  const [actionError, setError] = useState('');
  // A later successful load clears an earlier failed delete.
  useEffect(() => setError(''), [query.dataUpdatedAt]);
  const error = actionError || (query.error?.message ?? '');
  const [draft, setDraft] = useState<Draft | null>(null);
  // What the open form started with; it is unsaved while it differs (#739).
  const [initial, setInitial] = useState<Draft | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [importing, setImporting] = useState(false);
  // #737: focus goes back to the button that opened the form, or to Add when its row is gone.
  const addButton = useRef<HTMLButtonElement>(null);
  const { remember, returnFocus } = useReturnFocus(addButton);
  const unsaved = useUnsavedChanges({
    dirty: !!draft && JSON.stringify(draft) !== JSON.stringify(initial),
  });
  const closeForm = () => {
    setDraft(null);
    returnFocus();
  };
  const leave = () => {
    if (!saving) unsaved.guard(closeForm);
  };
  const load = () => queryClient.invalidateQueries({ queryKey: ['body-measurements'] });
  const write = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: unknown }) =>
      request(path, method, body),
    onSuccess: load,
  });

  async function save() {
    if (!draft || saving) return;
    const body: Record<string, unknown> = { date: draft.date };
    for (const m of metrics) {
      const raw = draft[m.key].trim();
      const value = raw === '' ? null : Number(raw);
      if (value !== null && !Number.isFinite(value)) {
        setFormError(`Enter ${m.label.toLowerCase()} as a number`);
        return;
      }
      body[m.key] = value;
    }
    if (metrics.every((m) => body[m.key] === null)) {
      setFormError('Enter at least one of weight, body fat, or skeletal muscle mass');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await write.mutateAsync({
        path: draft.id ? '/' + draft.id : '',
        method: draft.id ? 'PUT' : 'POST',
        body,
      });
      closeForm();
      setStatus('Body record saved');
    } catch (e) {
      // Keep the input so the user can change the date or edit the existing record.
      setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function remove(row: BodyRecord) {
    if (saving) return;
    setSaving(true);
    try {
      await write.mutateAsync({ path: '/' + row.id, method: 'DELETE' });
      setStatus('Body record deleted');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const deleting = useConfirmDelete<BodyRecord>({
    title: (row) => `Delete the body record for ${row.date.slice(0, 10)}?`,
    onConfirm: remove,
  });
  const volumeByDate = new Map<string, number>();
  for (const w of workouts) {
    const date = w.date.slice(0, 10);
    // Planned (not completed) sets are not performance (#31); missing means completed.
    const volume = w.sets
      .filter((s) => s.completed !== false)
      .reduce((n, s) => n + Number(s.weight) * (s.reps ?? 0), 0);
    volumeByDate.set(date, (volumeByDate.get(date) ?? 0) + volume);
  }
  // #123: a metric without any value in the period gets one line instead of an empty chart.
  const charted = metrics.filter((m) => rows.some((row) => row[m.key] !== null));
  const missing = metrics.filter((m) => !charted.includes(m));
  const edit = (event: MouseEvent<HTMLElement>, row?: BodyRecord) => {
    remember(event);
    setFormError('');
    setStatus('');
    const next: Draft = row
      ? {
          id: row.id,
          date: row.date.slice(0, 10),
          ...(Object.fromEntries(
            metrics.map((m) => [m.key, row[m.key] === null ? '' : String(row[m.key])]),
          ) as Record<MetricKey, string>),
        }
      : {
          date: serviceToday() >= from && serviceToday() <= to ? serviceToday() : to,
          body_weight_kg: '',
          body_fat_percent: '',
          skeletal_muscle_kg: '',
        };
    setInitial(next);
    setDraft(next);
  };
  return (
    <section>
      <PageHeader
        className="mb-6 md:mb-9"
        title="Body records"
        actions={
          <>
            <Button
              variant="secondary"
              aria-expanded={importing}
              onClick={() => setImporting(!importing)}
            >
              Import InBody
            </Button>
            <Button ref={addButton} disabled={saving} onClick={(e) => edit(e)}>
              <AddIcon aria-hidden />
              Add body record
            </Button>
          </>
        }
      />
      {controls}
      {error && (
        <AlertBanner
          className="mt-4 mb-5"
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              Reconnect
            </Button>
          }
        >
          {error}
        </AlertBanner>
      )}
      <Notice className="mt-4" notice={status ? { kind: 'status', text: status } : undefined} />
      {importing && (
        <InbodyImport save={(body) => request('', 'POST', body)} done={() => void load()} />
      )}
      {draft && (
        <Modal title={draft.id ? 'Edit body record' : 'New body record'} close={leave}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset
              disabled={saving}
              className="m-0 grid min-w-0 grid-cols-2 gap-x-3 border-0 p-0 md:gap-x-5 pointer-coarse:max-[480px]:grid-cols-1"
            >
              <Label className={fieldLabel}>
                Measurement date
                <Input
                  className={touchText}
                  type="date"
                  required
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </Label>
              {metrics.map((m) => (
                <Label key={m.key} className={fieldLabel}>
                  {m.label} {m.unit}
                  <Input
                    className={touchText}
                    type="number"
                    inputMode="decimal"
                    min={m.min}
                    max={m.max}
                    step="0.01"
                    value={draft[m.key]}
                    onChange={(e) => setDraft({ ...draft, [m.key]: e.target.value })}
                  />
                </Label>
              ))}
            </fieldset>
            {formError && <AlertBanner className="mt-2 mb-5">{formError}</AlertBanner>}
            <ModalFooter>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Spinner size="sm" aria-hidden />}
                  {saving ? 'Saving…' : 'Save body record'}
                </Button>
                <Button type="button" variant="ghost" disabled={saving} onClick={leave}>
                  Cancel
                </Button>
              </div>
            </ModalFooter>
          </form>
          <UnsavedChangesDialog {...unsaved.dialogProps} />
        </Modal>
      )}
      {charted.length > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {charted.map((m) => (
            <Trend key={m.key} metric={m} rows={rows} />
          ))}
        </div>
      )}
      {/* A failed load has no rows to judge, so it must not claim the values are missing. */}
      {!loading && !error && missing.length > 0 && (
        <p className={cn(hint, 'mt-4')}>
          Metrics with no values in this period: {missing.map((m) => m.label).join(' · ')}
        </p>
      )}
      <Card className="gap-0 py-0 shadow-none">
        <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
          <CardTitle asHeading="h2" className="flex items-center gap-2 text-body font-semibold">
            Body records <Badge variant="secondary">{rows.length}</Badge>
          </CardTitle>
        </CardHeader>
        {/* #173: a reload keeps the list on screen; the status line is for screen readers. */}
        {loading && rows.length > 0 && (
          <p role="status" className="sr-only">
            Loading records…
          </p>
        )}
        {loading && rows.length === 0 ? (
          // #173: row placeholders while the list first loads; the hidden line keeps the status.
          <div aria-busy="true" aria-label="Body record list" className="px-6 py-6">
            <p role="status" className="sr-only">
              Loading records…
            </p>
            <SkeletonList />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            className="m-4 md:m-6"
            headingLevel="h3"
            icon={<Scale />}
            title="No body records in the selected period"
          />
        ) : (
          <List aria-label="Body records" className="px-4 py-1 md:px-6 md:py-3">
            {[...rows].reverse().map((row) => {
              const date = row.date.slice(0, 10);
              const volume = volumeByDate.get(date);
              return (
                <ListItem key={row.id} className="flex-wrap gap-3 py-4 md:flex-nowrap md:gap-4">
                  <div className="min-w-0 flex-1 basis-full [overflow-wrap:anywhere] md:basis-auto">
                    <h3 className="text-body-sm font-semibold">{date}</h3>
                    <p className="mt-1 text-meta text-muted-foreground">
                      {metrics
                        .map(
                          (m) =>
                            `${m.label} ${row[m.key] === null ? 'Not entered' : fmt(row[m.key]!) + ' ' + m.unit}`,
                        )
                        .join(' · ')}
                    </p>
                    <p className="mt-1 text-meta text-muted-foreground">
                      {volume === undefined
                        ? 'No workout records on the same day'
                        : `Same-day workout volume ${fmt(volume)} kg`}
                    </p>
                  </div>
                  <div className="flex gap-1 max-md:ml-auto">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      aria-label={`Edit body record ${date}`}
                      onClick={(e) => edit(e, row)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      aria-label={`Delete body record ${date}`}
                      onClick={(e) => deleting.ask(row, e.currentTarget)}
                    >
                      Delete
                    </Button>
                  </div>
                </ListItem>
              );
            })}
          </List>
        )}
      </Card>
      {deleting.dialog}
    </section>
  );
}

// "3/4" for "2024-03-04": the chart's x labels are one row of nowrap text, so full dates would widen it past a phone.
const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

// Drawn only for a metric with at least one value in the period (#123). The shared line chart (#588) shows a
// tooltip with the date and value and keeps the same values as a table for screen readers. Every record is a
// point on the axis; a record without this metric is a gap that breaks the line, never a 0.
function Trend({ metric, rows }: { metric: (typeof metrics)[number]; rows: BodyRecord[] }) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const data = sorted.map((row) => ({ label: shortDate(row.date), value: row[metric.key] }));
  const values = data.flatMap((p) => (p.value === null ? [] : [p.value]));
  const low = Math.min(...values),
    high = Math.max(...values);
  // A flat series still gets a visible axis; otherwise the line sits 10% inside the extremes.
  const pad = low === high ? 1 : (high - low) * 0.1;
  const change = values.length > 1 ? (values.at(-1) ?? 0) - (values[0] ?? 0) : null;
  return (
    <div
      data-slot="body-trend"
      className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <p className="text-right text-meta text-muted-foreground">
        {change === null
          ? `${fmt(values[0] ?? 0)} ${metric.unit}`
          : `${change > 0 ? '+' : ''}${fmt(change)} ${metric.unit} vs first record`}
      </p>
      <RangeLineChart
        title={`${metric.label} (${metric.unit})`}
        valueLabel={metric.unit}
        data={data}
        min={Math.floor(low - pad)}
        max={Math.ceil(high + pad)}
        format={fmt}
      />
    </div>
  );
}
