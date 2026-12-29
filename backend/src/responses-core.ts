import { z } from 'zod/v4';

import { dateText, okResponse, type Responses } from './responses.js';

// Core routes (#596): health, user, reference data, journals, goals, body records, names, search, push.
const healthSchema = z.object({ status: z.literal('ok'), commit: z.string().nullable() });
// The shared sign-in sets the user; the test app runs without it, so the test skips this route.
const meSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string().nullable(),
    name: z.string().nullable(),
    image: z.string().nullable(),
  }),
});

const brandSchema = z.object({ id: z.number().int(), name: z.string() });

const officialStatus = z.enum(['verified', 'unverified', 'conflict']);
const officialUnit = z.enum(['lb', 'kg']);
const officialBasis = z.enum(['per_arm', 'combined', 'unspecified']);

const officialWeightSchema = z.object({
  id: z.number().int(),
  brand: z.string(),
  lineup: z.string(),
  model_number: z.string(),
  model_name: z.string(),
  official_item_name: z.string(),
  setting: z.string(),
  status: officialStatus,
  raw_value: z.number().nullable(),
  raw_unit: officialUnit.nullable(),
  official_kg_text: z.string().nullable(),
  weight_kg: z.number().nullable(),
  basis: officialBasis.nullable(),
  source_url: z.string().nullable(),
  checked_date: dateText,
  notes: z.string(),
});

const machineSchema = z.object({
  id: z.number().int(),
  brand_id: z.number().int(),
  name: z.string(),
  base_weight: z.number().nullable(),
  notes: z.string(),
  official_weight_id: z.number().int().nullable(),
  single_joint: z.boolean(),
});
const machineListItemSchema = machineSchema.extend({
  brand: z.string(),
  official_status: officialStatus.nullable(),
  official_model_name: z.string().nullable(),
  official_setting: z.string().nullable(),
  official_raw_value: z.number().nullable(),
  official_raw_unit: officialUnit.nullable(),
  official_weight_kg: z.number().nullable(),
  official_basis: officialBasis.nullable(),
  official_source_url: z.string().nullable(),
  official_checked_date: dateText.nullable(),
  official_notes: z.string().nullable(),
});

const savedSetSchema = z.object({
  id: z.number().int(),
  workout_id: z.number().int(),
  exercise: z.string(),
  machine_id: z.number().int().nullable(),
  weight: z.number(),
  reps: z.number().int(),
  position: z.number().int(),
  notes: z.string(),
  completed: z.boolean(),
  rpe: z.number().nullable(),
});
const workoutListItemSchema = z.object({
  id: z.number().int(),
  date: dateText,
  title: z.string(),
  notes: z.string(),
  feedback: z.enum(['hard', 'medium', 'easy']).nullable(),
  version: z.number().int(),
  created_at: z.string(),
  sets: z.array(savedSetSchema),
});
// A saved journal: the new id and version, and the saved sets that beat the earlier best estimated 1RM (#477).
const workoutSavedSchema = z.object({
  id: z.number().int(),
  version: z.number().int(),
  records: z.array(
    z.object({
      position: z.number().int(),
      exercise: z.string(),
      weight: z.number(),
      reps: z.number().int(),
      estimated_1rm: z.number(),
      previous_best: z.number(),
    }),
  ),
});

const goalSchema = z.object({
  id: z.number().int(),
  exercise: z.string(),
  target_weight: z.number(),
  target_reps: z.number().int(),
  start_date: dateText,
  deadline: dateText,
});
// #644: best_weight is the heaviest qualifying set, null when there is none.
const goalListItemSchema = goalSchema.extend({
  achieved: z.boolean(),
  best_weight: z.number().nullable(),
});

const bodyMeasurementSchema = z.object({
  id: z.number().int(),
  date: dateText,
  body_weight_kg: z.number().nullable(),
  body_fat_percent: z.number().nullable(),
  skeletal_muscle_kg: z.number().nullable(),
});

const exerciseNameSchema = z.object({
  name: z.string(),
  uses: z.number().int(),
  last_used: dateText.nullable(),
});

const lastSetsSchema = z.object({
  date: dateText,
  machine_id: z.number().int().nullable(),
  sets: z.array(z.object({ weight: z.number(), reps: z.number().int() })),
});

const searchSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      href: z.string(),
      kind: z.literal('content'),
      snippet: z.string(),
    }),
  ),
});

const pushConfigSchema = z.object({ enabled: z.boolean(), public_key: z.string().nullable() });
const weeklySummarySchema = z.object({ enabled: z.boolean() });

const settingsResponse = z.object({
  settings: z.object({
    timeZone: z.string(),
    weightUnit: z.enum(['kg', 'lb']),
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
  // The example keeps the screen tests (MSW answers from this schema) on the app, not on the first-run guide.
  saved: z.boolean().meta({ example: true }),
});

export const coreResponses: Responses = {
  'GET /api/health': ['Health', healthSchema],
  'GET /api/me': ['Me', meSchema],
  'GET /api/settings': ['Settings', settingsResponse],
  'PUT /api/settings': ['Settings', settingsResponse],
  'GET /api/search': ['SearchResults', searchSchema],
  'GET /api/brands': ['BrandList', z.array(brandSchema)],
  'GET /api/official-machine-weights': ['OfficialWeightList', z.array(officialWeightSchema)],
  'GET /api/machines': ['MachineList', z.array(machineListItemSchema)],
  'POST /api/machines': ['MachineRecord', machineSchema],
  'PUT /api/machines/:id': ['MachineRecord', machineSchema],
  'GET /api/workouts': ['WorkoutList', z.array(workoutListItemSchema)],
  'GET /api/workouts/activity': [
    'WorkoutActivity',
    z.array(z.object({ date: dateText, volume: z.number(), sets: z.number().int() })),
  ],
  'GET /api/workouts/:id': ['WorkoutListItem', workoutListItemSchema],
  'POST /api/workouts': ['WorkoutSaved', workoutSavedSchema],
  'PUT /api/workouts/:id': ['WorkoutSaved', workoutSavedSchema],
  'DELETE /api/workouts/:id': ['Ok', okResponse],
  'GET /api/goals': ['GoalList', z.array(goalListItemSchema)],
  'POST /api/goals': ['GoalRecord', goalSchema],
  'PUT /api/goals/:id': ['GoalReplaced', goalSchema],
  'DELETE /api/goals/:id': ['Ok', okResponse],
  'GET /api/body-measurements': ['BodyMeasurementList', z.array(bodyMeasurementSchema)],
  'POST /api/body-measurements': ['BodyMeasurementRecord', bodyMeasurementSchema],
  'PUT /api/body-measurements/:id': ['BodyMeasurementRecord', bodyMeasurementSchema],
  'DELETE /api/body-measurements/:id': ['Ok', okResponse],
  'GET /api/last-sets': ['LastSets', z.object({ last: lastSetsSchema.nullable() })],
  'GET /api/exercise-names': ['ExerciseNameList', z.array(exerciseNameSchema)],
  'GET /api/push/config': ['PushConfig', pushConfigSchema],
  'POST /api/push/subscriptions': ['Ok', okResponse],
  'DELETE /api/push/subscriptions': ['Ok', okResponse],
  'DELETE /api/push/subscription': ['Ok', okResponse],
  'GET /api/push/weekly-summary': ['WeeklySummarySetting', weeklySummarySchema],
  'PUT /api/push/weekly-summary': ['WeeklySummarySetting', weeklySummarySchema],
};
