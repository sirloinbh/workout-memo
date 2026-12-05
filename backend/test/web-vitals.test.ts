import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import express from 'express';

import { registerVitalsRoutes, VITALS_SQL } from '../src/standard/vitals.js';
import { withApi } from './standard/api.js';

// #1344: the pilot's wiring. The module itself is tested centrally; this checks what only the app can break.

test('the migration holds the same table as the central module', () => {
  const migration = readFileSync(
    new URL('../../database/migrations/027_web_vitals.sql', import.meta.url),
    'utf8',
  );
  const squash = (sql: string) => sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();
  assert.equal(squash(migration), squash(VITALS_SQL));
});

test('a beacon is stored through POST /api/vitals and answered with 204', async () => {
  const queries: unknown[][] = [];
  const db = {
    query: (_text: string, values?: unknown[]) => {
      queries.push(values ?? []);
      return Promise.resolve({ rows: [] });
    },
  };
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerVitalsRoutes(app, { db });
  await withApi(app, async (call) => {
    const stored = await call('/api/vitals', {
      method: 'POST',
      body: { device: 'phone', path: '/workouts/12', metrics: { LCP: 1800, CLS: 0.04 } },
    });
    assert.equal(stored.status, 204);
    const refused = await call('/api/vitals', { method: 'POST', body: { nothing: true } });
    assert.equal(refused.status, 400);
  });
  assert.ok(queries.length > 0);
});
