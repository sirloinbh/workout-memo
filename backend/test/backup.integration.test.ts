import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import type { Backup, RestoreSummary } from '../src/backup.js';
import { at } from './at.js';
import { parseCsv } from './csv-reader.js';
import { listenApp } from './listen.js';
import { routineInput } from './routine-fixture.js';

// Restore in "replace" mode deletes every row. Each scenario therefore runs in its own
// PostgreSQL schema inside the dedicated test DB so concurrently running test files keep
// their data. Schemas are dropped in finally; no real backup file is read or written.
const url = process.env['TEST_DATABASE_URL'];
const migrations = new URL('../../database/migrations/', import.meta.url);
type Api = (
  path: string,
  method?: string,
  body?: unknown,
  raw?: string,
) => Promise<{ status: number; data: Data; text: string; headers: Headers }>;
// Every JSON response of these endpoints is one of these shapes.
type Data = Backup & RestoreSummary & { id: number; error: string };
type Db = {
  pool: Pool;
  api: Api;
  base: string;
  count: () => Promise<Record<string, number>>;
};

async function isolated(run: (...dbs: Db[]) => Promise<void>, n = 1, wrap?: (p: Pool) => Pool) {
  const admin = new Pool({ connectionString: url });
  const created: {
    schema: string;
    pool: Pool;
    server: ReturnType<ReturnType<typeof createApp>['listen']>;
  }[] = [];
  try {
    const dbs: Db[] = [];
    for (let i = 0; i < n; i++) {
      const schema = 'backup33_' + randomUUID().replaceAll('-', '');
      await admin.query(`CREATE SCHEMA ${schema}`);
      const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
      const files = readdirSync(migrations)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      for (const file of files) await pool.query(readFileSync(new URL(file, migrations), 'utf8'));
      const server = await listenApp(createApp(wrap && i === 0 ? wrap(pool) : pool));
      created.push({ schema, pool, server });
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const api: Api = async (path, method = 'GET', body, raw) => {
        const payload = raw ?? (body === undefined ? undefined : JSON.stringify(body));
        const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          ...(payload === undefined ? {} : { body: payload }),
        });
        // Keep the BOM: response.text() would silently strip it.
        const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
          await response.arrayBuffer(),
        );
        let data = null as unknown as Data;
        if (response.headers.get('content-type')?.includes('application/json'))
          data = JSON.parse(text);
        return { status: response.status, data, text, headers: response.headers };
      };
      const count = async () => {
        const out: Record<string, number> = {};
        for (const table of [
          'brands',
          'machines',
          'workouts',
          'sets',
          'goals',
          'routines',
          'cardio_sessions',
          'cardio_goals',
        ])
          out[table] = (await pool.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
        return out;
      };
      dbs.push({ pool, api, count, base: `http://127.0.0.1:${address.port}` });
    }
    await run(...dbs);
  } finally {
    for (const { schema, pool, server } of created) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.end();
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    }
    await admin.end();
  }
}

const tricky = 'Comma, "quote"\nLine break text';
async function seed(api: Api) {
  const brands = (await api('/brands')).data as unknown as { id: number; name: string }[];
  const arsenal = brands.find((b) => b.name === 'Arsenal Strength')!;
  const hammer = brands.find((b) => b.name === 'Hammer Strength')!;
  const press = await api('/machines', 'POST', {
    brand_id: arsenal.id,
    name: 'Leg Press',
    base_weight: null,
    notes: 'Base weight unconfirmed',
    single_joint: true,
  });
  const row = await api('/machines', 'POST', {
    brand_id: hammer.id,
    name: 'Iso Row, "Wide"',
    base_weight: 20.5,
    notes: '',
  });
  assert.equal(press.status, 201);
  assert.equal(row.status, 201);
  const first = await api('/workouts', 'POST', {
    date: '2024-02-29',
    title: '=SUM(A1) Legs',
    notes: tricky,
    feedback: 'hard',
    sets: [
      { exercise: 'Leg Press', machine_id: press.data.id, weight: 100.25, reps: 10, notes: '' },
      { exercise: 'Leg Press', machine_id: press.data.id, weight: 120, reps: 8, notes: '+Hard' },
      { exercise: 'Bodyweight Squat', machine_id: null, weight: 0, reps: 20, notes: tricky },
    ],
  });
  const second = await api('/workouts', 'POST', {
    date: '2024-03-01',
    title: '등',
    notes: '',
    sets: [{ exercise: 'Row', machine_id: row.data.id, weight: 60.5, reps: 12, notes: '' }],
  });
  // Two identical sessions on the same day are both real records and must both survive.
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await api('/workouts', 'POST', {
          date: '2024-03-02',
          title: 'Reps',
          notes: '',
          sets: [{ exercise: 'Curl', machine_id: null, weight: 10, reps: 10, notes: '' }],
        })
      ).status,
      201,
    );
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(
    (
      await api('/goals', 'POST', {
        exercise: 'Leg Press',
        target_weight: 150.5,
        target_reps: 5,
        start_date: '2024-02-01',
        deadline: '2024-06-30',
      })
    ).status,
    201,
  );
  assert.equal((await api('/routines', 'POST', routineInput(2))).status, 201);
  // #114: an imported session linked to the first workout and a manual one without distance.
  assert.equal((await api('/cardio-sessions', 'POST', garminRun(first.data.id))).status, 201);
  assert.equal(
    (
      await api('/cardio-sessions', 'POST', {
        date: '2024-03-01',
        kind: 'indoor_cycling',
        duration_sec: 1200,
        memo: tricky,
      })
    ).status,
    201,
  );
  // #253: a weekly running distance and a 5 km time record.
  for (const goal of cardioGoals)
    assert.equal((await api('/cardio-goals', 'POST', goal)).status, 201);
}
const cardioGoals = [
  {
    goal_type: 'distance',
    kind: 'running',
    period: 'week',
    target_distance_km: 15.5,
    start_date: '2024-02-05',
    deadline: '2024-03-31',
  },
  {
    goal_type: 'record_time',
    kind: 'running',
    target_distance_km: 5,
    target_duration_sec: 1800,
    start_date: '2024-02-01',
    deadline: '2024-12-31',
  },
];
const garminRun = (workoutId: number | null) => ({
  date: '2024-02-29',
  start_time: '06:45',
  kind: 'running',
  duration_sec: 1800,
  distance_km: 5.25,
  avg_heart_rate: 150,
  max_heart_rate: 172,
  effort: 'hard',
  workout_id: workoutId,
  source: 'garmin',
  external_id: 'g-100',
  memo: '=HYPERLINK("x")',
});

