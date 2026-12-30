import type express from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { round } from '../contract.js';
import { defaultWeightStep, exerciseKeySql, limitLength, weightStepSchema } from '../domain.js';
import { inTransaction } from '../transaction.js';

export const goalSuggestionQuery = z
  .object({ exercise: limitLength(z.string().trim(), { min: 1, max: 120 }) })
  .strict();

// #86: progressive overload increments per exercise (default 5 kg) and the next goal
// suggested from them. Exercise identity is the normalized name shared with goals.
export function registerWeightStepRoutes(app: express.Express, pool: Pool, today: () => string) {
  app.get('/api/exercise-weight-steps', async (_req, res) => {
    const result = await pool.query(
      'SELECT exercise, weight_step::float8 weight_step FROM exercise_weight_steps ORDER BY exercise',
    );
    res.json(result.rows);
  });
  // null removes the setting so the exercise goes back to the default increment.
  app.put('/api/exercise-weight-steps', async (req, res) => {
    const s = weightStepSchema.parse(req.body);
    const key: string = (
      await pool.query(`SELECT ${exerciseKeySql('$1::text')} AS key`, [s.exercise])
    ).rows[0].key;
    // #789: a change counts from today, so it is also written to the history. The first change writes the value until now
    // before it, and a second change on one day replaces the first.
    await inTransaction(pool, async (client) => {
      const old = (
        await client.query(
          'SELECT weight_step FROM exercise_weight_steps WHERE exercise=$1 FOR UPDATE',
          [key],
        )
      ).rows[0] as { weight_step: string } | undefined;
      await client.query(
        `INSERT INTO exercise_weight_step_history(exercise, effective_from, weight_step)
         SELECT $1::text, '1970-01-01'::date, $2::numeric
         WHERE NOT EXISTS (SELECT 1 FROM exercise_weight_step_history WHERE exercise=$1::text)
         ON CONFLICT DO NOTHING`,
        [key, old?.weight_step ?? null],
      );
      await client.query(
        `INSERT INTO exercise_weight_step_history(exercise, effective_from, weight_step) VALUES($1,$2,$3)
         ON CONFLICT (user_id, exercise, effective_from) DO UPDATE SET weight_step=EXCLUDED.weight_step`,
        [key, today(), s.weight_step],
      );
      if (s.weight_step === null)
        await client.query('DELETE FROM exercise_weight_steps WHERE exercise=$1', [key]);
      else
        await client.query(
          `INSERT INTO exercise_weight_steps(exercise, weight_step) VALUES($1,$2)
           ON CONFLICT (user_id, exercise) DO UPDATE SET weight_step=EXCLUDED.weight_step`,
          [key, s.weight_step],
        );
    });
    res.json({
      exercise: key,
      weight_step: s.weight_step ?? defaultWeightStep,
      custom: s.weight_step !== null,
    });
  });
  // The next goal adds the increment to the latest goal of the exercise, or without one
  // to the heaviest completed set of its latest past workout (#365: today or earlier, weight above
  // 0, like the analysis page, so a bodyweight set never suggests "0 kg + 5 kg"). Nothing is saved here.
  app.get('/api/goal-suggestion', async (req, res) => {
    const q = goalSuggestionQuery.parse(req.query);
    const key: string = (
      await pool.query(`SELECT ${exerciseKeySql('$1::text')} AS key`, [q.exercise])
    ).rows[0].key;
    const step = (
      await pool.query(
        'SELECT weight_step::float8 weight_step FROM exercise_weight_steps WHERE exercise=$1',
        [key],
      )
    ).rows[0]?.weight_step as number | undefined;
    const goal = (
      await pool.query(
        `SELECT target_weight::float8 weight, target_reps reps FROM goals
         WHERE ${exerciseKeySql('exercise')}=$1 ORDER BY id DESC LIMIT 1`,
        [key],
      )
    ).rows[0];
    const record = goal
      ? undefined
      : (
          await pool.query(
            `SELECT s.weight::float8 weight, s.reps, w.date FROM sets s JOIN workouts w ON w.id=s.workout_id
             WHERE s.completed AND s.weight>0 AND w.date<=$2 AND ${exerciseKeySql('s.exercise')}=$1
             ORDER BY w.date DESC, w.id DESC, s.weight DESC, s.reps DESC LIMIT 1`,
            [key, today()],
          )
        ).rows[0];
    const base = goal
      ? { source: 'goal' as const, ...goal }
      : record
        ? { source: 'record' as const, ...record }
        : null;
    const weightStep = step ?? defaultWeightStep;
    res.json({
      exercise: key,
      weight_step: weightStep,
      custom: step !== undefined,
      base,
      target_weight: base ? Math.min(99999, round(base.weight + weightStep)) : null,
    });
  });
}
