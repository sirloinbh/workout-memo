import type express from 'express';
import type { Pool } from 'pg';

import { type CardioGoalSession, judgeCardioGoal, suggestCardioGoal } from '../cardio-goals.js';
import { type CardioGoal, cardioGoalSchema } from '../domain.js';
import { auditContext, writeAudit } from '../standard/audit.js';
import { parseId, sendError } from '../standard/http.js';
import { sendCreated } from '../store/create-once.js';
import { inTransaction } from '../transaction.js';

// #116: cardio goals beside the strength goals of routes/goals.ts. The server judges them on
// every read from the stored sessions, like the strength goals' `achieved`.
const goalColumns = `id, goal_type, kind, period, target_distance_km::float8 AS target_distance_km,
  target_duration_sec, target_count, start_date, deadline, created_at`;
const goalFields =
  'goal_type, kind, period, target_distance_km, target_duration_sec, target_count, start_date, deadline';
/** The values of one goal in the order of `goalFields`. */
const goalValues = (g: CardioGoal) => [
  g.goal_type,
  g.kind,
  g.period,
  g.target_distance_km,
  g.target_duration_sec,
  g.target_count,
  g.start_date,
  g.deadline,
];
type StoredGoal = CardioGoal & { id: number; created_at: string };

export function registerCardioGoalRoutes(app: express.Express, pool: Pool, today: () => string) {
  app.get('/api/cardio-goals', async (_req, res) => {
    const goals = (
      await pool.query<StoredGoal>(
        `SELECT ${goalColumns} FROM cardio_goals ORDER BY deadline, id DESC`,
      )
    ).rows;
    const day = today();
    // One read for every goal, limited to the sessions inside some goal's own dates (start up to the
    // deadline or today, Seoul): a session outside every window never counts toward any goal (#369).
    const sessions = goals.length
      ? (
          await pool.query<CardioGoalSession>(
            `SELECT date, kind, duration_sec, distance_km::float8 AS distance_km FROM cardio_sessions c
             WHERE date <= $3 AND EXISTS (
               SELECT 1 FROM unnest($1::date[], $2::date[]) AS g(start_date, deadline)
               WHERE c.date BETWEEN g.start_date AND g.deadline)`,
            [goals.map((g) => g.start_date), goals.map((g) => g.deadline), day],
          )
        ).rows
      : [];
    res.json(goals.map((g) => ({ ...g, ...judgeCardioGoal(g, sessions, day) })));
  });
  app.post('/api/cardio-goals', async (req, res) => {
    const g = cardioGoalSchema.parse(req.body);
    await sendCreated(
      pool,
      req,
      res,
      g,
      async (db) =>
        (
          await db.query(
            `INSERT INTO cardio_goals(${goalFields}) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${goalColumns}`,
            goalValues(g),
          )
        ).rows[0],
      async (db, id) =>
        (await db.query(`SELECT ${goalColumns} FROM cardio_goals WHERE id=$1`, [id])).rows[0],
    );
  });
  // #757: replaces a goal; the list judges it again on the next read.
  app.put('/api/cardio-goals/:id', async (req, res) => {
    const id = parseId(req.params.id, 'cardio goal');
    const g = cardioGoalSchema.parse(req.body);
    const saved = await inTransaction(pool, async (client) => {
      const before = (
        await client.query(`SELECT ${goalColumns} FROM cardio_goals WHERE id=$1 FOR UPDATE`, [id])
      ).rows[0];
      if (!before) return null;
      const after = (
        await client.query(
          `UPDATE cardio_goals SET (${goalFields}) = ($1,$2,$3,$4,$5,$6,$7,$8) WHERE id=$9 RETURNING ${goalColumns}`,
          [...goalValues(g), id],
        )
      ).rows[0];
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'update',
        entity: 'cardio_goal',
        entityId: id,
        before,
        after,
      });
      return after;
    });
    if (!saved) sendError(res, 404, 'Cardio goal not found');
    else res.json(saved);
  });
  // #251: the next goal after this one, computed and never stored (like GET /api/goal-suggestion).
  // The screen offers it only on an achieved goal; `suggestion` is null past the allowed range.
  app.get('/api/cardio-goals/:id/suggestion', async (req, res) => {
    const goal = (
      await pool.query<StoredGoal>(`SELECT ${goalColumns} FROM cardio_goals WHERE id=$1`, [
        parseId(req.params.id, 'cardio goal'),
      ])
    ).rows[0];
    if (!goal) {
      sendError(res, 404, 'Cardio goal not found');
      return;
    }
    const { id: _id, created_at: _created, ...input } = goal;
    res.json({ goal_id: goal.id, suggestion: suggestCardioGoal(input, today()) });
  });
  app.delete('/api/cardio-goals/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM cardio_goals WHERE id=$1', [
      parseId(req.params.id, 'cardio goal'),
    ]);
    if (!r.rowCount) {
      sendError(res, 404, 'Cardio goal not found');
      return;
    }
    res.json({ ok: true });
  });
}
