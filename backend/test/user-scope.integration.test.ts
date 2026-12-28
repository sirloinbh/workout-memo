import assert from 'node:assert/strict';
import { test } from 'node:test';

import type express from 'express';
import { Client, Pool } from 'pg';

import { createApp } from '../src/app.js';
import { dbIsolated, scopedPool } from '../src/user-scope.js';
import { createPushService } from '../src/web-push.js';
import { createWeeklySummary } from '../src/weekly-summary.js';
import { listenApp } from './listen.js';

const url = process.env['TEST_DATABASE_URL'];

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};

async function withUsers(
  pool: Pool,
  access: { ownerUserId: string | undefined; isolated: boolean },
  run: (
    call: (user: string, path: string, method?: string, body?: unknown) => Promise<Response>,
  ) => Promise<void>,
) {
  const server = await listenApp(createApp(pool, { auth: asHeader, access }));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run((user, path, method = 'GET', body) =>
      fetch(`http://127.0.0.1:${String(address.port)}${path}`, {
        method,
        headers: { 'x-test-user': user, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

// Tables that stay shared on purpose.
const shared = [
  'schema_migrations',
  'brands',
  'official_machine_weights',
  'web_vitals',
  'goal_settings',
  'goal_metrics',
  'goal_links',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
];

// #573 and project-standards#1321: with the database role that row-level security applies to, one user cannot read,
// change or back up another user's rows. Needs a test DB where this role may create roles.
test(
  'one user cannot reach another user’s rows, and a non-owner is refused while the role skips row-level security',
  { skip: !url },
  async (t) => {
    const role = `ul_${String(process.pid)}`;
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const rolePool = new Pool({ connectionString: roleUrl.toString() });
    const ownerPool = new Pool({ connectionString: url });
    t.after(async () => {
      await ownerPool.query(`DELETE FROM workouts WHERE user_id IN ('user-a', 'user-b')`);
      for (const table of ['push_subscriptions', 'weekly_summary_settings'])
        await ownerPool.query(`DELETE FROM ${table} WHERE user_id IN ('user-a', 'user-b')`);
      await rolePool.end();
      await ownerPool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.end();
    });

    assert.equal(await dbIsolated(rolePool), true);
    assert.equal(await dbIsolated(ownerPool), false);

    // Every table is shared on purpose or has a user_id with a forced policy.
    const { rows: tables } = await ownerPool.query<{
      name: string;
      scoped: boolean;
      forced: boolean;
    }>(
      `SELECT c.relname AS name,
              EXISTS (SELECT 1 FROM information_schema.columns k
                      WHERE k.table_schema = 'public' AND k.table_name = c.relname AND k.column_name = 'user_id') AS scoped,
              c.relforcerowsecurity AS forced
       FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`,
    );
    for (const table of tables) {
      if (shared.includes(table.name)) continue;
      assert.deepEqual([table.scoped, table.forced], [true, true], `${table.name} must be scoped`);
    }

    // A workout of user A, written as user A.
    const client = await rolePool.connect();
    try {
      await client.query(`SELECT set_config('app.user_id', 'user-a', false)`);
      await client.query(
        `INSERT INTO workouts (date, title) VALUES ('2026-01-01', 'A-only-workout')`,
      );
    } finally {
      await client.query('RESET app.user_id');
      client.release();
    }

    // #765: the push tables, and the weekly job that has to reach every user who turned it on.
    const scoped = scopedPool(rolePool);
    const sent: string[] = [];
    const push = createPushService(scoped, {
      config: { publicKey: 'p', privateKey: 'q', subject: 'mailto:a@example.com' },
      send: async (s) => void sent.push(s.endpoint),
    });
    const weekly = createWeeklySummary(scoped, push, {
      now: () => Date.parse('2026-01-04T12:00:00Z'),
    });
    const device = {
      endpoint: 'https://push.example/send/a',
      keys: { p256dh: 'p256dh', auth: 'auth' },
    };
    await ownerPool.query(
      `INSERT INTO sets(workout_id, exercise, weight, reps, position, completed, user_id)
       SELECT id, 'Squat', 100, 5, 0, true, 'user-a' FROM workouts WHERE title = 'A-only-workout'`,
    );
    await push.saveSubscription('user-a', device);
    await weekly.setEnabled('user-a', true);
    assert.equal((await rolePool.query('SELECT 1 FROM push_subscriptions')).rowCount, 0);
    assert.equal((await rolePool.query('SELECT 1 FROM weekly_summary_settings')).rowCount, 0);
    await push.deleteSubscription('user-b', device.endpoint);
    assert.equal(await weekly.isEnabled('user-b'), false);
    assert.equal(await weekly.sendDue(), 1);
    assert.deepEqual(sent, [device.endpoint]);
    assert.equal(await weekly.sendDue(), 0);
    // The same browser saved by another account moves to it.
    await push.saveSubscription('user-b', device);
    assert.deepEqual(
      (
        await ownerPool.query('SELECT user_id FROM push_subscriptions WHERE endpoint=$1', [
          device.endpoint,
        ])
      ).rows,
      [{ user_id: 'user-b' }],
    );

    // Isolated database: every user is let in and sees only their own rows.
    await withUsers(rolePool, { ownerUserId: 'owner', isolated: true }, async (call) => {
      const a = JSON.stringify(
        await (await call('user-a', '/api/workouts?from=2026-01-01&to=2026-01-31')).json(),
      );
      assert.match(a, /A-only-workout/);
      const b = JSON.stringify(
        await (await call('user-b', '/api/workouts?from=2026-01-01&to=2026-01-31')).json(),
      );
      assert.doesNotMatch(b, /A-only-workout/);
      // B's backup and CSV export hold none of A's rows.
      const backupOfB = await call('user-b', '/api/backup');
      assert.equal(backupOfB.status, 200);
      const fileOfB = await backupOfB.text();
      assert.doesNotMatch(fileOfB, /A-only-workout/);
      // The Level data is the owner's: it is not in B's file, and B's preview does not touch it.
      assert.equal('level' in (JSON.parse(fileOfB) as { data: object }).data, false);
      const fileOfOwner = (await (await call('owner', '/api/backup')).json()) as { data: object };
      assert.equal('level' in fileOfOwner.data, true);
      const preview = await call('user-b', '/api/backup/preview', 'POST', { backup: fileOfOwner });
      assert.equal(preview.status, 200);
      const summary = (await preview.json()) as {
        tables: { level: Record<string, number> };
        conflicts: string[];
      };
      assert.deepEqual(summary.tables.level, { added: 0, skipped: 0, conflicts: 0, deleted: 0 });
      assert.equal(
        summary.conflicts.some((line) => line.startsWith('Level')),
        false,
      );
      const csvOfB = await call('user-b', '/api/export/workouts.csv');
      assert.doesNotMatch(await csvOfB.text(), /A-only-workout/);
      assert.match(
        await (await call('user-a', '/api/export/workouts.csv')).text(),
        /A-only-workout/,
      );
      // The Level menu and the whole-file restore are the owner's alone.
      for (const [path, method] of [
        ['/api/level', 'GET'],
        ['/api/LEVEL', 'GET'],
        ['/api/backup/restore', 'POST'],
        ['/api/backup/RESTORE', 'POST'],
      ] as const) {
        assert.equal((await call('user-b', path, method)).status, 403, path);
      }
    });

    // The role skips row-level security (today's deploy): only the owner is let in.
    await withUsers(ownerPool, { ownerUserId: 'owner', isolated: false }, async (call) => {
      assert.equal(
        (await call('user-a', '/api/workouts?from=2026-01-01&to=2026-01-31')).status,
        403,
      );
      assert.equal(
        (await call('owner', '/api/workouts?from=2026-01-01&to=2026-01-31')).status,
        200,
      );
      assert.equal((await call('owner', '/api/health')).status, 200);
    });
  },
);
