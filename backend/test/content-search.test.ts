import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { wordPatterns } from '../src/routes/search.js';
import { listenApp } from './listen.js';

// #550: the search endpoint refuses a bad query before any database use, escapes the words, and maps the rows.
async function get(pool: Pool, path: string) {
  const server = await listenApp(createApp(pool));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('server');
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
    return { status: response.status, data: (await response.json()) as Record<string, unknown> };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

function untouchedPool() {
  const fail = () => {
    throw new Error('The database must not be used for invalid input');
  };
  return { query: fail, connect: fail } as unknown as Pool;
}

const message = 'Search term must be 1 to 100 characters';
const refused: { name: string; query: string; error: string }[] = [
  { name: 'a missing term', query: '', error: message },
  { name: 'a blank term', query: 'q=%20%20', error: message },
  { name: 'a term over 100 characters', query: `q=${'a'.repeat(101)}`, error: message },
  { name: 'two terms', query: 'q=a&q=b', error: message },
  {
    name: 'an unknown filter',
    query: 'q=a&limit=5',
    error: 'The search request contains an unknown filter',
  },
];

for (const { name, query, error } of refused) {
  test(`the search refuses ${name}`, async () => {
    const { status, data } = await get(untouchedPool(), `/api/search?${query}`);
    assert.equal(status, 400);
    assert.equal(data['error'], error);
  });
}

test('every word becomes one pattern, and % _ and backslash match literally', () => {
  assert.deepEqual(wordPatterns('  bench  100%_a\\b '), ['%bench%', '%100\\%\\_a\\\\b%']);
});

test('the search asks for the word patterns and answers { results } of content records', async () => {
  const asked: { text: string; params: unknown[] }[] = [];
  const pool = {
    query: (text: string, params: unknown[]) => {
      asked.push({ text, params });
      return Promise.resolve({
        rows: [
          {
            title: 'Chest day',
            path: '/?from=2026-11-10&to=2026-11-10',
            snippet: 'Workout · 2026-11-10',
          },
          { title: 'x'.repeat(100), path: '/machines', snippet: 'Machine · Arsenal' },
        ],
      });
    },
  } as unknown as Pool;
  const { status, data } = await get(pool, '/api/search?q=%20Chest%20day%20');
  assert.equal(status, 200);
  assert.deepEqual(asked[0]?.params, [['%Chest%', '%day%']]);
  assert.match(asked[0]?.text ?? '', /LIMIT 20/);
  assert.deepEqual(data['results'], [
    {
      title: 'Chest day',
      href: '/?from=2026-11-10&to=2026-11-10',
      kind: 'content',
      snippet: 'Workout · 2026-11-10',
    },
    {
      title: `${'x'.repeat(79)}…`,
      href: '/machines',
      kind: 'content',
      snippet: 'Machine · Arsenal',
    },
  ]);
});
