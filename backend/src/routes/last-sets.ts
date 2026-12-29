import type express from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { date, exerciseKeySql, limitLength } from '../domain.js';

export const lastSetsQuery = z
  .object({
    exercise: limitLength(z.string().trim(), { min: 1, max: 120 }),
    date,
    before: z.coerce.number().int().positive().max(2147483647).optional(),
  })
  .strict();

// #756: the completed sets of the latest journal with this exercise, up to `date`. `before` is the id of the journal
// being edited: only journals before it count, so an old journal never shows a later one as "last time".
export function registerLastSetsRoute(app: express.Express, pool: Pool) {
  app.get('/api/last-sets', async (req, res) => {
    const q = lastSetsQuery.parse(req.query);
    const key = exerciseKeySql('s.exercise');
    const { rows } = await pool.query(
      `WITH latest AS (
         SELECT w.id, w.date FROM sets s JOIN workouts w ON w.id=s.workout_id
         WHERE s.completed AND ${key}=${exerciseKeySql('$1::text')}
           AND (w.date < $2::date OR (w.date = $2::date AND ($3::int IS NULL OR w.id < $3::int)))
         ORDER BY w.date DESC, w.id DESC LIMIT 1
       )
       SELECT l.date::text AS date, s.machine_id, s.weight::float8 AS weight, s.reps
       FROM latest l JOIN sets s ON s.workout_id=l.id
       WHERE s.completed AND ${key}=${exerciseKeySql('$1::text')} ORDER BY s.position`,
      [q.exercise, q.date, q.before ?? null],
    );
    const sets = rows as {
      date: string;
      machine_id: number | null;
      weight: number;
      reps: number;
    }[];
    const [first] = sets;
    res.json({
      last: first
        ? {
            date: first.date,
            machine_id: first.machine_id,
            sets: sets.map(({ weight, reps }) => ({ weight, reps })),
          }
        : null,
    });
  });
}
