// Managed file. Edit it in sirloinbh/project-standards templates/vitals/backend/src/standard/
// Real-use Web Vitals for the apps (#1344): one beacon per page view with LCP, INP and CLS from the owner's own browser, stored in the app's
// own database. No third party sees anything. The daily server report prints the 75th percentile per metric (deploy/report.sh).
// Docs: docs/web-vitals.md in project-standards.
//
//   registerVitalsRoutes(app, { db: pool });   // under /api, so app.use('/api', auth) guards it
//
// The table `web_vitals` comes from VITALS_SQL; put it in the app's next migration.
import type { Express, Request, Response } from 'express';

export const VITAL_NAMES = ['LCP', 'INP', 'CLS'] as const;
export type VitalName = (typeof VITAL_NAMES)[number];
export type VitalDevice = 'phone' | 'desktop';
export type VitalSample = { name: VitalName; value: number; path: string; device: VitalDevice };
/** What `new Pool()` of `pg` offers, so a test can pass a fake. */
export type VitalsDb = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

/** The `web_vitals` table. Put it in the app's own next migration; it is safe to run twice. */
export const VITALS_SQL = `CREATE TABLE IF NOT EXISTS web_vitals (
  id bigserial PRIMARY KEY,
  name text NOT NULL CHECK (name IN ('LCP', 'INP', 'CLS')),
  value double precision NOT NULL CHECK (value >= 0),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 100),
  device text NOT NULL CHECK (device IN ('phone', 'desktop')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_vitals_created_at_idx ON web_vitals (created_at);`;

/** Samples older than this are deleted, so the table stays small. */
export const RETENTION_DAYS = 30;
/** Largest plausible values: LCP and INP in milliseconds (ten minutes), CLS as a score. Anything above is a broken sample. */
const MAX_MS = 600_000;
const MAX_CLS = 100;
/** One in-process window: at most this many beacons per minute are stored, so a loop in a page cannot fill the table. */
export const MAX_PER_MINUTE = 120;
const MAX_PATH = 100;
/** The request body limit in bytes (a beacon is about 100). Only name, value, page path and device are stored: no user, session, IP or user agent. */
export const MAX_BODY_BYTES = 1024;

/** The path of the screen without a query or fragment (they can hold personal text) and with numbers as `:id`, so rows group per screen. */
export function normalizePath(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return undefined;
  const path = (raw.split(/[?#]/)[0] ?? '').replace(/\/\d+(?=\/|$)/g, '/:id');
  return path.length > 0 && path.length <= MAX_PATH ? path : undefined;
}

/** Turns one beacon body `{ device, path, metrics: { LCP?, INP?, CLS? } }` into samples; `undefined` for a body that is not one. */
export function parseVitals(body: unknown): VitalSample[] | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { device, path, metrics } = body as Record<string, unknown>;
  const normalized = normalizePath(path);
  if ((device !== 'phone' && device !== 'desktop') || !normalized) return undefined;
  if (typeof metrics !== 'object' || metrics === null) return undefined;
  const samples: VitalSample[] = [];
  for (const name of VITAL_NAMES) {
    const value = (metrics as Record<string, unknown>)[name];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    if (value > (name === 'CLS' ? MAX_CLS : MAX_MS)) continue;
    samples.push({ name, value, path: normalized, device });
  }
  return samples.length > 0 ? samples : undefined;
}

/** Stores the samples in one statement. */
export async function saveVitals(db: VitalsDb, samples: VitalSample[]): Promise<void> {
  const values: unknown[] = [];
  const rows = samples.map((s, i) => {
    values.push(s.name, s.value, s.path, s.device);
    return `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`;
  });
  await db.query(
    `INSERT INTO web_vitals (name, value, path, device) VALUES ${rows.join(', ')}`,
    values,
  );
}

/** Deletes samples past the retention. */
export async function pruneVitals(db: VitalsDb): Promise<void> {
  await db.query(
    `DELETE FROM web_vitals WHERE created_at < now() - make_interval(days => ${RETENTION_DAYS})`,
  );
}

/** Registers `POST /api/vitals`: 204 when stored, 400 for a body that is not a beacon, 204 without storing past the per-minute cap. */
export function registerVitalsRoutes(
  app: Express,
  deps: { db: VitalsDb; now?: () => number },
): void {
  const now = deps.now ?? Date.now;
  let windowStart = 0;
  let count = 0;
  let lastPrune = 0;
  app.post('/api/vitals', async (req: Request, res: Response) => {
    // A beacon is about 100 bytes: refuse anything past the limit before looking at it.
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) {
      res.status(413).json({ error: 'The vitals beacon is too large.' });
      return;
    }
    const samples = parseVitals(req.body);
    if (!samples) {
      res.status(400).json({ error: 'Send { device, path, metrics } with LCP, INP or CLS.' });
      return;
    }
    const t = now();
    if (t - windowStart >= 60_000) {
      windowStart = t;
      count = 0;
    }
    count += 1;
    if (count > MAX_PER_MINUTE) {
      res.status(204).end();
      return;
    }
    try {
      await saveVitals(deps.db, samples);
      if (t - lastPrune >= 3_600_000) {
        lastPrune = t;
        await pruneVitals(deps.db);
      }
      res.status(204).end();
    } catch (error) {
      // A lost sample is not worth an error screen; the message is logged, the body never is.
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'vitals_save_failed',
          message: error instanceof Error ? error.message : 'unknown',
        }),
      );
      res.status(204).end();
    }
  });
}
