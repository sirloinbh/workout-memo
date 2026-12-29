// #476: workout saves that could not reach the server wait here (IndexedDB) and are sent later.
// Each entry keeps the request's Idempotency-Key, so a resend after an uncertain first try never makes a second log.

export type QueuedSave = {
  key: string;
  path: string;
  method: string;
  /** The JSON request body, exactly as it was first built. */
  body: string;
  queuedAt: number;
  /** Set when the server rejected the save; the entry then stays until the user discards it. */
  error?: string;
  /** How many times the server answered this save with an error of its own (5xx), see `isSetAside` (#778). */
  failures?: number;
};

/**
 * #778: a save the server failed on this often no longer holds back the ones after it. It is still sent in every run,
 * after the others, so an outage that ends needs no action by the user.
 */
export const setAsideAfter = 3;
export const isSetAside = (entry: QueuedSave): boolean =>
  !entry.error && (entry.failures ?? 0) >= setAsideAfter;

export type QueueStore = {
  all(): Promise<QueuedSave[]>;
  put(entry: QueuedSave): Promise<void>;
  remove(key: string): Promise<void>;
  /** Stores `entry` and removes the entries of `old` in one step: a cut-off keeps either the old state or the new one (#731). */
  replace(entry: QueuedSave, old: readonly string[]): Promise<void>;
};

const dbName = 'workout-memo-offline';
const storeName = 'saves';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export function indexedDbStore(factory: IDBFactory | undefined = globalThis.indexedDB): QueueStore {
  let opened: Promise<IDBDatabase> | undefined;
  const open = () => {
    if (!factory) return Promise.reject(new Error('IndexedDB is not available'));
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: 'key' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
      req.onblocked = () => reject(new Error('IndexedDB open blocked'));
    }).catch((e) => {
      opened = undefined;
      throw e;
    });
    return opened;
  };
  const objects = async (mode: IDBTransactionMode) =>
    (await open()).transaction(storeName, mode).objectStore(storeName);
  return {
    async all() {
      const rows = await request<QueuedSave[]>((await objects('readonly')).getAll());
      return rows.sort((a, b) => a.queuedAt - b.queuedAt || a.key.localeCompare(b.key));
    },
    async put(entry) {
      await request((await objects('readwrite')).put(entry));
    },
    async remove(key) {
      await request((await objects('readwrite')).delete(key));
    },
    async replace(entry, old) {
      const saves = await objects('readwrite');
      const { transaction } = saves;
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () =>
          reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
        saves.put(entry);
        for (const key of old) if (key !== entry.key) saves.delete(key);
      });
    },
  };
}

let store: QueueStore = indexedDbStore();
/** Tests swap the store; returns the previous one. */
export function useQueueStore(next: QueueStore): QueueStore {
  const previous = store;
  store = next;
  return previous;
}

export const listQueue = (): Promise<QueuedSave[]> => store.all();
export const removeQueued = (key: string): Promise<void> => store.remove(key);
export const updateQueued = (entry: QueuedSave): Promise<void> => store.put(entry);

/** Whether an entry is still in the queue: a newer save of the same log, or the user, may have removed it. */
export const isQueued = async (key: string): Promise<boolean> =>
  (await store.all()).some((q) => q.key === key);
export const replaceQueued = (entry: QueuedSave, old: readonly string[]): Promise<void> =>
  store.replace(entry, old);

// #731: when this device last saved each log, so an older queued edit is never sent on top of a newer save.
// `/workouts` (a new log) is not a log of its own: every queued new log is kept.
const savedKey = 'workout-memo:saved-logs:v1';
const savedLimit = 200;
const isLogPath = (path: string) => /^\/workouts\/\d+$/.test(path);
function savedLogs(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(savedKey) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}
/** When this device made the newest save of the log that the server accepted; 0 when it knows of none. */
export const lastSavedAt = (path: string): number => savedLogs()[path] ?? 0;
/** Remembers a save the server accepted. `madeAt` is when the user made it, not when it was sent. */
export function noteSaved(path: string, madeAt: number) {
  if (!isLogPath(path) || madeAt <= lastSavedAt(path)) return;
  const newest = Object.entries({ ...savedLogs(), [path]: madeAt })
    .sort(([, a], [, b]) => b - a)
    .slice(0, savedLimit);
  try {
    localStorage.setItem(savedKey, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    // Without storage the queued entries removed by dropOlder are the only guard.
  }
}

/** After a direct save of a log: older edits of it that still wait on the phone must not replace it (#731). */
export async function dropOlder(path: string, madeAt: number): Promise<void> {
  noteSaved(path, madeAt);
  if (!isLogPath(path)) return;
  try {
    for (const q of await store.all())
      if (q.path === path && q.queuedAt <= madeAt) await store.remove(q.key);
  } catch {
    // The entry stays; the resend sees that this save is newer and asks the user.
  }
}

/**
 * Queues a save; it takes the place of older queued edits of the same log (#731).
 * Resolves false when the phone cannot store it, so the caller keeps its local draft.
 */
export async function enqueueSave(
  save: Omit<QueuedSave, 'queuedAt' | 'error'>,
  now = Date.now(),
): Promise<boolean> {
  try {
    const older = isLogPath(save.path)
      ? (await store.all()).filter((q) => q.path === save.path).map((q) => q.key)
      : [];
    await store.replace({ ...save, queuedAt: now }, older);
    return true;
  } catch {
    return false;
  }
}