// Compare content without database ids, resolving every reference to natural keys.
function normalize(backup: Backup) {
  const brand = new Map(backup.data.brands.map((b) => [b.id, b.name]));
  const machine = new Map(
    backup.data.machines.map((m) => [m.id, `${brand.get(m.brand_id)}/${m.name}`]),
  );
  const workout = new Map(backup.data.workouts.map((w) => [w.id, `${w.date}/${w.title}`]));
  const sort = (list: unknown[]) => list.map((x) => JSON.stringify(x)).sort();
  return {
    brands: sort(backup.data.brands.map((b) => b.name)),
    machines: sort(
      backup.data.machines.map((m) => ({
        key: machine.get(m.id),
        base_weight: m.base_weight,
        notes: m.notes,
        single_joint: m.single_joint,
      })),
    ),
    workouts: sort(
      backup.data.workouts.map((w) => ({
        date: w.date,
        title: w.title,
        notes: w.notes,
        feedback: w.feedback,
        created_at: w.created_at,
        sets: w.sets.map((s) => ({
          ...s,
          machine_id: s.machine_id === null ? null : machine.get(s.machine_id),
        })),
      })),
    ),
    goals: sort(backup.data.goals.map((g) => ({ ...g, id: 0 }))),
    routines: sort(backup.data.routines.map((r) => ({ ...r, id: 0 }))),
    // #114: links resolve to the workout's date and title.
    cardio_sessions: sort(
      backup.data.cardio_sessions.map((c) => ({
        ...c,
        id: 0,
        workout_id: c.workout_id === null ? null : workout.get(c.workout_id),
      })),
    ),
    cardio_goals: sort(backup.data.cardio_goals.map((g) => ({ ...g, id: 0 }))),
  };
}

const skip = !url;

test(
  'backup export → restore into an empty DB is equivalent and repeat restores skip identical duplicates',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seed(source.api);
      const exported = await source.api('/backup');
      assert.equal(exported.status, 200);
      assert.match(
        exported.headers.get('content-disposition') ?? '',
        /attachment; filename="?workout-memo-backup-\d{4}-\d{2}-\d{2}\.json"?$/,
      );
      const backup = exported.data;
      assert.equal(backup.format, 'workout-memo-backup');
      assert.equal(backup.version, 5);
      assert.equal(backup.data.workouts.length, 4);
      assert.equal(at(backup.data.workouts, 0).sets.length, 3, 'Sets nest inside their workout');
      assert.equal(
        at(at(backup.data.workouts, 0).sets, 0).weight,
        100.25,
        'Total kg is a JSON number',
      );
      assert.ok(
        backup.data.machines.some((m) => m.base_weight === null),
        'Unknown base weight stays null',
      );
      assert.equal('workout_requests' in backup.data, false);
      assert.ok(
        backup.data.machines.some((m) => m.single_joint),
        'single-joint flag is exported (#84)',
      );

      const before = await target.count();
      const preview = await target.api('/backup/preview', 'POST', { mode: 'merge', backup });
      assert.equal(preview.status, 200);
      assert.deepEqual(preview.data.tables.workouts, {
        added: 4,
        skipped: 0,
        conflicts: 0,
        deleted: 0,
      });
      assert.deepEqual(preview.data.tables.sets, {
        added: 6,
        skipped: 0,
        conflicts: 0,
        deleted: 0,
      });
      assert.equal(preview.data.tables.machines.added, 2);
      assert.equal(preview.data.tables.brands.added, 0, 'Seeded brands are matched by name');
      assert.equal(preview.data.tables.brands.skipped, backup.data.brands.length);
      assert.equal(preview.data.tables.goals.added, 1);
      assert.equal(preview.data.tables.routines.added, 1);
      assert.deepEqual(preview.data.tables.cardio_sessions, {
        added: 2,
        skipped: 0,
        conflicts: 0,
        deleted: 0,
      });
      assert.equal(backup.data.cardio_sessions.length, 2);
      const run = backup.data.cardio_sessions.find((c) => c.source === 'garmin')!;
      assert.equal(run.start_time, '06:45', 'TIME is exported as HH:MM');
      assert.equal(run.distance_km, 5.25, 'Distance is a JSON number');
      assert.equal(
        run.workout_id,
        at(backup.data.workouts, 0).id,
        'The workout link is a backup id',
      );
      assert.equal(preview.data.dry_run, true);
      assert.deepEqual(await target.count(), before, 'Preview never writes');

      const restored = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(restored.status, 200);
      assert.equal(restored.data.dry_run, false);
      assert.deepEqual(restored.data.tables, preview.data.tables, 'Preview matches the real run');
      const roundTrip = (await target.api('/backup')).data;
      assert.deepEqual(normalize(roundTrip), normalize(backup));
      // Restored workouts are fresh records for optimistic locking and stay editable.
      const listed = await target.api('/workouts?from=2024-01-01&to=2024-12-31');
      assert.ok((listed.data as unknown as { version: number }[]).every((w) => w.version === 1));
      // Goal evaluation works on restored sets.
      assert.equal(
        at((await target.api('/goals')).data as unknown as { achieved: boolean }[], 0).achieved,
        false,
      );

      // Same backup again: add-only mode changes nothing.
      const after = await target.count();
      const again = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(again.status, 200);
      for (const table of [
        'brands',
        'machines',
        'workouts',
        'goals',
        'routines',
        'cardio_sessions',
        'cardio_goals',
      ] as const)
        assert.equal(again.data.tables[table].added, 0, `${table} not duplicated`);
      assert.equal(again.data.tables.workouts.skipped, 4);
      assert.equal(again.data.tables.cardio_sessions.skipped, 2);
      assert.equal(again.data.tables.cardio_goals.skipped, 2);
      // The restored link points to the restored workout, not to the source's id.
      const linked = await target.pool.query(
        "SELECT w.title FROM cardio_sessions c JOIN workouts w ON w.id=c.workout_id WHERE c.external_id='g-100'",
      );
      assert.equal(linked.rows[0].title, '=SUM(A1) Legs');
      assert.deepEqual(await target.count(), after);
      // Restoring into the source itself is also a no-op.
      const self = await source.api('/backup/restore', 'POST', { backup });
      assert.equal(self.status, 200);
      assert.equal(self.data.mode, 'merge', 'Add-only is the default');
      assert.equal(self.data.tables.workouts.added, 0);

      // The CSV of both databases reads back the same values apart from local ids.
      const strip = (csv: string) =>
        parseCsv(csv)
          .map((r) => [...r.slice(1, 10), ...r.slice(11)])
          .sort();
      assert.deepEqual(
        strip((await target.api('/export/workouts.csv')).text),
        strip((await source.api('/export/workouts.csv')).text),
      );
    }, 2);
  },
);

