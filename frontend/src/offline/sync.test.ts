import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { at } from '../test/at';
import {
  dropOlder,
  enqueueSave,
  isSetAside,
  listQueue,
  noteSaved,
  type QueuedSave,
  type QueueStore,
  updateQueued,
  useQueueStore,
} from './queue';
import { flushQueue } from './sync';

// #476: queued saves are sent in order, never duplicated, and a conflicting edit is replaced (last write wins).
function memoryStore(): QueueStore {
  const rows = new Map<string, QueuedSave>();
  return {
    all: () => Promise.resolve([...rows.values()].sort((a, b) => a.queuedAt - b.queuedAt)),
    put: (e) => Promise.resolve(void rows.set(e.key, e)),
    remove: (k) => Promise.resolve(void rows.delete(k)),
    replace: (e, old) => {
      for (const k of old) rows.delete(k);
      return Promise.resolve(void rows.set(e.key, e));
    },
  };
}
const body = (extra: object = {}) =>
  JSON.stringify({
    date: '2026-11-20',
    title: 'Legs',
    notes: '',
    feedback: null,
    sets: [],
    ...extra,
  });
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

let calls: { url: string; method: string; key: string | null; body: string }[];
let handler: (url: string, method: string, key: string | null) => Response | Promise<Response>;
let previous: QueueStore;
beforeEach(() => {
  previous = useQueueStore(memoryStore());
  calls = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get('Idempotency-Key');
    calls.push({ url, method: String(init.method), key, body: String(init.body ?? '') });
    return handler(url, String(init.method), key);
  });
});
afterEach(() => {
  localStorage.clear();
  useQueueStore(previous);
  vi.unstubAllGlobals();
});

test('queued saves are sent in order with their own keys, then removed', async () => {
  await enqueueSave({ key: 'k1', path: '/workouts', method: 'POST', body: body() }, 1);
  await enqueueSave(
    { key: 'k2', path: '/workouts', method: 'POST', body: body({ title: 'Pull' }) },
    2,
  );
  handler = () => json(201, { id: 1, version: 1 });
  const result = await flushQueue();
  expect(result).toEqual({ sent: 2, replaced: [], offline: false });
  expect(calls.map((c) => c.key)).toEqual(['k1', 'k2']);
  expect(await listQueue()).toEqual([]);
});

test('a lost connection stops the run and keeps every unsent save', async () => {
  await enqueueSave({ key: 'k1', path: '/workouts', method: 'POST', body: body() }, 1);
  await enqueueSave({ key: 'k2', path: '/workouts', method: 'POST', body: body() }, 2);
  handler = () => {
    throw new TypeError('Failed to fetch');
  };
  const result = await flushQueue();
  expect(result.offline).toBe(true);
  expect(calls).toHaveLength(1);
  expect((await listQueue()).map((q) => q.key)).toEqual(['k1', 'k2']);
});

test('a resend after an uncertain first try reuses the key the server already knows', async () => {
  await enqueueSave({ key: 'same-key', path: '/workouts', method: 'POST', body: body() }, 1);
  handler = () => json(201, { id: 7, version: 1 });
  await flushQueue();
  await enqueueSave({ key: 'same-key', path: '/workouts', method: 'POST', body: body() }, 2);
  await flushQueue();
  expect(calls.map((c) => c.key)).toEqual(['same-key', 'same-key']);
});

test('a rejected save stays with its error and later saves still go out', async () => {
  await enqueueSave({ key: 'bad', path: '/workouts', method: 'POST', body: body() }, 1);
  await enqueueSave({ key: 'good', path: '/workouts', method: 'POST', body: body() }, 2);
  handler = (_u, _m, key) =>
    key === 'bad' ? json(400, { error: 'Enter a title' }) : json(201, { id: 2, version: 1 });
  const result = await flushQueue();
  expect(result.sent).toBe(1);
  const left = await listQueue();
  expect(left).toHaveLength(1);
  expect(left[0]).toMatchObject({ key: 'bad', error: 'Enter a title' });
  // A rejected save is not sent again by the next run.
  calls = [];
  await flushQueue();
  expect(calls).toHaveLength(0);
});

