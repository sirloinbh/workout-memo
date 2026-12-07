import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { at } from '../test/at';
import { restored } from './api';

// #576: a restore replaces every list, so `restored` must name every query key the screens read.
// This finds the first part of each key written in the source and fails when one is missing.
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('a restore refetches every query key the screens read', () => {
  const roots = new Set<string>();
  for (const file of sources(join(__dirname, '..'))) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/(?:queryKey: |useApiQuery(?:<[^>]*>)?\()\[\s*'([^']+)'/g))
      roots.add(at(match, 1));
  }
  roots.add('/api/level'); // apiKey(LEVEL_PATH)
  const named = new Set(restored.map((key) => key[0]));
  expect([...roots].filter((root) => !named.has(root))).toEqual([]);
  expect(roots.size).toBeGreaterThan(10);
});