test(
  'merge keeps an existing machine on conflict and links restored sets to it',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seed(source.api);
      const backup = (await source.api('/backup')).data;
      const brands = (await target.api('/brands')).data as unknown as {
        id: number;
        name: string;
      }[];
      const existing = await target.api('/machines', 'POST', {
        brand_id: brands.find((b) => b.name === 'Arsenal Strength')!.id,
        name: 'Leg Press',
        base_weight: 35,
        notes: 'On-site check',
      });
      const result = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(result.status, 200);
      assert.equal(result.data.tables.machines.conflicts, 1);
      assert.equal(result.data.tables.machines.added, 1);
      assert.match(result.data.conflicts.join('\n'), /Arsenal Strength \/ Leg Press/);
      const machine = await target.pool.query('SELECT * FROM machines WHERE id=$1', [
        existing.data.id,
      ]);
      assert.equal(Number(machine.rows[0].base_weight), 35, 'Existing value is not overwritten');
      assert.equal(machine.rows[0].notes, 'On-site check');
      const linked = await target.pool.query(
        "SELECT count(*)::int n FROM sets WHERE machine_id=$1 AND exercise='Leg Press'",
        [existing.data.id],
      );
      assert.equal(linked.rows[0].n, 2);
    }, 2);
  },
);

test(
  'replace requires the typed confirmation and then mirrors the backup exactly',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seed(source.api);
      const backup = (await source.api('/backup')).data;
      const extra = await target.api('/workouts', 'POST', {
        date: '2025-01-01',
        title: 'Records only in the target',
        notes: '',
        sets: [{ exercise: 'Bench', machine_id: null, weight: 50, reps: 5, notes: '' }],
      });
      assert.equal(extra.status, 201);
      const before = await target.count();
      for (const confirm of [undefined, '', 'REPLACE ALL', 'replace']) {
        const refused = await target.api('/backup/restore', 'POST', {
          mode: 'replace',
          backup,
          confirm,
        });
        assert.equal(refused.status, 400);
        assert.match(refused.data.error, /Replace all/);
      }
      assert.deepEqual(await target.count(), before, 'Nothing is deleted without confirmation');

      const preview = await target.api('/backup/preview', 'POST', { mode: 'replace', backup });
      assert.equal(preview.status, 200, 'Preview needs no confirmation');
      assert.equal(preview.data.tables.workouts.deleted, 1);
      assert.equal(preview.data.tables.sets.deleted, 1);
      assert.equal(preview.data.tables.brands.deleted, 0, 'Brands are shared and stay (#746)');
      assert.deepEqual(await target.count(), before);

      const replaced = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        backup,
        confirm: 'Replace all',
      });
      assert.equal(replaced.status, 200);
      assert.deepEqual(replaced.data.tables, preview.data.tables);
      assert.deepEqual(normalize((await target.api('/backup')).data), normalize(backup));
      assert.equal(
        (await target.pool.query("SELECT 1 FROM workouts WHERE title='Records only in the target'"))
          .rowCount,
        0,
      );
    }, 2);
  },
);

test(
  'invalid, unsupported, inconsistent or oversized backups are rejected without changes',
  { skip },
  async () => {
    await isolated(async (db) => {
      await seed(db.api);
      const backup = (await db.api('/backup')).data;
      const before = await db.count();
      const cases: [string, unknown, RegExp, number?, string?][] = [
        [
          'corrupted JSON',
          undefined,
          /Request body is not valid JSON/,
          400,
          '{"mode":"merge","backup":{',
        ],
        ['other format', { ...backup, format: 'strong-app' }, /Not a Workout Memo backup file/],
        ['unsupported version', { ...backup, version: 99 }, /Unsupported backup version/],
        ['missing data', { ...backup, data: undefined }, /data/],
        [
          'unknown machine reference',
          structuredClone({
            ...backup,
            data: {
              ...backup.data,
              workouts: backup.data.workouts.map((w, i) =>
                i === 0 ? { ...w, sets: [{ ...w.sets[0], machine_id: 999999 }] } : w,
              ),
            },
          }),
          /machine 999999/,
        ],
        [
          'unknown brand reference',
          {
            ...backup,
            data: {
              ...backup.data,
              machines: backup.data.machines.map((m) => ({ ...m, brand_id: 888888 })),
            },
          },
          /brand 888888/,
        ],
        [
          'duplicate ids',
          {
            ...backup,
            data: { ...backup.data, goals: [...backup.data.goals, ...backup.data.goals] },
          },
          /duplicate id/,
        ],
      ];
      for (const [name, value, pattern, status = 400, raw] of cases) {
        for (const path of ['/backup/preview', '/backup/restore']) {
          const result = await db.api(path, 'POST', { mode: 'merge', backup: value }, raw);
          assert.equal(result.status, status, `${name} ${path}`);
          assert.match(result.data.error, pattern, name);
        }
      }
      const huge = 'x'.repeat(10 * 1024 * 1024 + 70 * 1024);
      const tooBig = await db.api(
        '/backup/restore',
        'POST',
        undefined,
        JSON.stringify({ backup: { pad: huge } }),
      );
      assert.equal(tooBig.status, 413);
      assert.match(tooBig.data.error, /10 MB/);
      const bad = await db.api('/backup/restore', 'POST', { mode: 'everything', backup });
      assert.equal(bad.status, 400);
      assert.deepEqual(await db.count(), before);
    });
  },
);

