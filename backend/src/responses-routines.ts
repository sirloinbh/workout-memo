// Response schemas of the routine, analysis and weight-step routes (#596). See responses.ts.
import { z } from 'zod/v4';

import { changeKinds, deloadMetrics, routineCardioSchema, routineSchema } from './contract.js';
import { dateText, okResponse, type Responses } from './responses.js';

const personalRecord = z.object({
  value: z.number(),
  weight: z.number(),
  reps: z.number().int(),
  date: dateText,
  ties: z.number().int(),
});

const analysisResponse = z.object({
  from: dateText,
  to: dateText,
  exercises: z.array(
    z.object({
      key: z.string(),
      exercise: z.string(),
      body_parts: z.array(z.string()),
      set_count: z.number().int(),
      last_date: dateText,
      unknown_base_sets: z.number().int(),
      bodyweight_sets: z.number().int(),
      prs: z.object({
        max_weight: personalRecord.nullable(),
        max_reps: personalRecord.nullable(),
        max_set_volume: personalRecord.nullable(),
        actual_1rm: personalRecord.nullable(),
        estimated_1rm: personalRecord.nullable(),
      }),
      trend: z.array(
        z.object({
          date: dateText,
          max_weight: z.number().nullable(),
          max_reps: z.number().int(),
          max_set_volume: z.number().nullable(),
          estimated_1rm: z.number().nullable(),
        }),
      ),
    }),
  ),
  weeks: z.array(
    z.object({
      week_start: dateText,
      week_end: dateText,
      sets: z.number().int(),
      volume: z.number(),
      parts: z.array(
        z.object({ body_part: z.string(), sets: z.number().int(), volume: z.number() }),
      ),
    }),
  ),
  today: dateText,
});

const recordsResponse = z.object({
  today: dateText,
  records: z.array(
    z.object({
      exercise: z.string(),
      estimated_1rm: personalRecord.nullable(),
      max_weight: personalRecord.nullable(),
    }),
  ),
});

const bodyPartMapping = z.object({ exercise: z.string(), body_parts: z.array(z.string()) });

const scheduleDay = z.object({
  date: dateText,
  week: z.number().int(),
  split_index: z.number().int(),
  is_deload: z.boolean(),
});
/** A saved routine as the routes send it: the plan, its id, the 84-day schedule and where it stands today (#753). */
const savedRoutine = routineSchema.and(
  z.object({
    id: z.number().int(),
    schedule: z.array(scheduleDay),
    status: z.enum(['active', 'upcoming', 'replaced', 'ended']),
    ended_on: dateText.nullable(),
  }),
);

const result = z.enum(['achieved', 'missed']).nullable();
const targetExercise = z.object({
  exercise: z.string(),
  machine_id: z.number().int().nullable(),
  sets: z.number().int(),
  weight: z.number(),
  reps: z.number().int(),
  base: z.object({ sets: z.number().int(), weight: z.number(), reps: z.number().int() }),
  projected: z.boolean().optional(),
  result: result.optional(),
  kind: z.enum(['start', 'reps', 'weight', 'hold', 'deload']).optional(),
});
const weekChange = z.object({
  week: z.number().int(),
  kind: z.enum(changeKinds),
  amount: z.number(),
  deload_metric: z.enum(deloadMetrics).nullable(),
});
const targetCardio = routineCardioSchema.and(z.object({ result: result.optional() }));
const planTarget = z.object({
  order: z.number().int(),
  week: z.number().int(),
  session: z.number().int(),
  is_deload: z.boolean(),
  split_index: z.number().int(),
  split_name: z.string(),
  change: weekChange.nullable(),
  exercises: z.array(targetExercise),
  cardio: z.array(targetCardio).optional(),
});
const planDay = z.object({
  date: dateText,
  week: z.number().int(),
  rest: z.boolean(),
  target: planTarget.nullable(),
});
const stall = z.object({
  exercise: z.string(),
  misses: z.number().int(),
  weight: z.number(),
  reps: z.number().int(),
  weight_step: z.number(),
  deload_weight: z.number(),
  smaller_step: z.number(),
});

