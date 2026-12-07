import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenApp } from './listen.js';

// The answer body is untyped JSON, as in the other integration tests.
export type Call = (
  path: string,
  method?: string,
  body?: unknown,
) => Promise<{ status: number; data: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Runs `fn` with a `call` helper against the real app and the test database (#596); cleans up afterwards. */
export async function withApp(fn: (call: Call, pool: Pool) => Promise<void>) {
  const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
  const server = await listenApp(createApp(pool));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('server');
    const call: Call = async (path, method = 'GET', body) => {
      const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      return { status: response.status, data: text ? JSON.parse(text) : null };
    };
    await fn(call, pool);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}
