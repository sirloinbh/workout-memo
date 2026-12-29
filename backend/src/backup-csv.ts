// Cells are escaped by the shared helper (#711, standard/files.ts): text a spreadsheet would run as a formula gets
// a leading apostrophe. This file keeps the byte order mark, so Excel reads Korean text.
import { csvCell } from './standard/files.js';

export { csvCell };

export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  String.fromCharCode(0xfeff) + rows.map((row) => row.map(csvCell).join(',') + '\r\n').join('');

export const csvColumns = [
  'workout_id',
  'date',
  'title',
  'workout_notes',
  'set_number',
  'exercise',
  'weight_kg',
  'reps',
  'volume_kg',
  'set_notes',
  'machine_id',
  'brand',
  'machine_name',
  'machine_base_weight_kg',
  // #83: appended so existing column positions stay the same.
  'workout_feedback',
  // #744: appended for the same reason.
  'completed',
  'rpe',
];

// #114: cardio sessions get their own CSV; the workouts CSV above keeps its columns.
export const cardioCsvColumns = [
  'cardio_id',
  'date',
  'start_time',
  'kind',
  'duration_sec',
  'distance_km',
  'pace_sec_per_km',
  'speed_kmh',
  'avg_heart_rate',
  'max_heart_rate',
  'calories_kcal',
  'elevation_gain_m',
  'avg_cadence',
  'effort',
  'workout_id',
  'source',
  'external_id',
  'memo',
];
