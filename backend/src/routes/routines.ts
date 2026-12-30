import type express from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  date,
  defaultWeightStep,
  type Feedback,
  type RoutinePlan,
  routineSchedule,
  routineSchema,
} from '../domain.js';
import {
  type CardioRecord,
  exerciseKey,
  isAuto,
  planEndDate,
  routineProgress,
  type WeightStepChange,
  withWeightSteps,
  type WorkoutRecord,
} from '../progress.js';
import { findStalls } from '../stalls.js';
import { AUDIT_VALUE_LIMIT, auditContext, writeAudit } from '../standard/audit.js';
import { parseId } from '../standard/http.js';
import { sendCreated } from '../store/create-once.js';
import { inTransaction } from '../transaction.js';
import { type Db } from './shared.js';

type ActiveRoutine = { id: number; plan: RoutinePlan; ended_on: string | null };
// The routine in progress: started on or before today (Asia/Seoul), latest start wins. When that one was ended (#753)
// no routine is in progress: the one before it does not come back.
async function activeRoutine(db: Db, today: string) {
  const result = await db.query(
    `SELECT id, plan, ended_on FROM routines WHERE plan->>'start_date' <= $1 ORDER BY plan->>'start_date' DESC, id DESC LIMIT 1`,
    [today],
  );
  const latest = result.rows[0] as ActiveRoutine | undefined;
  return latest?.ended_on ? undefined : latest;
}
// `replaced`: a routine that started later took over (#753).
function savedRoutine(row: ActiveRoutine, activeId: number | undefined, today: string) {
  const status = row.ended_on
    ? 'ended'
    : row.plan.start_date > today
      ? 'upcoming'
      : row.id === activeId
        ? 'active'
        : 'replaced';
  return {
    ...row.plan,
    id: row.id,
    schedule: routineSchedule(row.plan),
    status,
    ended_on: row.ended_on,
  };
}
// #753: the audit rows of a deleted routine hold all of it, so it can be put back by hand. A value over the audit limit
// would be cut, so a long one is spread over rows whose `json` parts join to the whole text.
function auditParts(value: unknown): unknown[] {
  const text = JSON.stringify(value);
  if (text.length <= AUDIT_VALUE_LIMIT) return [value];
  // Quotes are escaped when a part is stored, so it can grow to twice its length.
  const size = Math.floor(AUDIT_VALUE_LIMIT / 2) - 50;
  const parts = Math.ceil(text.length / size);
  return Array.from({ length: parts }, (_, i) => ({
    part: i + 1,
    parts,
    json: text.slice(i * size, (i + 1) * size),
  }));
}
async function restDates(db: Db, routineId: number) {
  const result = await db.query(
    'SELECT rest_date FROM routine_rests WHERE routine_id=$1 ORDER BY rest_date',
    [routineId],
  );
  return result.rows.map((row: { rest_date: string }) => row.rest_date);
}
// Planned goals and actual records stay separate: the latest earlier journal sets
// for each of today's exercises are returned only as a reference.
// Auto targets adapt to saved sets of the plan's exercises within its 12 weeks.
async function planRecords(db: Db, plan: RoutinePlan, today: string) {
  if (!isAuto(plan)) return [];
  const names = [
    ...new Set(plan.splits.flatMap((s) => s.exercises.map((e) => exerciseKey(e.exercise)))),
  ];
  const result = await db.query(
    `SELECT w.id, w.date, w.feedback, lower(trim(s.exercise)) AS key, s.weight, s.reps,
       s.completed
     FROM sets s JOIN workouts w ON w.id = s.workout_id
     WHERE lower(trim(s.exercise)) = ANY($1::text[]) AND w.date BETWEEN $2 AND $3
     ORDER BY w.date, w.id, s.position`,
    [names, plan.start_date, today < planEndDate(plan) ? today : planEndDate(plan)],
  );
  const grouped = new Map<string, WorkoutRecord>();
  for (const row of result.rows as {
    id: number;
    date: string;
    feedback: Feedback | null;
    key: string;
    weight: string | number;
    reps: number;
    completed: unknown;
  }[]) {
    const id = `${row.id}:${row.key}`;
    if (!grouped.has(id))
      grouped.set(id, { date: row.date, exercise: row.key, sets: [], feedback: row.feedback });
    grouped.get(id)!.sets.push({
      weight: Number(row.weight),
      reps: row.reps,
      completed: typeof row.completed === 'boolean' ? row.completed : null,
    });
  }
  return [...grouped.values()];
}
// #86: the user's per-exercise increments, keyed by the normalized exercise name.
async function weightSteps(db: Db) {
  const result = await db.query('SELECT exercise, weight_step FROM exercise_weight_steps');
  return Object.fromEntries(
    result.rows.map((r: { exercise: string; weight_step: string }) => [
      r.exercise,
      Number(r.weight_step),
    ]),
  );
}
// #789: the changes of each exercise in date order; no row for an exercise means its step never changed.
async function weightStepHistory(db: Db) {
  const result = await db.query(
    `SELECT exercise, effective_from::text AS effective_from, weight_step::float8 AS weight_step
     FROM exercise_weight_step_history ORDER BY exercise, effective_from`,
  );
  const history: Record<string, WeightStepChange[]> = {};
  for (const r of result.rows as {
    exercise: string;
    effective_from: string;
    weight_step: number | null;
  }[])
    (history[r.exercise] ??= []).push({
      from: r.effective_from,
      weight_step: r.weight_step ?? defaultWeightStep,
    });
  return history;
}
// #117: the saved cardio records a routine with cardio is judged against.
async function planCardio(db: Db, plan: RoutinePlan, today: string): Promise<CardioRecord[]> {
  if (!plan.splits.some((s) => s.cardio?.length)) return [];
  const result = await db.query(
    `SELECT id, date, kind, duration_sec, distance_km FROM cardio_sessions
     WHERE date BETWEEN $1 AND $2 ORDER BY date, id`,
    [plan.start_date, today < planEndDate(plan) ? today : planEndDate(plan)],
  );
  return (
    result.rows as {
      id: number;
      date: string;
      kind: string;
      duration_sec: number;
      distance_km: string | number | null;
    }[]
  ).map((r) => ({ ...r, distance_km: r.distance_km === null ? null : Number(r.distance_km) }));
}
async function progressResponse(db: Db, routine: ActiveRoutine, rests: string[], today: string) {
  const steps = await weightSteps(db);
  const plan = withWeightSteps(routine.plan, steps, await weightStepHistory(db));
  const records = await planRecords(db, plan, today);
  const progress = routineProgress(plan, rests, today, records, await planCardio(db, plan, today));
  const names = [
    ...new Set(
      (progress.today_plan?.target?.exercises ?? []).map((e) => e.exercise.trim().toLowerCase()),
    ),
  ];
  const previous: Record<string, { date: string; sets: { weight: number; reps: number }[] }> = {};
  if (names.length) {
    const result = await db.query(
      `WITH latest AS (
        SELECT DISTINCT ON (lower(trim(s.exercise))) lower(trim(s.exercise)) AS key, w.id, w.date
        FROM sets s JOIN workouts w ON w.id = s.workout_id
        WHERE lower(trim(s.exercise)) = ANY($1::text[]) AND w.date < $2 AND s.completed
        ORDER BY lower(trim(s.exercise)), w.date DESC, w.id DESC
      )
      SELECT l.key, l.date, json_agg(json_build_object('weight', s.weight, 'reps', s.reps) ORDER BY s.position) AS sets
      FROM latest l JOIN sets s ON s.workout_id = l.id AND lower(trim(s.exercise)) = l.key AND s.completed
      GROUP BY l.key, l.date`,
      [names, today],
    );
    for (const row of result.rows as {
      key: string;
      date: string;
      sets: { weight: number | string; reps: number }[];
    }[])
      previous[row.key] = {
        date: row.date,
        sets: row.sets.map((s) => ({ weight: Number(s.weight), reps: s.reps })),
      };
  }
  return {
    routine: { id: routine.id, name: routine.plan.name, splits: routine.plan.splits.length },
    ...progress,
    previous,
    // #478: suggestion only; nothing in the routine changes unless the user edits it.
    stalls:
      progress.progression === 'auto'
        ? findStalls(
            progress.weeks.flatMap((w) => w.entries),
            steps,
          )
        : [],
  };
}

