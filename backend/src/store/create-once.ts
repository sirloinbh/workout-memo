import { createHash } from 'node:crypto';

import type express from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { inTransaction } from '../transaction.js';
import type { Db } from './db.js';
import { findRetry } from './workouts.js';

/**
 * #758: one create that a repeated request with the same `Idempotency-Key` does not run again. `input` is the checked
 * body. The key is stored in the transaction of the insert, with the id only: a repeat reads the record again, so
 * nothing the user typed is kept twice. Without a key it is a plain insert.
 */
export async function sendCreated<T extends { id: number }>(
  pool: Pool,
  req: express.Request,
  res: express.Response,
  input: unknown,
  insert: (db: Db) => Promise<T>,
  read: (db: Db, id: number) => Promise<T | undefined>,
) {
  const key = req.get('Idempotency-Key');
  if (key !== undefined) z.guid().parse(key);
  const reply = await inTransaction(
    pool,
    async (client): Promise<{ status: number; body: unknown }> => {
      if (key === undefined) return { status: 201, body: await insert(client) };
      const fingerprint = createHash('sha256')
        .update(JSON.stringify(['post', req.path, input]))
        .digest('hex');
      const replay = await findRetry(client, key, fingerprint);
      if (replay && replay.status >= 400) return replay;
      if (replay) {
        const saved = await read(client, (replay.body as { id: number }).id);
        return saved
          ? { status: replay.status, body: saved }
          : { status: 409, body: { error: 'This record was already saved, and deleted later.' } };
      }
      const created = await insert(client);
      await client.query(
        'INSERT INTO workout_requests(key,fingerprint,status,response) VALUES($1,$2,201,$3)',
        [key, fingerprint, { id: created.id }],
      );
      return { status: 201, body: created };
    },
    { commit: (r) => r.status < 400 },
  );
  res.status(reply.status).json(reply.body);
}