test('a queued edit that conflicts is resent on the current version and reported as replaced', async () => {
  await enqueueSave(
    { key: 'old', path: '/workouts/5', method: 'PUT', body: body({ version: 2 }) },
    1,
  );
  handler = (url, method, key) => {
    if (method === 'GET') return json(200, { id: 5, version: 4 });
    if (key === 'old')
      return json(409, {
        error:
          'This record was edited on another device. Keep your draft and check the latest record.',
      });
    return json(200, { id: 5, version: 5 });
  };
  const result = await flushQueue();
  expect(result).toEqual({
    sent: 1,
    replaced: [{ title: 'Legs', date: '2026-11-20' }],
    offline: false,
  });
  const put = calls.filter((c) => c.method === 'PUT');
  expect(put).toHaveLength(2);
  expect(JSON.parse(at(put, 1).body).version).toBe(4);
  expect(at(put, 1).key).not.toBe('old');
  // #731: one log is read, not a range of them.
  expect(calls.filter((c) => c.method === 'GET').map((c) => c.url)).toEqual(['/api/workouts/5']);
  expect(await listQueue()).toEqual([]);
});

test('a conflicting edit of a log that no longer exists stays rejected', async () => {
  await enqueueSave(
    { key: 'old', path: '/workouts/5', method: 'PUT', body: body({ version: 2 }) },
    1,
  );
  handler = (_u, method) =>
    method === 'GET'
      ? json(404, { error: 'Journal not found' })
      : json(409, { error: 'This record was edited on another device. Keep your draft.' });
  const result = await flushQueue();
  expect(result.sent).toBe(0);
  expect(at(await listQueue(), 0).error).toMatch(/deleted on another device/);
});

// #731: a server that holds one log and refuses an edit of an older version, like PUT /api/workouts/:id.
function oneLog(title = 'First') {
  const log = { version: 2, title };
  handler = (_url, method) => {
    if (method === 'GET') return json(200, { id: 5, ...log });
    const sent = JSON.parse(at(calls, calls.length - 1).body) as typeof log;
    if (sent.version !== log.version)
      return json(409, { error: 'This record was edited on another device. Keep your draft.' });
    Object.assign(log, { title: sent.title, version: log.version + 1 });
    return json(200, { id: 5, version: log.version });
  };
  return log;
}
const queuedEdit = (key: string, title: string) => ({
  key,
  path: '/workouts/5',
  method: 'PUT',
  body: body({ title, version: 2 }),
});

test('queue edit A, save edit B directly, flush: B stays on the server', async () => {
  const log = oneLog();
  await enqueueSave(queuedEdit('a', 'A'), 1);
  Object.assign(log, { title: 'B', version: 3 });
  await dropOlder('/workouts/5', 2);
  expect(await flushQueue()).toEqual({ sent: 0, replaced: [], offline: false });
  expect(log.title).toBe('B');
  expect(await listQueue()).toEqual([]);
});

test('an older edit that is still queued after a newer save asks the user', async () => {
  const log = oneLog();
  await enqueueSave(queuedEdit('a', 'A'), 1);
  Object.assign(log, { title: 'B', version: 3 });
  // The queue entry could not be removed, but the save was remembered.
  noteSaved('/workouts/5', 2);
  await flushQueue();
  expect(log.title).toBe('B');
  expect(at(await listQueue(), 0)).toMatchObject({
    key: 'a',
    error: expect.stringMatching(/saved the log again/),
  });
});

test('an edit removed by a newer save during its own resend does not come back', async () => {
  const log = oneLog();
  await enqueueSave(queuedEdit('a', 'A'), 1);
  Object.assign(log, { title: 'B', version: 3 });
  const answer = handler;
  handler = async (url, method, key) => {
    if (method === 'GET') await dropOlder('/workouts/5', 2);
    return answer(url, method, key);
  };
  await flushQueue();
  expect(log.title).toBe('B');
  expect(await listQueue()).toEqual([]);
});