for (const mode of ['merge', 'replace'] as const) {
  test(`a failure midway through a ${mode} restore rolls back every change`, { skip }, async () => {
    // Fail the goals insert, after brands/machines/workouts/sets (and deletes) already ran.
    const failing = (pool: Pool) =>
      new Proxy(pool, {
        get(target, prop) {
          if (prop !== 'connect') return Reflect.get(target, prop);
          return async () => {
            const client = await target.connect();
            return new Proxy(client, {
              get(c, p) {
                if (p !== 'query') return Reflect.get(c, p);
                return (text: unknown, ...rest: unknown[]) => {
                  if (typeof text === 'string' && text.startsWith('INSERT INTO goals'))
                    return Promise.reject(
                      Object.assign(Error('simulated failure'), { code: 'XX000' }),
                    );
                  return (c.query as (...a: unknown[]) => unknown).call(c, text, ...rest);
                };
              },
            });
          };
        },
      });
    await isolated(
      async (target, source) => {
        await seed(source.api);
        const backup = (await source.api('/backup')).data;
        await target.api('/workouts', 'POST', {
          date: '2025-01-01',
          title: 'Records that must be kept',
          notes: '',
          sets: [{ exercise: 'Bench', machine_id: null, weight: 50, reps: 5, notes: '' }],
        });
        const before = await target.count();
        const snapshot = normalize((await target.api('/backup')).data);
        const result = await target.api('/backup/restore', 'POST', {
          mode,
          backup,
          confirm: 'Replace all',
        });
        assert.equal(result.status, 500);
        assert.match(result.data.error, /rolled back/);
        assert.deepEqual(await target.count(), before);
        assert.deepEqual(normalize((await target.api('/backup')).data), snapshot);
      },
      2,
      failing,
    );
  });
}

// #744: the CSV says which sets were only planned, and its volume adds up to the volume of the app.
test('a planned set has no volume in the analysis CSV', { skip }, async () => {
  await isolated(async (db) => {
    const saved = await db.api('/workouts', 'POST', {
      date: '2024-03-05',
      title: 'Half done',
      notes: '',
      sets: [
        { exercise: 'Row', machine_id: null, weight: 60.5, reps: 10, notes: '', rpe: 8.5 },
        { exercise: 'Row', machine_id: null, weight: 70, reps: 10, notes: '', completed: false },
      ],
    });
    assert.equal(saved.status, 201);
    const rows = parseCsv((await db.api('/export/workouts.csv')).text);
    const column = (name: string) => rows.slice(1).map((row) => row[at(rows, 0).indexOf(name)]);
    assert.deepEqual(column('completed'), ['true', 'false']);
    assert.deepEqual(column('rpe'), ['8.5', '']);
    assert.deepEqual(column('volume_kg'), ['605', '']);
    const activity = (await db.api('/workouts/activity?from=2024-03-01&to=2024-03-31'))
      .data as unknown as { volume: number }[];
    assert.equal(
      column('volume_kg').reduce((sum, v) => sum + Number(v), 0),
      activity.reduce((sum, day) => sum + day.volume, 0),
    );
  });
});

test(
  'analysis CSV is UTF-8 with escaping, formula guards, NULL cells and an optional date range',
  { skip },
  async () => {
    await isolated(async (db) => {
      await seed(db.api);
      const csv = await db.api('/export/workouts.csv');
      assert.equal(csv.status, 200);
      assert.match(csv.headers.get('content-type') ?? '', /^text\/csv; charset=utf-8/);
      assert.match(
        csv.headers.get('content-disposition') ?? '',
        /attachment; filename="?workout-memo-workouts-\d{4}-\d{2}-\d{2}\.csv"?$/,
      );
      const rows = parseCsv(csv.text);
      assert.deepEqual(rows[0], [
        'workout_id',
        'date',
        'title',
        'workout_notes',
        'set_number',
        'exercise',
        'weight_kg',
        'reps',
        'volume_kg',
        'set_notes',
        'machine_id',
        'brand',
        'machine_name',
        'machine_base_weight_kg',
        'workout_feedback',
        'completed',
        'rpe',
      ]);
      assert.equal(rows.length, 1 + 6, 'One row per set');
      const col = (name: string) => at(rows, 0).indexOf(name);
      const first = at(rows, 1);
      assert.equal(first[col('date')], '2024-02-29');
      assert.equal(first[col('title')], "'=SUM(A1) Legs", 'Formula-like titles are neutralized');
      assert.equal(first[col('workout_notes')], tricky);
      assert.equal(first[col('set_number')], '1');
      assert.equal(first[col('weight_kg')], '100.25');
      assert.equal(first[col('volume_kg')], '1002.5');
      assert.equal(first[col('brand')], 'Arsenal Strength');
      assert.equal(
        first[col('machine_base_weight_kg')],
        '',
        'Unknown base weight is an empty cell',
      );
      assert.equal(at(rows, 2)[col('set_notes')], "'+Hard");
      const bodyweight = at(rows, 3);
      assert.equal(bodyweight[col('machine_id')], '');
      assert.equal(bodyweight[col('machine_name')], '');
      assert.equal(bodyweight[col('weight_kg')], '0');
      assert.equal(bodyweight[col('set_notes')], tricky);
      assert.equal(at(rows, 4)[col('machine_name')], 'Iso Row, "Wide"');
      assert.equal(at(rows, 4)[col('machine_base_weight_kg')], '20.5');
      // #83: workout feedback repeats on each set row; not recorded is an empty cell.
      assert.equal(first[col('workout_feedback')], 'hard');
      assert.equal(at(rows, 4)[col('workout_feedback')], '');
      const ranged = parseCsv(
        (await db.api('/export/workouts.csv?from=2024-03-01&to=2024-03-01')).text,
      );
      assert.equal(ranged.length, 2);
      assert.equal(at(ranged, 1)[col('title')], '등');
      assert.equal(
        (await db.api('/export/workouts.csv?from=2024-03-02&to=2024-03-01')).status,
        400,
      );
      assert.equal((await db.api('/export/workouts.csv?from=2024-02-30')).status, 400);
    });
  },
);

