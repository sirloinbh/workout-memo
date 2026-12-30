import { z } from 'zod/v4';

import { cardioKinds, feedbackLevels } from './domain.js';
import { dateText, okResponse, type Responses } from './responses.js';

const id = z.number().int();
const kind = z.enum(cardioKinds);
const timestamp = z.string();
const nullableInt = z.number().int().nullable();

// One cardio record as every cardio route sends it. Pace (s/km) and speed (km/h) are computed, never stored.
const cardioSession = z.object({
  id,
  date: dateText,
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  kind,
  duration_sec: z.number().int(),
  distance_km: z.number().nullable(),
  avg_heart_rate: nullableInt,
  max_heart_rate: nullableInt,
  calories_kcal: nullableInt,
  elevation_gain_m: nullableInt,
  avg_cadence: nullableInt,
  effort: z.enum(feedbackLevels).nullable(),
  workout_id: nullableInt,
  source: z.enum(['manual', 'garmin', 'nike', 'file']),
  external_id: z.string().nullable(),
  memo: z.string(),
  created_at: timestamp,
  updated_at: timestamp,
  pace_sec_per_km: z.number().nullable(),
  speed_kmh: z.number().nullable(),
});

const recordEntry = z.object({
  id,
  date: dateText,
  distance_km: z.number(),
  duration_sec: z.number().int(),
});

const goalFields = {
  goal_type: z.enum(['distance', 'duration', 'count', 'record_time', 'longest_distance']),
  kind: kind.nullable(),
  period: z.enum(['week', 'month']).nullable(),
  target_distance_km: z.number().nullable(),
  target_duration_sec: nullableInt,
  target_count: nullableInt,
  start_date: dateText,
  deadline: dateText,
};
const cardioGoal = z.object({ id, ...goalFields, created_at: timestamp });

const periodResult = z.object({
  start: dateText,
  end: dateText,
  value: z.number(),
  achieved: z.boolean(),
});
const goalProgress = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('period'),
    current: periodResult.nullable(),
    periods: z.array(periodResult),
    periods_achieved: z.number().int(),
  }),
  z.object({ kind: z.literal('record'), best: z.number().nullable() }),
]);

// The backup file: the head is exact; each table is a list of rows whose own fields are kept as they are (the restore
// route validates them with backup-schema.ts).
const row = z.looseObject({ id: z.number().int() });
const backupFile = z.object({
  format: z.literal('workout-memo-backup'),
  version: z.literal(5),
  exported_at: z.string(),
  data: z.object({
    brands: z.array(z.looseObject({ id, name: z.string() })),
    machines: z.array(row),
    workouts: z.array(row),
    goals: z.array(row),
    routines: z.array(row),
    cardio_sessions: z.array(row),
    cardio_goals: z.array(row),
    body_measurements: z.array(row),
    exercise_body_parts: z.array(z.looseObject({ exercise: z.string(), body_part: z.string() })),
    exercise_weight_steps: z.array(z.looseObject({ exercise: z.string() })),
    exercise_weight_step_history: z.array(z.looseObject({ exercise: z.string() })),
    routine_rests: z.array(z.looseObject({ routine_id: z.number().int() })),
    level: z.looseObject({}),
  }),
});

const counts = z.object({
  added: z.number().int(),
  skipped: z.number().int(),
  conflicts: z.number().int(),
  deleted: z.number().int(),
});
const tableNames = [
  'brands',
  'machines',
  'workouts',
  'sets',
  'goals',
  'routines',
  'cardio_sessions',
  'cardio_goals',
  'body_measurements',
  'exercise_body_parts',
  'exercise_weight_steps',
  'exercise_weight_step_history',
  'routine_rests',
  'level',
] as const;
const restoreSummary = z.object({
  mode: z.enum(['merge', 'replace']),
  dry_run: z.boolean(),
  tables: z.object(
    Object.fromEntries(tableNames.map((t) => [t, counts])) as Record<
      (typeof tableNames)[number],
      typeof counts
    >,
  ),
  conflicts: z.array(z.string()),
  retry_keys_cleared: z.number().int(),
});

export const cardioResponses: Responses = {
  'GET /api/cardio-sessions': ['CardioSessionList', z.array(cardioSession)],
  'GET /api/cardio-sessions/records': [
    'CardioRecords',
    z.object({
      longest: z.array(recordEntry.extend({ kind })),
      best5k: recordEntry.nullable(),
      best10k: recordEntry.nullable(),
    }),
  ],
  'GET /api/cardio-sessions/:id': ['CardioSessionRecord', cardioSession],
  'POST /api/cardio-sessions': ['CardioSessionCreated', cardioSession],
  'POST /api/cardio-sessions/import': [
    'CardioImportResult',
    z.object({ sessions: z.array(cardioSession) }),
  ],
  'PUT /api/cardio-sessions/:id': ['CardioSessionReplaced', cardioSession],
  'DELETE /api/cardio-sessions/:id': ['CardioSessionDeleted', okResponse],
  'GET /api/cardio-goals': [
    'CardioGoalList',
    z.array(cardioGoal.extend({ achieved: z.boolean(), progress: goalProgress })),
  ],
  'POST /api/cardio-goals': ['CardioGoalCreated', cardioGoal],
  'GET /api/cardio-goals/:id/suggestion': [
    'CardioGoalSuggestion',
    z.object({ goal_id: id, suggestion: z.object(goalFields).nullable() }),
  ],
  'PUT /api/cardio-goals/:id': ['CardioGoalReplaced', cardioGoal],
  'DELETE /api/cardio-goals/:id': ['CardioGoalDeleted', okResponse],
  'GET /api/backup': ['BackupFile', backupFile],
  'POST /api/backup/preview': ['RestoreSummary', restoreSummary],
  'POST /api/backup/restore': ['RestoreResult', restoreSummary],
};
