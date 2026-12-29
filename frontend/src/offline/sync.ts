import { RequestError } from '../lib/api';
import { api, Unreachable } from '../workspace/api';
import {
  isQueued,
  lastSavedAt,
  listQueue,
  noteSaved,
  type QueuedSave,
  removeQueued,
  replaceQueued,
  updateQueued,
} from './queue';

export type SyncResult = {
  /** Saves the server accepted (removed from the queue). */
  sent: number;
  /** Saves that replaced a copy edited on another device meanwhile (#476: last write wins). */
  replaced: { title: string; date: string }[];
  /** The connection failed again; the rest of the queue is untouched. */
  offline: boolean;
};

const conflictText = 'edited on another device';
const olderEdit =
  'This phone saved the log again after this edit. Retry replaces that newer save with this older edit; Discard keeps the newer save.';

function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 15) | 64;
  bytes[8] = ((bytes[8] ?? 0) & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The server's current version of the log a queued PUT edits, or null when the log no longer exists. */
async function currentVersion(entry: QueuedSave): Promise<number | null> {
  try {
    return (await api<{ version: number }>(entry.path)).version;
  } catch (e) {
    if (e instanceof RequestError && e.status === 404) return null;
    throw e;
  }
}

/** Keeps the entry with its error. An entry that a newer save removed meanwhile (#731) stays removed. */
async function reject(entry: QueuedSave, error: string) {
  if (await isQueued(entry.key)) await updateQueued({ ...entry, error });
}

async function accepted(entry: QueuedSave) {
  noteSaved(entry.path, entry.queuedAt);
  await removeQueued(entry.key);
}

/**
 * Sends the queued saves in order. A rejected save stays with its error and later saves still go out;
 * a lost connection stops the run. A queued edit that hits a version conflict is resent on top of the
 * server's current version, so the phone's copy wins and the caller can tell the user. That holds only against another
 * device: when this phone saved the same log after the edit was queued, the user chooses (#731).
 */
export async function flushQueue(): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, replaced: [], offline: false };
  for (const entry of await listQueue()) {
    // The list was read at the start; a newer save of the same log may have removed this entry since (#731).
    if (entry.error || !(await isQueued(entry.key))) continue;
    const payload = JSON.parse(entry.body) as { title: string; date: string; version?: number };
    try {
      await api(entry.path, entry.method, payload, entry.key);
      await accepted(entry);
      result.sent++;
    } catch (e) {
      if (e instanceof Unreachable) {
        result.offline = true;
        return result;
      }
      const message = e instanceof Error ? e.message : 'The save was rejected';
      if (
        entry.method === 'PUT' &&
        e instanceof RequestError &&
        e.status === 409 &&
        message.includes(conflictText)
      ) {
        let live = entry;
        try {
          const version = await currentVersion(entry);
          if (version === null) {
            await reject(entry, 'The log was deleted on another device.');
            continue;
          }
          // Checked after the request above, so a save that finished meanwhile counts too.
          if (!(await isQueued(entry.key))) continue;
          if (lastSavedAt(entry.path) >= entry.queuedAt) {
            await reject(entry, olderEdit);
            continue;
          }
          const retry = { ...payload, version };
          const key = newKey();
          // Replace the entry first, in one step: if the resend is cut off, the queue still holds the edit.
          const next = { ...entry, key, body: JSON.stringify(retry) };
          await replaceQueued(next, [entry.key]);
          live = next;
          await api(entry.path, entry.method, retry, key);
          await accepted(live);
          result.sent++;
          result.replaced.push({ title: payload.title, date: payload.date });
          continue;
        } catch (again) {
          if (again instanceof Unreachable) {
            result.offline = true;
            return result;
          }
          await reject(live, again instanceof Error ? again.message : 'The save was rejected');
          continue;
        }
      }
      await reject(entry, message);
    }
  }
  return result;
}