type Outcome = { status: number; body: unknown; commit: boolean };
const done = (status: number, body: unknown): Outcome => ({ status, body, commit: true });
const fail = (status: number, error: string): Outcome => ({
  status,
  body: { error },
  commit: false,
});

export function registerRoutineRoutes(app: express.Express, pool: Pool, today: () => string) {
  app.post('/api/routines', async (req, res) => {
    const plan = routineSchema.parse(req.body);
    // jsonb has no foreign key, so a referenced machine is checked here (#82).
    const machineIds = [
      ...new Set(plan.splits.flatMap((s) => s.exercises.map((e) => e.machine_id ?? null))),
    ].filter((v): v is number => v !== null);
    if (machineIds.length) {
      const found = await pool.query('SELECT count(*)::int n FROM machines WHERE id = ANY($1)', [
        machineIds,
      ]);
      if (found.rows[0].n !== machineIds.length) {
        res.status(400).json({ error: 'The machine set in the routine could not be found' });
        return;
      }
    }
    await sendCreated(
      pool,
      req,
      res,
      plan,
      async (db) =>
        (
          await db.query('INSERT INTO routines(plan) VALUES($1::jsonb) RETURNING id', [
            JSON.stringify(plan),
          ])
        ).rows[0],
      async (db, id) => (await db.query('SELECT id FROM routines WHERE id=$1', [id])).rows[0],
    );
  });
  app.get('/api/routines', async (_req, res) => {
    const day = today();
    const active = await activeRoutine(pool, day);
    const result = await pool.query('SELECT id, plan, ended_on FROM routines ORDER BY id DESC');
    res.json(result.rows.map((row: ActiveRoutine) => savedRoutine(row, active?.id, day)));
  });
  app.get('/api/routines/:id', async (req, res) => {
    const result = await pool.query('SELECT id, plan, ended_on FROM routines WHERE id=$1', [
      parseId(req.params.id, 'routine'),
    ]);
    const row = result.rows[0] as ActiveRoutine | undefined;
    if (!row) {
      res.status(404).json({ error: 'Routine not found' });
      return;
    }
    const day = today();
    res.json(savedRoutine(row, (await activeRoutine(pool, day))?.id, day));
  });
  // #753: the plan and its rest days go (ON DELETE CASCADE); saved workouts have no link to a routine and stay.
  app.delete('/api/routines/:id', async (req, res) => {
    const routineId = parseId(req.params.id, 'routine');
    const result = await routineTransaction(routineId, async (client, routine) => {
      const rests = await restDates(client, routineId);
      const deleted = await client.query('DELETE FROM routines WHERE id=$1 RETURNING created_at', [
        routineId,
      ]);
      const before = {
        created_at: deleted.rows[0].created_at,
        ended_on: routine.ended_on,
        rests,
        plan: routine.plan,
      };
      for (const part of auditParts(before))
        await writeAudit(client, {
          ...auditContext(req, res),
          action: 'delete',
          entity: 'routine',
          entityId: routineId,
          before: part,
        });
      return done(200, { ok: true });
    });
    res.status(result.status).json(result.body);
  });
  // #753: stops following a routine without deleting it. No routine is in progress afterwards.
  app.post('/api/routines/:id/end', async (req, res) => {
    const routineId = parseId(req.params.id, 'routine');
    const day = today();
    const result = await routineTransaction(routineId, async (client, routine) => {
      // A resend after a lost answer changes nothing.
      if (routine.ended_on) return done(200, { ended_on: routine.ended_on });
      const active = await activeRoutine(client, day);
      if (active?.id !== routineId) return fail(409, 'You can only end the routine in progress');
      await client.query('UPDATE routines SET ended_on=$2 WHERE id=$1', [routineId, day]);
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'update',
        entity: 'routine',
        entityId: routineId,
        before: { ended_on: null },
        after: { ended_on: day },
      });
      return done(200, { ended_on: day });
    });
    res.status(result.status).json(result.body);
  });
  app.get('/api/routine-progress', async (_req, res) => {
    const day = today();
    const routine = await activeRoutine(pool, day);
    if (!routine) {
      res.json({ today: day, routine: null });
      return;
    }
    res.json(await progressResponse(pool, routine, await restDates(pool, routine.id), day));
  });
  // Rest today: one row per routine and date. The derived schedule shifts every
  // remaining target at once, so the transaction either applies all or nothing.
  app.post('/api/routines/:id/rests', async (req, res) => {
    const routineId = parseId(req.params.id, 'routine');
    const body = z.object({ date }).parse(req.body ?? {});
    const day = today();
    if (body.date !== day) {
      res.status(409).json({ error: "The date changed. Check today's plan again." });
      return;
    }
    const result = await routineTransaction(routineId, async (client, routine) => {
      const active = await activeRoutine(client, day);
      if (active?.id !== routineId)
        return fail(409, 'You can only choose rest in a routine in progress');
      const rests = await restDates(client, routineId);
      // A duplicate click or resend never applies the same rest twice.
      if (rests.includes(day))
        return done(200, {
          applied: false,
          ...(await progressResponse(client, routine, rests, day)),
        });
      const unavailable = routineProgress(routine.plan, rests, day).rest_unavailable;
      if (unavailable) return fail(409, unavailable);
      await client.query(
        'INSERT INTO routine_rests(routine_id, rest_date) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [routineId, day],
      );
      return done(201, {
        applied: true,
        ...(await progressResponse(client, routine, [...rests, day], day)),
      });
    });
    res.status(result.status).json(result.body);
  });
  app.delete('/api/routines/:id/rests/:date', async (req, res) => {
    const routineId = parseId(req.params.id, 'routine');
    const restDate = date.parse(req.params.date);
    const day = today();
    if (restDate !== day) {
      res.status(409).json({ error: 'You can only cancel rest on the day you chose it' });
      return;
    }
    const result = await routineTransaction(routineId, async (client, routine) => {
      const removed = await client.query(
        'DELETE FROM routine_rests WHERE routine_id=$1 AND rest_date=$2',
        [routineId, day],
      );
      const rests = await restDates(client, routineId);
      return done(200, {
        applied: !!removed.rowCount,
        ...(await progressResponse(client, routine, rests, day)),
      });
    });
    res.status(result.status).json(result.body);
  });
  // Locks the routine row so concurrent rest requests for it are serialized.
  // The response is sent only after the commit succeeds.
  async function routineTransaction(
    routineId: number,
    run: (client: Db, routine: ActiveRoutine) => Promise<Outcome>,
  ): Promise<Outcome> {
    return inTransaction(
      pool,
      async (client) => {
        const found = await client.query(
          'SELECT id, plan, ended_on FROM routines WHERE id=$1 FOR UPDATE',
          [routineId],
        );
        const routine = found.rows[0] as ActiveRoutine | undefined;
        return routine ? await run(client, routine) : fail(404, 'Routine not found');
      },
      { commit: (outcome) => outcome.commit },
    );
  }
}