test('idempotency keys are not part of the backup', { skip }, async () => {
  await isolated(async (db) => {
    const key = randomUUID();
    const saved = await db.pool.query(
      "INSERT INTO workout_requests(key,fingerprint,status,response) VALUES($1,'f',201,'{}') RETURNING key",
      [key],
    );
    assert.equal(saved.rowCount, 1);
    const exported = await db.api('/backup');
    assert.equal(exported.text.includes(key), false);
    assert.deepEqual(Object.keys(exported.data.data).sort(), [
      'body_measurements',
      'brands',
      'cardio_goals',
      'cardio_sessions',
      'exercise_body_parts',
      'exercise_weight_step_history',
      'exercise_weight_steps',
      'goals',
      'level',
      'machines',
      'routine_rests',
      'routines',
      'workouts',
    ]);
  });
});

// Regression (#33 review): a retry key from before a replace must not replay the id of a
// workout the replace deleted, otherwise the client believes a lost save succeeded.
test(
  'a retried save after a replace restore never claims a deleted workout id',
  { skip },
  async () => {
    await isolated(async (db) => {
      const key = randomUUID();
      const body = {
        date: '2025-02-01',
        title: 'Save with lost response',
        notes: '',
        sets: [{ exercise: 'Bench', machine_id: null, weight: 60, reps: 5, notes: '' }],
      };
      const save = (k: string) =>
        fetchJson(db, '/workouts', 'POST', body, { 'Idempotency-Key': k });
      const first = await save(key);
      assert.equal(first.status, 201);
      const backup = (await db.api('/backup')).data;

      // Add-only restore keeps retry keys: nothing was deleted, the replay is still true.
      const merged = await db.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(merged.status, 200);
      const replay = await save(key);
      assert.equal(replay.data.id, first.data.id);

      const preview = await db.api('/backup/preview', 'POST', { mode: 'replace', backup });
      assert.equal(preview.status, 200);
      assert.equal(
        (await db.pool.query('SELECT 1 FROM workout_requests WHERE key=$1', [key])).rowCount,
        1,
        'Preview does not clear retry keys',
      );
      const replaced = await db.api('/backup/restore', 'POST', {
        mode: 'replace',
        backup,
        confirm: 'Replace all',
      });
      assert.equal(replaced.status, 200);
      const exists = await db.pool.query('SELECT 1 FROM workouts WHERE id=$1', [first.data.id]);
      assert.equal(exists.rowCount, 0, 'Replace re-created the workout under a new id');

      const retried = await save(key);
      assert.ok([200, 201].includes(retried.status));
      assert.notEqual(retried.data.id, first.data.id, 'Must not replay the deleted id');
      assert.equal(
        (await db.pool.query('SELECT 1 FROM workouts WHERE id=$1', [retried.data.id])).rowCount,
        1,
        'The acknowledged id refers to a stored workout',
      );
      assert.equal(replaced.data.retry_keys_cleared, 1, 'The summary reports cleared retry keys');
    });
  },
);

