import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { tools } from '../src/ai-tools.js';
import { createApp } from '../src/app.js';
import { replaceConfirmation } from '../src/backup.js';

type Layer = { route?: { path: string; methods: Record<string, boolean> } };

// Routes are only registered here, never called, so no database is needed.
function registeredRoutes() {
  const app = createApp({} as Pool) as unknown as { router: { stack: Layer[] } };
  return app.router.stack
    .flatMap((layer) =>
      layer.route
        ? Object.keys(layer.route.methods).map(
            (method) => `${method.toUpperCase()} ${layer.route!.path}`,
          )
        : [],
    )
    .sort();
}

const readDoc = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

async function documentedRoutes() {
  const doc = await readDoc('docs/api.md');
  return [...doc.matchAll(/^\| (GET|POST|PUT|DELETE)\s+\| `(\/api\/[^`]+)`/gm)]
    .map((match) => `${match[1]} ${match[2]}`)
    .sort();
}

test('docs/api.md lists exactly the registered API routes', async () => {
  const routes = registeredRoutes();
  assert.ok(routes.includes('POST /api/workouts'), 'route discovery must find workout routes');
  const documented = await documentedRoutes();
  assert.equal(new Set(documented).size, documented.length, 'each route is documented once');
  assert.deepEqual(
    routes.filter((route) => !documented.includes(route)),
    [],
    'registered but missing from docs/api.md',
  );
  assert.deepEqual(
    documented.filter((route) => !routes.includes(route)),
    [],
    'documented but not registered',
  );
});

test('route modules keep every API path under /api', () => {
  for (const route of registeredRoutes()) assert.match(route, /^(GET|POST|PUT|DELETE) \/api\//);
});

// #751: a restore call copied from a doc must work, and that is needed most during a recovery.
test('the docs give the confirmation phrase that a full restore requires', async () => {
  const phrases = async (path: string, pattern: RegExp) =>
    [...(await readDoc(path)).matchAll(pattern)].map((match) => match[1]);
  assert.deepEqual(await phrases('docs/api.md', /`confirm: "([^"]+)"`/g), [replaceConfirmation]);
  assert.deepEqual(await phrases('database/README.md', /"confirm"\?: "([^"]+)"/g), [
    replaceConfirmation,
  ]);
  assert.deepEqual(await phrases('database/README.md', /`confirm` is not exactly `([^`]+)`/g), [
    replaceConfirmation,
  ]);
});

test('docs/api.md lists exactly the AI tools with their scope', async () => {
  const doc = await readDoc('docs/api.md');
  const table = doc.slice(doc.indexOf('## AI tools (internal)'));
  assert.deepEqual(
    [...table.matchAll(/^\| `([a-z_]+)`\s+\| (read|write)\s+\|/gm)].map((m) => [m[1], m[2]]),
    tools.map((tool) => [tool.name, tool.access]),
  );
});
