import { Pool } from 'pg';

import { createApp } from './app.js';
import { listenHost, sharedAuth } from './standard/auth.js';
import { createPool } from './standard/db.js';
import { accessFromEnv, scopedPool } from './user-scope.js';
import { createPushService, pushConfigFromEnv } from './web-push.js';
import { createWeeklySummary } from './weekly-summary.js';

const auth = sharedAuth();
const port = Number(process.env['PORT'] ?? 3101);
// 127.0.0.1 when the sign-in is off (local run), so the open API is not reachable from the network (#898).
const host = listenHost(auth !== undefined);
const pool = createPool(new Pool({ connectionString: process.env['DATABASE_URL'] }));
// With the sign-in on, who may use the API depends on whether the database role keeps users apart (#573).
const access = auth ? await accessFromEnv(pool) : undefined;
// #260: Web Push (the weekly summary) is on only when the VAPID keys are set (docs/deployment.md).
// #573, #765: the push and summary code names the user of each query, so both use the pool that follows it.
const userPool = auth ? scopedPool(pool) : pool;
const push = createPushService(userPool, { config: pushConfigFromEnv() });
// #485: the Sunday 21:00 weekly summary push, sent only to users who turned it on.
const weekly = createWeeklySummary(userPool, push);
const stopWeekly = weekly.start();
const server = createApp(pool, {
  auth,
  access,
  push,
  weeklySummary: weekly,
  toolsPublicKey: process.env['AI_TOOLS_PUBLIC_KEY'],
}).listen(port, host, () => console.log(`API http://${host}:${port}`));
process.on('SIGTERM', () => {
  // #361: wait for a running push send before the pool ends, so a weekly summary push is not lost.
  const pushStopped = Promise.all([push.stop(), stopWeekly()]);
  server.close(() => {
    void pushStopped.then(() => pool.end());
  });
});
