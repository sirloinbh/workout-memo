import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'vitest';

// #572: a number field on a phone should open the numeric keypad that fits it, so every
// `type="number"` input in the app screens also sets `inputMode` (shared kit inputs set their own).
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'components' ? [] : sources(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

test('every number input in the app screens sets inputMode', () => {
  const missing: string[] = [];
  for (const file of sources(__dirname)) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('type="number"')) return;
      // The attributes of one element sit within a few lines of each other.
      const block = lines.slice(Math.max(0, i - 6), i + 14).join('\n');
      if (!/inputMode=/.test(block)) missing.push(`${file}:${i + 1}`);
    });
  }
  expect(missing).toEqual([]);
});
