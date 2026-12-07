import { type FormEvent, useState } from 'react';

import {
  type CardioGoalInput,
  cardioGoalSchema,
  type CardioGoalType,
  type CardioKind,
  cardioKinds,
  fieldErrors,
} from '../../../shared/contract';
import { cardioKindLabels, kmToMetres, metresToKm, optionalNumber } from '../cardio/format';
import { fieldLabel, selectField, touchText } from '../components/form-styles';
import { AlertBanner } from '../components/ui/alert-banner';
import { Button } from '../components/ui/button';
import { FieldError } from '../components/ui/field';
import { invalidProps } from '../components/ui/field-props';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import { serviceToday } from '../lib/format';
import { type GoalShape, isRecord, typeLabels } from './model';

type Draft = {
  goal_type: CardioGoalType;
  kind: CardioKind | '';
  period: 'week' | 'month';
  distance: string;
  minutes: string;
  seconds: string;
  count: string;
  start_date: string;
  deadline: string;
};
// Empty stays null so the schema says which target is missing; other text becomes NaN.
const num = optionalNumber;
// Swimming distance is typed in metres, every other kind (and every kind together) in km, as in
// the cardio session form (#252, 2026-11-08 decision); the goal always stores km.
const distanceUnit = (kind: CardioKind | '') => (kind === 'swimming' ? 'm' : 'km');
// Switching between swimming and another kind keeps the same distance: "5" km ↔ "5000" m.
function convertDistance(text: string, from: CardioKind | '', to: CardioKind | '') {
  if (distanceUnit(from) === distanceUnit(to)) return text;
  const value = optionalNumber(text);
  if (value === null || Number.isNaN(value)) return text;
  return String(distanceUnit(to) === 'm' ? kmToMetres(value) : metresToKm(value));
}

// The typed distance in km: metres for swimming are divided by 1000; unreadable text stays NaN.
const distanceKm = (d: Draft) => {
  const value = num(d.distance);
  return value !== null && !Number.isNaN(value) && distanceUnit(d.kind) === 'm'
    ? metresToKm(value)
    : value;
};
// A suggested goal (#251) as the form's text fields; swimming distance in metres.
function draftFrom(goal: GoalShape): Draft {
  const sec = goal.target_duration_sec;
  const km = goal.target_distance_km;
  return {
    goal_type: goal.goal_type,
    kind: goal.kind ?? '',
    period: goal.period ?? 'week',
    distance: km === null ? '' : String(goal.kind === 'swimming' ? kmToMetres(km) : km),
    minutes: sec === null ? '' : String(Math.floor(sec / 60)),
    seconds: sec === null ? '' : String(sec % 60),
    count: goal.target_count === null ? '' : String(goal.target_count),
    start_date: goal.start_date,
    deadline: goal.deadline,
  };
}
/** The draft as the API body: only the fields of the chosen goal type are filled. */
function draftToGoal(d: Draft): CardioGoalInput {
  const record = isRecord(d.goal_type);
  const usesDistance = ['distance', 'record_time', 'longest_distance'].includes(d.goal_type);
  const usesTime = d.goal_type === 'duration' || d.goal_type === 'record_time';
  const min = num(d.minutes);
  const sec = num(d.seconds);
  const duration = min === null && sec === null ? null : (min ?? 0) * 60 + (sec ?? 0);
  return {
    goal_type: d.goal_type,
    kind: d.kind === '' ? null : d.kind,
    period: record ? null : d.period,
    target_distance_km: usesDistance ? distanceKm(d) : null,
    target_duration_sec: usesTime ? duration : null,
    target_count: d.goal_type === 'count' ? num(d.count) : null,
    start_date: d.start_date,
    deadline: d.deadline,
  };
}

