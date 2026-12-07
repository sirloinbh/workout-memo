import type { Pool, PoolClient } from 'pg';

import { withTransaction } from './standard/db.js';

class RollBack<T> {
  constructor(readonly result: T) {}
}

/**
 * Runs `run` in one transaction (BEGIN, COMMIT and ROLLBACK are in the managed withTransaction). It commits unless
 * `commit` says otherwise for the result (then it rolls back and still returns the result) or `run` throws.
 * `setup` runs first, e.g. a SET TRANSACTION for a read snapshot.
 */
export async function inTransaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
  options: { commit?: (result: T) => boolean; setup?: string } = {},
): Promise<T> {
  try {
    return await withTransaction(pool, async (client: PoolClient) => {
      if (options.setup) await client.query(options.setup);
      const result = await run(client);
      if (options.commit && !options.commit(result)) throw new RollBack(result);
      return result;
    });
  } catch (error) {
    if (error instanceof RollBack) return error.result as T;
    throw error;
  }
}

const retryable = new Set(['40P01', '40001']); // deadlock detected, serialization failure

/**
 * #663: runs a whole transaction again when PostgreSQL aborts it as a deadlock victim or a serialization failure.
 * The aborted transaction was rolled back completely, so running `run` again from the start is safe. Use it only for
 * a `run` that starts its own transaction and has no effect outside the database.
 */
export async function retryOnConflict<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (attempt >= attempts || typeof code !== 'string' || !retryable.has(code)) throw error;
    }
  }
}
