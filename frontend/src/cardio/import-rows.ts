import { addDays } from '../components/period-nav/periods';
import type { ImportedActivity } from './activity-file';
import { type CardioBody } from './api';
import { formatDistance, formatDuration } from './format';
import { type Check } from './import-check';

// #578: the import's row type and pure helpers, split out of cardio-import.tsx.
export type Row = {
  key: number;
  file: string;
  format: ImportedActivity['format'];
  body: CardioBody;
  // The date read from the file. The duplicate check keeps reading around it after the date is
  // edited, so an activity imported before is still found by its id.
  readDate: string;
  selected: boolean;
  // The user chose the check box; until then the default (only "Ready to save" rows) follows the
  // latest duplicate check.
  touched: boolean;
  // The save check, kept on the row and updated only for the rows an edit can affect (#387).
  check: Check;
  // The server's reason after a refused save, until the row is changed.
  result?: string | undefined;
};

// One request carries at most this many rows (the API's limit, backend/src/routes/cardio.ts).
// More chosen rows are sent in batches of this size (2026-11-16 decision).
export const importLimit = 200;

// An activity from a file → the body the API takes. Values the file does not have stay null.
export function bodyOf(activity: ImportedActivity): CardioBody {
  return {
    date: activity.date,
    start_time: activity.start_time,
    kind: activity.kind,
    duration_sec: activity.duration_sec,
    distance_km: activity.distance_km,
    avg_heart_rate: activity.avg_heart_rate,
    max_heart_rate: activity.max_heart_rate,
    calories_kcal: activity.calories_kcal,
    elevation_gain_m: activity.elevation_gain_m,
    avg_cadence: activity.avg_cadence,
    effort: null,
    workout_id: null,
    source: 'file',
    external_id: activity.external_id,
    memo: activity.memo,
  };
}

// A day before and after the rows' dates, so a start near midnight finds its look-alike.
export function rangeOf(rows: readonly Pick<Row, 'body' | 'readDate'>[]) {
  const dates = rows
    .flatMap((r) => [r.body.date, r.readDate])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (!dates.length) return null;
  const shift = addDays;
  dates.sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first === undefined || last === undefined) return null;
  return { from: shift(first, -1), to: shift(last, 1) };
}

// The preview table shows this many rows at a time (#387): a whole-account export can hold
// thousands, and rendering them all makes every edit slow.
export const pageSize = 100;

// What the table shows but does not edit; "Edit" opens the full form for these.
export function summaryOf(body: CardioBody) {
  return [
    formatDuration(body.duration_sec),
    formatDistance(body.kind, body.distance_km),
    body.avg_heart_rate === null ? null : `Avg heart rate ${body.avg_heart_rate}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
