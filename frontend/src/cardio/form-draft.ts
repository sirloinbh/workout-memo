import { type CardioKind, type Feedback } from '../../../shared/contract';
import type { CardioPreset } from '../routine-cardio';
import { type CardioBody } from './api';
import { kmToMetres, metresToKm, optionalNumber, splitDuration } from './format';

// What the form edits: a stored session, or (with `apply`) a row of the import preview that
// has no id yet.
export type FormSession = CardioBody & { id?: number };

// A strength workout the session can be linked to.
export type LinkableWorkout = { id: number; date: string; title: string };

// Whole numbers shown under "Show more fields", in the schema's field names.
export const extras = [
  { key: 'avg_heart_rate', label: 'Average heart rate bpm' },
  { key: 'max_heart_rate', label: 'Max heart rate bpm' },
  { key: 'calories_kcal', label: 'Calories kcal' },
  { key: 'elevation_gain_m', label: 'Elevation gain m' },
  { key: 'avg_cadence', label: 'Cadence /min' },
] as const;
export type ExtraKey = (typeof extras)[number]['key'];

export type Draft = {
  kind: CardioKind;
  date: string;
  hours: string;
  minutes: string;
  seconds: string;
  distance: string;
  effort: Feedback | null;
  memo: string;
  start_time: string;
  workout_id: string;
} & Record<ExtraKey, string>;

export const text = (value: number | null) => (value === null ? '' : String(value));
// Swimming distance is typed in metres, every other kind in km (2026-11-08 decision); the
// stored value is always km. Converts the typed text between the two, leaving unreadable text.
export const distanceUnit = (kind: CardioKind) => (kind === 'swimming' ? 'm' : 'km');
export function convertDistance(text: string, from: CardioKind, to: CardioKind) {
  if (distanceUnit(from) === distanceUnit(to)) return text;
  const value = optionalNumber(text);
  if (value === null || Number.isNaN(value)) return text;
  return String(distanceUnit(to) === 'm' ? kmToMetres(value) : metresToKm(value));
}

export function initialDraft(
  session: FormSession | undefined,
  date: string,
  preset?: CardioPreset,
): Draft {
  if (!session)
    return {
      kind: preset?.kind ?? 'running',
      date,
      ...(preset?.duration_sec !== undefined
        ? splitDuration(preset.duration_sec)
        : { hours: '', minutes: '', seconds: '' }),
      distance:
        preset?.distance_km === undefined
          ? ''
          : preset.kind === 'swimming'
            ? String(kmToMetres(preset.distance_km))
            : String(preset.distance_km),
      effort: null,
      memo: preset?.memo ?? '',
      start_time: '',
      workout_id: '',
      avg_heart_rate: '',
      max_heart_rate: '',
      calories_kcal: '',
      elevation_gain_m: '',
      avg_cadence: '',
    };
  return {
    kind: session.kind,
    date: session.date.slice(0, 10),
    ...splitDuration(session.duration_sec),
    distance:
      session.distance_km !== null && session.kind === 'swimming'
        ? String(kmToMetres(session.distance_km))
        : text(session.distance_km),
    effort: session.effort,
    memo: session.memo,
    start_time: session.start_time ?? '',
    workout_id: text(session.workout_id),
    ...(Object.fromEntries(extras.map((e) => [e.key, text(session[e.key])])) as Record<
      ExtraKey,
      string
    >),
  };
}

export const moreKeys = [...extras.map((e) => e.key), 'start_time', 'workout_id'];
// The fields that have an input and show their own error; any other key (an imported record's
// source or external_id) is reported once at the form level (#386).
export const shownKeys = [
  'kind',
  'date',
  'duration_sec',
  'distance_km',
  'effort',
  'memo',
  ...moreKeys,
];

// #115: create or edit one cardio session in a Modal. Only kind, date, duration, distance,