async function fetchJson(
  db: Db,
  path: string,
  method: string,
  body: unknown,
  headers: Record<string, string>,
) {
  const response = await fetch(`${db.base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json()) as { id: number } };
}

test(
  'restoring a routine maps its machine to the restored machine id (#82)',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      const brand = at((await source.api('/brands')).data as unknown as { id: number }[], 0);
      const machine = { brand_id: brand.id, name: 'Routine machine', base_weight: 30, notes: '' };
      const created = await source.api('/machines', 'POST', machine);
      assert.equal(created.status, 201);
      const plan = routineInput(1) as ReturnType<typeof routineInput> & {
        splits: { exercises: { machine_id?: number }[] }[];
      };
      at(at(plan.splits, 0).exercises, 0).machine_id = created.data.id;
      assert.equal((await source.api('/routines', 'POST', plan)).status, 201);
      // The target already has another machine, so the restored one gets a different id.
      await target.api('/machines', 'POST', { ...machine, name: 'Existing machine' });
      const backup = (await source.api('/backup')).data;
      const restored = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(restored.status, 200);
      const targetMachine = (
        await target.pool.query('SELECT id FROM machines WHERE name=$1', ['Routine machine'])
      ).rows[0].id as number;
      assert.notEqual(targetMachine, created.data.id);
      const routine = (await target.pool.query('SELECT plan FROM routines')).rows[0].plan;
      assert.equal(routine.splits[0].exercises[0].machine_id, targetMachine);
      // Restoring again recognizes the remapped plan as the same routine.
      const again = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(again.data.tables.routines.added, 0);
      assert.equal(again.data.tables.routines.skipped, 1);
    }, 2);
  },
);

// #114: files exported before cardio sessions existed are v1 and still restore.
test('a v1 backup restores as before, with no cardio sessions', { skip }, async () => {
  await isolated(async (source, target) => {
    await seed(source.api);
    const current = (await source.api('/backup')).data;
    const { cardio_sessions: _cardio, cardio_goals: _goals, ...data } = current.data;
    const v1 = { ...current, version: 1, data };
    const preview = await target.api('/backup/preview', 'POST', { backup: v1 });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.tables.workouts.added, 4);
    assert.deepEqual(preview.data.tables.cardio_sessions, {
      added: 0,
      skipped: 0,
      conflicts: 0,
      deleted: 0,
    });
    const restored = await target.api('/backup/restore', 'POST', { backup: v1 });
    assert.equal(restored.status, 200);
    assert.deepEqual(restored.data.tables, preview.data.tables);
    const roundTrip = normalize((await target.api('/backup')).data);
    assert.deepEqual(roundTrip.cardio_sessions, []);
    assert.deepEqual(roundTrip.cardio_goals, []);
    assert.deepEqual(
      { ...roundTrip, cardio_sessions: undefined, cardio_goals: undefined },
      { ...normalize(current), cardio_sessions: undefined, cardio_goals: undefined },
    );
    // A v3 file must list its cardio sessions.
    const missing = await target.api('/backup/preview', 'POST', {
      backup: { ...current, data: { ...data, cardio_goals: [] } },
    });
    assert.equal(missing.status, 400);
    assert.match(missing.data.error, /cardio_sessions/);
  }, 2);
});

test(
  'merge keeps an existing imported cardio session with the same external id',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seed(source.api);
      const backup = (await source.api('/backup')).data;
      const existing = await target.api('/cardio-sessions', 'POST', {
        ...garminRun(null),
        duration_sec: 2000,
      });
      assert.equal(existing.status, 201);
      const result = await target.api('/backup/restore', 'POST', { mode: 'merge', backup });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data.tables.cardio_sessions, {
        added: 1,
        skipped: 0,
        conflicts: 1,
        deleted: 0,
      });
      assert.match(
        result.data.conflicts.join('\n'),
        /Cardio 2024-02-29 garmin \/ g-100: existing value kept/,
      );
      const kept = await target.pool.query(
        "SELECT duration_sec FROM cardio_sessions WHERE source='garmin' AND external_id='g-100'",
      );
      assert.deepEqual(kept.rows, [{ duration_sec: 2000 }], 'Existing values are not overwritten');

      // Replace deletes cardio sessions too and then mirrors the backup.
      const replaced = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        backup,
        confirm: 'Replace all',
      });
      assert.equal(replaced.status, 200);
      assert.equal(replaced.data.tables.cardio_sessions.deleted, 2);
      assert.equal(replaced.data.tables.cardio_sessions.added, 2);
      assert.deepEqual(normalize((await target.api('/backup')).data), normalize(backup));
    }, 2);
  },
);

test('cardio CSV is separate, computes pace and speed and guards formulas', { skip }, async () => {
  await isolated(async (db) => {
    await seed(db.api);
    const csv = await db.api('/export/cardio.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') ?? '', /^text\/csv; charset=utf-8/);
    assert.match(
      csv.headers.get('content-disposition') ?? '',
      /attachment; filename="?workout-memo-cardio-\d{4}-\d{2}-\d{2}\.csv"?$/,
    );
    assert.ok(csv.text.startsWith('﻿'), 'UTF-8 BOM like the workouts CSV');
    const rows = parseCsv(csv.text);
    assert.deepEqual(rows[0], [
      'cardio_id',
      'date',
      'start_time',
      'kind',
      'duration_sec',
      'distance_km',
      'pace_sec_per_km',
      'speed_kmh',
      'avg_heart_rate',
      'max_heart_rate',
      'calories_kcal',
      'elevation_gain_m',
      'avg_cadence',
      'effort',
      'workout_id',
      'source',
      'external_id',
      'memo',
    ]);
    assert.equal(rows.length, 3);
    const col = (name: string) => at(rows, 0).indexOf(name);
    const run = at(rows, 1);
    assert.equal(run[col('start_time')], '06:45');
    assert.equal(run[col('distance_km')], '5.25');
    assert.equal(run[col('pace_sec_per_km')], '342.9', '1800 s / 5.25 km');
    assert.equal(run[col('speed_kmh')], '10.5');
    assert.equal(run[col('memo')], '\'=HYPERLINK("x")', 'Formula-like memos are neutralized');
    const ride = at(rows, 2);
    assert.equal(ride[col('distance_km')], '');
    assert.equal(ride[col('pace_sec_per_km')], '', 'No distance, no pace');
    assert.equal(ride[col('memo')], tricky);
    // The workouts CSV is unchanged by cardio sessions.
    assert.equal(parseCsv((await db.api('/export/workouts.csv')).text).length, 1 + 6);
    const ranged = parseCsv(
      (await db.api('/export/cardio.csv?from=2024-03-01&to=2024-03-01')).text,
    );
    assert.equal(ranged.length, 2);
    assert.equal(at(ranged, 1)[col('kind')], 'indoor_cycling');
    assert.equal((await db.api('/export/cardio.csv?from=2024-03-02&to=2024-03-01')).status, 400);
  });
});

// #253: v3 adds cardio goals. A merge restores them once; a replace with an older (v2) file,
// which has none, leaves none (2026-11-08 user decision B2) and counts the deleted goals.
test('cardio goals round-trip in a v3 backup and a v2 replace removes them', { skip }, async () => {
  await isolated(async (source, target) => {
    await seed(source.api);
    const backup = (await source.api('/backup')).data;
    assert.equal(backup.version, 5);
    assert.equal(backup.data.cardio_goals.length, 2);
    assert.equal(at(backup.data.cardio_goals, 0).target_distance_km, 15.5);

    const merged = await target.api('/backup/restore', 'POST', { backup });
    assert.equal(merged.status, 200);
    assert.deepEqual(merged.data.tables.cardio_goals, {
      added: 2,
      skipped: 0,
      conflicts: 0,
      deleted: 0,
    });
    assert.deepEqual(
      normalize((await target.api('/backup')).data).cardio_goals,
      normalize(backup).cardio_goals,
    );
    // The restored goals are judged like any other (GET /api/cardio-goals answers).
    assert.equal(((await target.api('/cardio-goals')).data as unknown as unknown[]).length, 2);

    const { cardio_goals: _goals, ...v2Data } = backup.data;
    const v2 = { ...backup, version: 2, data: v2Data };
    const preview = await target.api('/backup/preview', 'POST', { mode: 'replace', backup: v2 });
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.data.tables.cardio_goals, {
      added: 0,
      skipped: 0,
      conflicts: 0,
      deleted: 2,
    });
    const replaced = await target.api('/backup/restore', 'POST', {
      mode: 'replace',
      backup: v2,
      confirm: 'Replace all',
    });
    assert.equal(replaced.status, 200);
    assert.equal((await target.count())['cardio_goals'], 0);
  }, 2);
});

// #359: planned sets, RPE, body records, body parts, weight steps, rest days and official-weight
// links come back exactly after export → replace into an empty database → export again.
test(
  'a backup round-trips set completion, RPE and every user table (#359, #789)',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      const machine = (await source.api('/brands')).data as unknown as { id: number }[];
      const official = (
        await source.pool.query('SELECT id FROM official_machine_weights ORDER BY id LIMIT 1')
      ).rows[0].id as number;
      const press = await source.api('/machines', 'POST', {
        brand_id: at(machine, 0).id,
        name: 'Linked press',
        base_weight: 10,
        notes: '',
        official_weight_id: official,
      });
      assert.equal(press.status, 201);
      const saved = await source.api('/workouts', 'POST', {
        date: '2024-03-05',
        title: 'Plan and RPE',
        notes: '',
        sets: [
          {
            exercise: 'Press',
            machine_id: press.data.id,
            weight: 50,
            reps: 8,
            notes: '',
            rpe: 8.5,
          },
          {
            exercise: 'Press',
            machine_id: press.data.id,
            weight: 55,
            reps: 8,
            notes: '',
            completed: false,
          },
        ],
      });
      assert.equal(saved.status, 201);
      assert.equal(
        (
          await source.api('/body-measurements', 'POST', {
            date: '2024-03-05',
            body_weight_kg: 72.5,
            skeletal_muscle_kg: 33.1,
          })
        ).status,
        201,
      );
      assert.equal(
        (await source.api('/exercise-weight-steps', 'PUT', { exercise: 'Press', weight_step: 2.5 }))
          .status,
        200,
      );
      const routine = await source.api('/routines', 'POST', routineInput(2));
      assert.equal(routine.status, 201);
      await source.pool.query(
        "INSERT INTO exercise_body_parts(exercise, body_part) VALUES ('Press', '가슴'), ('Press', '삼두')",
      );
      await source.pool.query(
        "INSERT INTO routine_rests(routine_id, rest_date) VALUES ($1, '2024-03-02'), ($1, '2024-03-04')",
        [routine.data.id],
      );
      // #753: the day a routine was ended travels with it.
      await source.pool.query("UPDATE routines SET ended_on='2024-03-05' WHERE id=$1", [
        routine.data.id,
      ]);

      const first = (await source.api('/backup')).data;
      const sets = first.data.workouts.find((w) => w.title === 'Plan and RPE')!.sets;
      assert.deepEqual(
        sets.map((x) => [x.completed, x.rpe]),
        [
          [true, 8.5],
          [false, null],
        ],
      );
      assert.equal(
        first.data.machines.find((m) => m.name === 'Linked press')!.official_weight_id,
        official,
      );
      assert.equal(first.data.body_measurements.length, 1);
      assert.equal(first.data.exercise_body_parts.length, 2);
      assert.equal(first.data.routine_rests.length, 2);
      assert.deepEqual(
        first.data.exercise_weight_step_history.map((h) => [h.exercise, h.weight_step]),
        [
          ['press', null],
          ['press', 2.5],
        ],
      );

      // The target starts with its own rows that a replace must clear.
      await target.pool.query("INSERT INTO exercise_weight_steps VALUES ('Old', 5)");
      await target.pool.query(
        "INSERT INTO exercise_weight_step_history(exercise, effective_from, weight_step) VALUES ('Old', '1970-01-01', 5)",
      );
      const replaced = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        confirm: 'Replace all',
        backup: first,
      });
      assert.equal(replaced.status, 200);
      assert.equal(replaced.data.tables.exercise_weight_steps.deleted, 1);
      assert.equal(replaced.data.tables.exercise_weight_step_history.deleted, 1);
      assert.equal(replaced.data.tables.routine_rests.added, 2);

      const second = (await target.api('/backup')).data;
      const strip = (b: Backup) => ({
        ...b.data,
        exported_at: undefined,
        machines: b.data.machines.map((m) => ({ ...m, id: 0, brand_id: 0 })),
        workouts: b.data.workouts.map((w) => ({
          ...w,
          id: 0,
          sets: w.sets.map((x) => ({ ...x, machine_id: x.machine_id === null ? null : 0 })),
        })),
        brands: b.data.brands.map((x) => x.name).sort(),
        goals: [],
        routines: b.data.routines.map((r) => ({ ...r, id: 0 })),
        cardio_sessions: [],
        cardio_goals: [],
        body_measurements: b.data.body_measurements.map((m) => ({ ...m, id: 0 })),
        routine_rests: b.data.routine_rests.map((r) => r.rest_date),
      });
      assert.deepEqual(strip(second), strip(first));

      // Merging the same file again adds nothing.
      const again = await target.api('/backup/restore', 'POST', { mode: 'merge', backup: first });
      for (const table of [
        'body_measurements',
        'exercise_body_parts',
        'exercise_weight_steps',
        'exercise_weight_step_history',
        'routine_rests',
        'workouts',
        'routines',
      ] as const)
        assert.equal(again.data.tables[table].added, 0, table);
      assert.equal(again.data.tables.exercise_weight_step_history.skipped, 2);

      // A v4 file has no history: a merge keeps the one here, and a replace leaves none, so its steps count from the start.
      const { exercise_weight_step_history: _h, ...v4Data } = first.data;
      const v4 = { ...first, version: 4, data: v4Data };
      const steps = async () =>
        (
          await target.pool.query(
            `SELECT (SELECT count(*)::int FROM exercise_weight_steps) steps,
               (SELECT count(*)::int FROM exercise_weight_step_history) history`,
          )
        ).rows[0];
      const merged = await target.api('/backup/restore', 'POST', { mode: 'merge', backup: v4 });
      assert.equal(merged.status, 200);
      assert.deepEqual(await steps(), { steps: 1, history: 2 });
      const older = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        confirm: 'Replace all',
        backup: v4,
      });
      assert.equal(older.status, 200);
      assert.deepEqual(await steps(), { steps: 1, history: 0 });

      // An exercise that was set back to the default here has a history but no step: both stay as they are.
      await target.api('/exercise-weight-steps', 'PUT', { exercise: 'press', weight_step: null });
      const kept = await target.api('/backup/restore', 'POST', { mode: 'merge', backup: first });
      assert.equal(kept.data.tables.exercise_weight_steps.conflicts, 1);
      assert.equal(kept.data.tables.exercise_weight_step_history.added, 0);
      assert.deepEqual(await steps(), { steps: 0, history: 2 });
    }, 2);
  },
);

test(
  'a v3 replace keeps weight steps and counts the routine rests it deletes (#359, #746)',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seed(source.api);
      const v4 = (await source.api('/backup')).data;
      const {
        body_measurements: _b,
        exercise_body_parts: _p,
        exercise_weight_steps: _w,
        routine_rests: _r,
        ...data
      } = v4.data;
      await target.pool.query("INSERT INTO exercise_weight_steps VALUES ('Keep', 5)");
      const routine = await target.api('/routines', 'POST', routineInput(2));
      assert.equal(routine.status, 201);
      await target.pool.query(
        "INSERT INTO routine_rests(routine_id, rest_date) VALUES ($1, '2024-03-02'), ($1, '2024-03-04')",
        [routine.data.id],
      );
      const backup = { ...v4, version: 3, data };
      const preview = await target.api('/backup/preview', 'POST', { mode: 'replace', backup });
      assert.equal(preview.data.tables.routine_rests.deleted, 2);
      const replaced = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        confirm: 'Replace all',
        backup,
      });
      assert.equal(replaced.status, 200);
      assert.equal(replaced.data.tables.routine_rests.deleted, 2);
      assert.equal(
        (await target.pool.query('SELECT count(*)::int n FROM routine_rests')).rows[0].n,
        0,
      );
      assert.equal(replaced.data.tables.exercise_weight_steps.deleted, 0);
      assert.equal(
        (await target.pool.query('SELECT count(*)::int n FROM exercise_weight_steps')).rows[0].n,
        1,
      );
    }, 2);
  },
);

// #746: brands are shared, so another user's machine may use one. The API runs here on a role that row-level security
// applies to; the setup below writes the other user's machine as the admin role.
test(
  "a replace keeps a brand that another user's machine uses, on a role bound by row-level security",
  { skip },
  async () => {
    const role = `backup746_${String(process.pid)}`;
    const admin = new Pool({ connectionString: url });
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    const rolePools: Pool[] = [];
    const asRole = (pool: Pool) => {
      const roleUrl = new URL(url ?? '');
      roleUrl.username = role;
      roleUrl.password = 'pw';
      const rolePool = new Pool({
        connectionString: roleUrl.toString(),
        options: `${pool.options.options ?? ''} -c app.user_id=user-a`,
      });
      rolePools.push(rolePool);
      return rolePool;
    };
    try {
      await isolated(
        async (db) => {
          const schema = (await db.pool.query('SELECT current_schema() s')).rows[0].s;
          await db.pool.query(`GRANT USAGE ON SCHEMA ${schema} TO ${role}`);
          await db.pool.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${schema} TO ${role}`);
          await db.pool.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`);
          await seed(db.api);
          await db.pool.query(
            "INSERT INTO machines(brand_id, name, user_id) SELECT id, 'Other press', 'user-b' FROM brands WHERE name = 'Arsenal Strength'",
          );
          const brands = (await db.count())['brands'];
          const { level: _level, ...data } = (await db.api('/backup')).data.data;
          const backup = { ...(await db.api('/backup')).data, data };
          const replaced = await db.api('/backup/restore', 'POST', {
            mode: 'replace',
            confirm: 'Replace all',
            backup,
          });
          assert.equal(replaced.status, 200);
          assert.equal(replaced.data.tables.machines.deleted, 2, 'Only the machines of user A');
          assert.equal((await db.count())['brands'], brands);
          assert.deepEqual(
            (
              await db.pool.query(
                "SELECT b.name FROM machines m JOIN brands b ON b.id = m.brand_id WHERE m.user_id = 'user-b'",
              )
            ).rows,
            [{ name: 'Arsenal Strength' }],
          );
          await Promise.all(rolePools.map((pool) => pool.end()));
        },
        1,
        asRole,
      );
    } finally {
      await Promise.all(rolePools.filter((pool) => !pool.ended).map((pool) => pool.end()));
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.end();
    }
  },
);

// #1283: the Level menu comes back with the backup. Every number here is made up.
async function seedLevel(api: Api) {
  const setup = {
    lv0Start: '2020-01-01',
    lv1Start: '2021-01-01',
    metrics: [
      {
        key: 'lift',
        label: 'Lift total',
        kind: 'curve',
        unit: 'kg',
        roundingUnit: 5,
        curve: 'linear',
        baseline: 100,
        final: 210,
      },
    ],
  };
  assert.equal((await api('/level/setup', 'PUT', setup)).status, 200);
  assert.equal((await api('/level/plan', 'POST')).status, 200);
  const view = (await api('/level')).data as unknown as { metrics: { id: number }[] };
  const result = {
    metricId: at(view.metrics, 0).id,
    level: 1,
    value: 112.5,
    measuredOn: '2021-02-01',
  };
  assert.equal((await api('/level/results', 'POST', result)).status, 201);
}
const levelView = async (api: Api) => {
  const { today: _today, ...view } = (await api('/level')).data as unknown as Record<
    string,
    unknown
  >;
  return view;
};

test(
  'the Level plan round-trips in the backup, merge keeps an existing plan, and an older file leaves it alone',
  { skip },
  async () => {
    await isolated(async (source, target) => {
      await seedLevel(source.api);
      const backup = (await source.api('/backup')).data;
      assert.equal(backup.data.level?.tables.level_results.length, 1);

      // Merge into an empty Level menu restores it.
      const merged = await target.api('/backup/restore', 'POST', { backup });
      assert.equal(merged.status, 200);
      assert.equal(merged.data.tables.level.added > 0, true);
      assert.deepEqual(await levelView(target.api), await levelView(source.api));

      // Merge again: the existing plan is kept and reported as a conflict.
      await target.api('/level/results', 'POST', {
        metricId: (backup.data.level?.tables.goal_metrics[0] as { id: number }).id,
        level: 1,
        value: 120,
        measuredOn: '2021-03-01',
      });
      const kept = await levelView(target.api);
      const again = await target.api('/backup/restore', 'POST', { backup });
      assert.equal(again.data.tables.level.added, 0);
      assert.ok(again.data.conflicts.some((c) => c.startsWith('Level:')));
      assert.deepEqual(await levelView(target.api), kept);

      // A file from before #1283 has no Level section: even Replace all leaves the Level menu unchanged.
      const { level: _level, ...older } = backup.data;
      const replacedOlder = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        backup: { ...backup, data: older },
        confirm: 'Replace all',
      });
      assert.equal(replacedOlder.status, 200);
      assert.deepEqual(await levelView(target.api), kept);

      // Replace all with the section restores the backup's plan.
      const replaced = await target.api('/backup/restore', 'POST', {
        mode: 'replace',
        backup,
        confirm: 'Replace all',
      });
      assert.equal(replaced.status, 200);
      assert.equal(replaced.data.tables.level.deleted > 0, true);
      assert.deepEqual(await levelView(target.api), await levelView(source.api));

      // A broken section is refused before anything changes.
      const broken = { ...backup, data: { ...backup.data, level: { version: 9, tables: {} } } };
      const refused = await target.api('/backup/restore', 'POST', { backup: broken });
      assert.equal(refused.status, 400);
      assert.match(refused.data.error, /level/);
    }, 2);
  },
);
