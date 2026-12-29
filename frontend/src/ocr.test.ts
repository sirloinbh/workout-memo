import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { beforeEach, expect, test, vi } from 'vitest';

import { recognizeText } from './ocr';

const createWorker = vi.hoisted(() => vi.fn());
vi.mock('tesseract.js', () => ({ createWorker }));

const photo = new File(['image-bytes'], 'sheet.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  createWorker.mockReset();
});

// #730: a missing path makes the library load from a CDN, which the CSP refuses.
test('the text reader gets every file from this app', async () => {
  const terminate = vi.fn(() => Promise.resolve());
  createWorker.mockResolvedValue({
    recognize: () => Promise.resolve({ data: { text: 'Weight 71.8' } }),
    terminate,
  });
  expect(await recognizeText(photo)).toBe('Weight 71.8');
  expect(terminate).toHaveBeenCalledOnce();

  const options = createWorker.mock.calls[0]?.[2] as Record<string, unknown>;
  expect(options).toMatchObject({ workerBlobURL: false, langPath: '/ocr' });
  const worker = new URL(String(options['workerPath']), location.origin);
  expect(worker.pathname).toBe('/ocr/worker.js');
  for (const name of ['core', 'wasm', 'worker']) {
    const file = worker.searchParams.get(name);
    expect(file, name).toBeTruthy();
    expect(new URL(file ?? '', location.origin).origin, name).toBe(location.origin);
  }
});

test.each([
  ['a plain string', 'Network error', 'Network error'],
  ['nothing', undefined, 'the text reader did not start'],
])('a failure reported as %s becomes an error with a message', async (_, reason, message) => {
  createWorker.mockRejectedValue(reason);
  await expect(recognizeText(photo)).rejects.toThrow(message);
});

// The checksums of kor.traineddata and eng.traineddata in tesseract-ocr/tessdata_fast 4.1.0.
test.each([
  ['kor', '6b85e11d9bbf07863b97b3523b1b112844c43e713df8b66418a081fd1060b3b2'],
  ['eng', '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2'],
])('the %s language file is the official one', (lang, sha256) => {
  const file = readFileSync(join(import.meta.dirname, `../public/ocr/${lang}.traineddata.gz`));
  expect(createHash('sha256').update(gunzipSync(file)).digest('hex')).toBe(sha256);
});