export function CardioGoalForm({
  deadline,
  initial,
  saving,
  onSave,
}: {
  deadline: string;
  initial: GoalShape | null;
  saving: boolean;
  onSave: (goal: CardioGoalInput) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    initial
      ? draftFrom(initial)
      : {
          goal_type: 'distance',
          kind: '',
          period: 'week',
          distance: '',
          minutes: '',
          seconds: '',
          count: '',
          start_date: serviceToday(),
          deadline,
        },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const record = isRecord(draft.goal_type);
  const field = (name: string) => invalidProps(name, errors[name]);
  const message = (name: string) => <FieldError name={name}>{errors[name]}</FieldError>;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = cardioGoalSchema.safeParse(draftToGoal(draft));
    const found = parsed.success ? {} : fieldErrors(parsed.error);
    // Minutes and seconds are two fields; check them before they become one number of seconds.
    const usesTime = draft.goal_type === 'duration' || draft.goal_type === 'record_time';
    const whole = (text: string, max: number) =>
      text.trim() === '' || (/^\d+$/.test(text.trim()) && Number(text.trim()) <= max);
    if (usesTime && !(whole(draft.minutes, 44640) && whole(draft.seconds, 59)))
      found['target_duration_sec'] =
        'Enter minutes (whole number, 0 or more) and seconds (whole number, 0–59)';
    // Metres must be whole (the schema keeps 1 m precision) and the message speaks in metres.
    const metres = num(draft.distance);
    const usesDistance = draft.goal_type !== 'duration' && draft.goal_type !== 'count';
    if (
      usesDistance &&
      distanceUnit(draft.kind) === 'm' &&
      metres !== null &&
      !Number.isNaN(metres) &&
      (!Number.isInteger(metres) || metres <= 0 || metres > 10_000_000)
    )
      found['target_distance_km'] =
        'Enter a swimming goal distance as a whole number from 1 to 10,000,000 m';
    if (!parsed.success || Object.keys(found).length) {
      setErrors(found);
      return;
    }
    setErrors({});
    setFailure('');
    try {
      await onSave(parsed.data);
    } catch (e) {
      setFailure(`Could not save the cardio goal: ${(e as Error).message}`);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      {failure && <AlertBanner className="mb-5">{failure}</AlertBanner>}
      <div className="grid grid-cols-2 gap-x-3 md:gap-x-5 pointer-coarse:max-[480px]:grid-cols-1">
        <Label className={fieldLabel}>
          Goal type
          <select
            className={selectField}
            value={draft.goal_type}
            onChange={(e) => {
              // Messages of fields the new type hides would linger until the next submit.
              setErrors({});
              set({ goal_type: e.target.value as CardioGoalType });
            }}
          >
            {Object.entries(typeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Label>
        <Label className={fieldLabel}>
          Workout type
          <select
            className={selectField}
            value={draft.kind}
            onChange={(e) => {
              const kind = e.target.value as CardioKind | '';
              set({ kind, distance: convertDistance(draft.distance, draft.kind, kind) });
            }}
            {...field('kind')}
          >
            {!record && <option value="">All cardio</option>}
            {record && draft.kind === '' && <option value="">Choose</option>}
            {cardioKinds.map((k) => (
              <option key={k} value={k}>
                {cardioKindLabels[k]}
              </option>
            ))}
          </select>
        </Label>
        {!record && (
          <Label className={fieldLabel}>
            Period unit
            <select
              className={selectField}
              value={draft.period}
              onChange={(e) => set({ period: e.target.value as 'week' | 'month' })}
              {...field('period')}
            >
              <option value="week">Weekly (Mon–Sun)</option>
              <option value="month">Monthly</option>
            </select>
          </Label>
        )}
        {draft.goal_type !== 'duration' && draft.goal_type !== 'count' && (
          <Label className={fieldLabel}>
            Goal distance ({distanceUnit(draft.kind)})
            <Input
              className={touchText}
              inputMode="decimal"
              value={draft.distance}
              onChange={(e) => set({ distance: e.target.value })}
              {...field('target_distance_km')}
            />
          </Label>
        )}
        {(draft.goal_type === 'duration' || draft.goal_type === 'record_time') && (
          <>
            <Label className={fieldLabel}>
              Goal time (min)
              <Input
                className={touchText}
                inputMode="numeric"
                value={draft.minutes}
                onChange={(e) => set({ minutes: e.target.value })}
                {...field('target_duration_sec')}
              />
            </Label>
            <Label className={fieldLabel}>
              Goal time (sec)
              <Input
                className={touchText}
                inputMode="numeric"
                value={draft.seconds}
                onChange={(e) => set({ seconds: e.target.value })}
                {...field('target_duration_sec')}
              />
            </Label>
          </>
        )}
        {draft.goal_type === 'count' && (
          <Label className={fieldLabel}>
            Goal sessions
            <Input
              className={touchText}
              inputMode="numeric"
              value={draft.count}
              onChange={(e) => set({ count: e.target.value })}
              {...field('target_count')}
            />
          </Label>
        )}
        <Label className={fieldLabel}>
          Start date
          <Input
            className={touchText}
            type="date"
            value={draft.start_date}
            onChange={(e) => set({ start_date: e.target.value })}
            {...field('start_date')}
          />
        </Label>
        <Label className={fieldLabel}>
          End date
          <Input
            className={touchText}
            type="date"
            value={draft.deadline}
            onChange={(e) => set({ deadline: e.target.value })}
            {...field('deadline')}
          />
        </Label>
      </div>
      {message('goal_type')}
      {message('kind')}
      {message('period')}
      {message('target_distance_km')}
      {message('target_duration_sec')}
      {message('target_count')}
      {message('start_date')}
      {message('deadline')}
      <Button type="submit" className="mt-4 w-full" disabled={saving}>
        {saving && <Spinner size="sm" aria-hidden />}
        Save cardio goal
      </Button>
    </form>
  );
}