// What routineProgress returns; the rest routes and the progress route add the routine and the stalls to it.
const progressFields = {
  today: dateText,
  start_date: dateText,
  end_date: dateText,
  status: z.enum(['active', 'finished']),
  progression: z.enum(['auto', 'manual']),
  current_week: z.number().int().nullable(),
  cardio_summary: z.object({ done: z.number().int(), planned: z.number().int() }).nullable(),
  today_plan: planDay.nullable(),
  this_week: z.array(planDay),
  weeks: z.array(
    z.object({
      week: z.number().int(),
      is_deload: z.boolean(),
      change: weekChange.nullable(),
      entries: z.array(
        z.object({ date: dateText.nullable(), excluded: z.boolean(), target: planTarget }),
      ),
    }),
  ),
  days: z.array(planDay),
  excluded: z.array(planTarget),
  rests: z.array(dateText),
  rested_today: z.boolean(),
  can_rest: z.boolean(),
  rest_unavailable: z.string().nullable(),
  rest_preview: z
    .object({
      date: dateText,
      moves: z.array(
        z.object({
          order: z.number().int(),
          week: z.number().int(),
          is_deload: z.boolean(),
          split_name: z.string(),
          from: dateText,
          to: dateText.nullable(),
        }),
      ),
      excluded: z.array(planTarget),
    })
    .nullable(),
  routine: z.object({ id: z.number().int(), name: z.string(), splits: z.number().int() }),
  previous: z.record(
    z.string(),
    z.object({
      date: dateText,
      sets: z.array(z.object({ weight: z.number(), reps: z.number().int() })),
    }),
  ),
  stalls: z.array(stall),
};
// With no routine in progress the answer is only the date and `routine: null`.
const routineProgressResponse = z.union([
  z.object(progressFields),
  z.object({ today: dateText, routine: z.null() }),
]);
const restResponse = z.object({ applied: z.boolean(), ...progressFields });

const weightStepResponse = z.object({
  exercise: z.string(),
  weight_step: z.number(),
  custom: z.boolean(),
});

const goalSuggestionResponse = z.object({
  exercise: z.string(),
  weight_step: z.number(),
  custom: z.boolean(),
  base: z
    .union([
      z.object({
        source: z.literal('goal'),
        weight: z.number(),
        reps: z.number().int(),
      }),
      z.object({
        source: z.literal('record'),
        weight: z.number(),
        reps: z.number().int(),
        date: dateText,
      }),
    ])
    .nullable(),
  target_weight: z.number().nullable(),
});

export const routinesResponses: Responses = {
  'GET /api/analysis': ['AnalysisResponse', analysisResponse],
  'GET /api/records': ['RecordBoardResponse', recordsResponse],
  'GET /api/exercise-body-parts': ['ExerciseBodyPartList', z.array(bodyPartMapping)],
  'PUT /api/exercise-body-parts': ['ExerciseBodyPartMapping', bodyPartMapping],
  'GET /api/routines': ['RoutineList', z.array(savedRoutine)],
  'POST /api/routines': ['RoutineCreated', z.object({ id: z.number().int() })],
  'GET /api/routines/:id': ['SavedRoutine', savedRoutine],
  'DELETE /api/routines/:id': ['RoutineDeleted', okResponse],
  'POST /api/routines/:id/end': ['RoutineEnded', z.object({ ended_on: dateText })],
  'GET /api/routine-progress': ['RoutineProgress', routineProgressResponse],
  'POST /api/routines/:id/rests': ['RoutineRestResult', restResponse],
  'DELETE /api/routines/:id/rests/:date': ['RoutineRestCancelResult', restResponse],
  'GET /api/exercise-weight-steps': [
    'ExerciseWeightStepList',
    z.array(z.object({ exercise: z.string(), weight_step: z.number() })),
  ],
  'PUT /api/exercise-weight-steps': ['ExerciseWeightStep', weightStepResponse],
  'GET /api/goal-suggestion': ['GoalSuggestion', goalSuggestionResponse],
};
