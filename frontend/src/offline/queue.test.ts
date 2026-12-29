import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  dropOlder,
  enqueueSave,
  indexedDbStore,
  lastSavedAt,
  listQueue,
  noteSaved,
  type QueuedSave,
  type QueueStore,
  useQueueStore,
} from './queue';

// #731: the parts of IndexedDB the queue uses. Writes of a transaction are applied together when it completes;
// `cutAfter` aborts a transaction once that many writes were asked for, like a page that is closed in between.
function fakeIndexedDb() {
  const rows = new Map<string, QueuedSave>();
  const state = { cutAfter: Infinity, transactions: 0 };
  const succeed = (req: { result?: unknown; onsuccess?: () => void }, result?: unknown) => {
    queueMicrotask(() => {
      req.result = result;
      req.onsuccess?.();
    });
    return req;
  };
  const db = {
    transaction(_name: string, mode: string) {
      if (mode === 'readwrite') state.transactions++;
      const writes: (() => void)[] = [];
      const tx = {
        error: null,
        oncomplete: undefined as (() => void) | undefined,
        onabort: undefined as (() => void) | undefined,
        objectStore: () => store,
      };
      const write = (apply: () => void) => {
        writes.push(apply);
        return succeed({});
      };
      const store = {
        transaction: tx,
        // A read waits for the writes started before it, as in a browser.
        getAll: () => {
          const req: { result?: QueuedSave[]; onsuccess?: () => void } = {};
          setTimeout(() => {
            req.result = [...rows.values()];
            req.onsuccess?.();
          });
          return req;
        },
        put: (entry: QueuedSave) => write(() => rows.set(entry.key, entry)),
        delete: (key: string) => write(() => rows.delete(key)),
      };
      // A task later: after the synchronous writes of the caller.
      setTimeout(() => {
        if (writes.length > state.cutAfter) return tx.onabort?.();
        for (const apply of writes) apply();
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  const factory = { open: () => succeed({}, db) } as unknown as IDBFactory;
  return { factory, rows, state };
}

const edit = (key: string, id = 5) => ({
  key,
  path: `/workouts/${id}`,
  method: 'PUT',
  body: '{}',
});
const keys = async () => (await listQueue()).map((q) => q.key);

let fake: ReturnType<typeof fakeIndexedDb>;
let previous: QueueStore;
beforeEach(() => {
  fake = fakeIndexedDb();
  previous = useQueueStore(indexedDbStore(fake.factory));
});
afterEach(() => {
  useQueueStore(previous);
  localStorage.clear();
  vi.restoreAllMocks();
});

test('replacing an entry is one transaction: a cut-off keeps the old one', async () => {
  const store = indexedDbStore(fake.factory);
  fake.rows.set('old', { ...edit('old'), queuedAt: 1 });
  fake.state.cutAfter = 1;
  await expect(store.replace({ ...edit('new'), queuedAt: 1 }, ['old'])).rejects.toThrow();
  expect([...fake.rows.keys()]).toEqual(['old']);
  fake.state.cutAfter = Infinity;
  fake.state.transactions = 0;
  await store.replace({ ...edit('new'), queuedAt: 1 }, ['old']);
  expect([...fake.rows.keys()]).toEqual(['new']);
  expect(fake.state.transactions).toBe(1);
});

test('a queued edit takes the place of older edits of the same log only', async () => {
  const added = { key: 'post', path: '/workouts', method: 'POST', body: '{}' };
  await enqueueSave(added, 1);
  await enqueueSave({ ...added, key: 'post2' }, 2);
  await enqueueSave(edit('other', 6), 3);
  await enqueueSave(edit('a'), 4);
  await enqueueSave(edit('b'), 5);
  expect(await keys()).toEqual(['post', 'post2', 'other', 'b']);
});

test('a direct save drops older edits of that log and keeps newer and other ones', async () => {
  await enqueueSave(edit('other', 6), 1);
  await enqueueSave(edit('a'), 2);
  await dropOlder('/workouts/5', 3);
  expect(await keys()).toEqual(['other']);
  await enqueueSave(edit('later'), 9);
  await dropOlder('/workouts/5', 8);
  expect(await keys()).toEqual(['other', 'later']);
});

test('the newest save of a log is remembered, and new logs are not', () => {
  noteSaved('/workouts/5', 10);
  noteSaved('/workouts/5', 7);
  noteSaved('/workouts', 20);
  expect(lastSavedAt('/workouts/5')).toBe(10);
  expect(lastSavedAt('/workouts')).toBe(0);
});
