import type express from 'express';
import type { Pool } from 'pg';

import { exerciseKeySql, goalSchema } from '../domain.js';
import { auditContext, writeAudit } from '../standard/audit.js';
import { parseId, sendError } from '../standard/http.js';
import { sendCreated } from '../store/create-once.js';
import { inTransaction } from '../transaction.js';

// #364: numeric columns are cast to float8 so the JSON carries numbers, not strings.
const goalColumns =
  'id, exercise, target_weight::float8 AS target_weight, target_reps, start_date, deadline';

// #644: the heaviest completed set of the goal's exercise with at least the target reps inside the goal period (up to today).
// A goal is achieved once that weight reaches the target; no qualifying set gives null.
const bestWeight = `LEFT JOIN LATERAL (SELECT max(s.weight)::float8 AS best FROM sets s JOIN workouts w ON w.id=s.workout_id WHERE s.completed AND ${exerciseKeySql('s.exercise')}=${exerciseKeySql('g.exercise')} AND s.reps>=g.target_reps AND w.date BETWEEN g.start_date AND LEAST(g.deadline,$1::date)) b ON true`;

export function registerGoalRoutes(app: express.Express, pool: Pool, today: () => string) {
  app.get('/api/goals', async (_req, res) =>
    res.json(
      (
        await pool.query(
          `SELECT g.id, g.exercise, g.target_weight::float8 AS target_weight, g.target_reps, g.start_date, g.deadline, COALESCE(b.best >= g.target_weight, false) achieved, b.best AS best_weight FROM goals g ${bestWeight} ORDER BY g.deadline,g.id DESC`,
          [today()],
        )
      ).rows,
    ),
  );
  app.post('/api/goals', async (req, res) => {
    const g = goalSchema.parse(req.body);
    await sendCreated(
      pool,
      req,
      res,
      g,
      async (db) =>
        (
          await db.query(
            'INSERT INTO goals(exercise,target_weight,target_reps,start_date,deadline) VALUES($1,$2,$3,$4,$5) RETURNING ' +
              goalColumns,
            [g.exercise, g.target_weight, g.target_reps, g.start_date, g.deadline],
          )
        ).rows[0],
      async (db, id) =>
        (await db.query(`SELECT ${goalColumns} FROM goals WHERE id=$1`, [id])).rows[0],
    );
  });
  // #757: replaces a goal; the list judges it again from the saved sets on the next read.
  app.put('/api/goals/:id', async (req, res) => {
    const id = parseId(req.params.id, 'goal');
    const g = goalSchema.parse(req.body);
    const saved = await inTransaction(pool, async (client) => {
      const before = (
        await client.query(`SELECT ${goalColumns} FROM goals WHERE id=$1 FOR UPDATE`, [id])
      ).rows[0];
      if (!before) return null;
      const after = (
        await client.query(
          `UPDATE goals SET exercise=$1, target_weight=$2, target_reps=$3, start_date=$4, deadline=$5
           WHERE id=$6 RETURNING ${goalColumns}`,
          [g.exercise, g.target_weight, g.target_reps, g.start_date, g.deadline, id],
        )
      ).rows[0];
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'update',
        entity: 'goal',
        entityId: id,
        before,
        after,
      });
      return after;
    });
    if (!saved) sendError(res, 404, 'Goal not found');
    else res.json(saved);
  });
  app.delete('/api/goals/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM goals WHERE id=$1', [parseId(req.params.id, 'goal')]);
    // #172: a missing goal answers in the shared `{ error }` shape like every other 404.
    if (!r.rowCount) {
      sendError(res, 404, 'Goal not found');
      return;
    }
    res.json({ ok: true });
  });
}
