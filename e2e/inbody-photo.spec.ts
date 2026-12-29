import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

import { expect, test } from '@playwright/test';

// #730: the photo import broke in production only, because the CSP refused the CDN files of the text reader.
// So this check reads a photo on a production build, served with the policy of frontend/nginx.conf.
// The sheet is an invented one with made-up values, not a photo of a person's result.
const photo = join(__dirname, 'fixtures/ocr/invented-result-sheet.png');
const root = join(__dirname, '..');
const types: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

/** The policy nginx sends on a host without a root domain, as in a local run: 'self' only. */
function productionPolicy() {
  const conf = readFileSync(join(root, 'frontend/nginx.conf'), 'utf8');
  const policy = /map \$host \$csp \{\s*default "([^"]+)";/.exec(conf)?.[1];
  if (!policy) throw new Error('No Content-Security-Policy found in frontend/nginx.conf');
  return policy.replace(/\$csp_\w+/g, '');
}

let dist = '';
let server: Server | undefined;
let origin = '';

test.skip(({ isMobile }) => isMobile, 'The reader is the same at every screen size.');

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dist = mkdtempSync(join(tmpdir(), 'workout-730-dist-'));
  await promisify(execFile)(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir'],
    { cwd: join(root, 'frontend') },
  );
  const policy = productionPolicy();
  server = createServer((request, response) => {
    const path = resolve(dist, `.${new URL(request.url ?? '/', 'http://localhost').pathname}`);
    let file = join(dist, 'index.html');
    let body: Buffer | undefined;
    try {
      if (path.startsWith(dist + sep)) {
        body = readFileSync(path);
        file = path;
      }
    } catch {
      // An unknown path gets the page, as try_files does in nginx.
    }
    response.writeHead(200, {
      'Content-Security-Policy': policy,
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(body ?? readFileSync(file));
  });
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server?.close();
  if (dist) rmSync(dist, { recursive: true, force: true });
});

test('a photo is read with the production CSP and only the files of the app', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  context.on('request', (request) => requests.push(request.url()));
  await page.route('**/api/**', (route) => route.fulfill({ json: [] }));
  await page.goto(`${origin}/body`);
  await page.getByRole('button', { name: 'Import InBody' }).click();
  const panel = page.getByRole('region', { name: 'Import InBody' });
  // The files of the reader load only when a photo is read.
  expect(requests.filter((url) => /\/ocr\/|tesseract/.test(url))).toEqual([]);

  await panel.getByLabel('InBody file or result sheet photo').setInputFiles(photo);
  await expect(panel.getByRole('status')).toContainText('Check the values read', {
    timeout: 60_000,
  });
  await expect(panel.getByLabel('Row 1 measurement date')).toHaveValue('2001-05-14');
  await expect(panel.getByLabel('Row 1 weight kg')).toHaveValue('71.8');
  await expect(panel.getByLabel('Row 1 body fat %')).toHaveValue('17.4');
  await expect(panel.getByLabel('Row 1 skeletal muscle mass kg')).toHaveValue('32.6');
  expect(requests.filter((url) => /^https?:/.test(url) && !url.startsWith(origin))).toEqual([]);
});