// #729: these pass by themselves, so the save waits instead of being parked as rejected.
test.each([
  ['an ended session', () => json(401, { error: 'Sign in required' })],
  ['a sign-in page', () => new Response('<html>', { status: 401 })],
  ['a rate limit', () => json(429, { error: 'Too many requests' })],
  ['a server error', () => json(500, { error: 'An error occurred' })],
  ['a proxy page', () => new Response('<html>', { status: 502 })],
])('%s stops the run and leaves every save waiting', async (_name, answer) => {
  await enqueueSave({ key: 'k1', path: '/workouts', method: 'POST', body: body() }, 1);
  await enqueueSave({ key: 'k2', path: '/workouts', method: 'POST', body: body() }, 2);
  handler = answer;
  expect(await flushQueue()).toEqual({ sent: 0, replaced: [], offline: true });
  expect(calls).toHaveLength(1);
  const left = await listQueue();
  expect(left.map((q) => q.key)).toEqual(['k1', 'k2']);
  expect(left.some((q) => q.error)).toBe(false);
});

test('a server error while a conflict is resolved leaves the edit waiting', async () => {
  await enqueueSave(queuedEdit('a', 'A'), 1);
  handler = (_url, method) =>
    method === 'GET'
      ? json(500, { error: 'An error occurred' })
      : json(409, { error: 'This record was edited on another device. Keep your draft.' });
  expect((await flushQueue()).offline).toBe(true);
  expect(at(await listQueue(), 0).error).toBeUndefined();
});

// #778: one save that always fails must not keep the later ones on the phone.
describe('a save the server always fails on', () => {
  const failing =
    (...bad: string[]) =>
    (_u: string, _m: string, key: string | null) =>
      bad.includes(key ?? '')
        ? json(500, { error: 'An error occurred' })
        : json(201, { id: 2, version: 1 });
  const add = (key: string, at: number) =>
    enqueueSave({ key, path: '/workouts', method: 'POST', body: body({ title: key }) }, at);
  const left = async () => (await listQueue()).map((q) => q.key);

  test('is set aside after three errors, stays on the phone, and the others are stored', async () => {
    await add('bad', 1);
    await add('good', 2);
    handler = failing('bad');
    await flushQueue();
    await flushQueue();
    expect(await left()).toEqual(['bad', 'good']);
    expect((await flushQueue()).sent).toBe(1);
    expect(await left()).toEqual(['bad']);
    const [entry] = await listQueue();
    expect(entry && isSetAside(entry)).toBe(true);
    expect(entry?.error).toBeUndefined();
  });

  test('is sent again after the others in later runs, so the end of an outage clears the queue', async () => {
    await add('bad', 1);
    handler = failing('bad', 'next');
    for (let i = 0; i < 3; i++) await flushQueue();
    await add('next', 2);
    calls = [];
    await flushQueue();
    expect(
      calls.map((c) => c.key),
      'the run still stops at a save that is not set aside',
    ).toEqual(['next']);
    calls = [];
    handler = failing();
    expect(await flushQueue()).toEqual({ sent: 2, replaced: [], offline: false });
    expect(calls.map((c) => c.key)).toEqual(['next', 'bad']);
    expect(await left()).toEqual([]);
  });

  test('keeps a later save of the same log behind it', async () => {
    const store = [
      { ...queuedEdit('first', 'A'), queuedAt: 1, failures: 3 },
      { ...queuedEdit('second', 'B'), queuedAt: 2 },
      { ...queuedEdit('other', 'C'), path: '/workouts/6', queuedAt: 3 },
    ];
    for (const entry of store) await updateQueued(entry);
    handler = failing('first');
    expect((await flushQueue()).sent).toBe(1);
    expect(calls.map((c) => c.key)).toEqual(['other', 'first']);
    expect(await left()).toEqual(['first', 'second']);
  });

  test('a lost connection or an ended session does not count as an error of the save', async () => {
    await add('k1', 1);
    handler = () => json(401, { error: 'Sign in required' });
    for (let i = 0; i < 4; i++) await flushQueue();
    handler = () => {
      throw new TypeError('Failed to fetch');
    };
    await flushQueue();
    expect((await listQueue())[0]?.failures).toBeUndefined();
  });
});
