import { useCallback, useEffect, useRef, useState } from 'react';

import { onApiSuccess } from '../workspace/api';
import { isSetAside, listQueue, type QueuedSave, removeQueued, updateQueued } from './queue';
import { flushQueue } from './sync';

/** The wait before the next automatic send: 5 s after the first failure, doubled each time, at most 5 minutes (#729). */
const firstWait = 5_000;
const longestWait = 300_000;

/**
 * #476: the queue of saves waiting for the server. It is sent when the app opens, when the browser
 * comes back online, and when a new save is queued. #729: while saves wait it is also sent on a timer, when the app
 * comes back to the foreground and after any other request succeeds, because a server outage fires no `online` event.
 * `onSynced` runs after the server took any of them.
 */
export function useOfflineSync({ onSynced }: { onSynced: () => void | Promise<unknown> }) {
  const [queue, setQueue] = useState<QueuedSave[]>([]);
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const running = useRef(false);
  const again = useRef(false);
  const failures = useRef(0);
  const waitingNow = useRef(false);
  const unsent = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(false);
  const synced = useRef(onSynced);
  synced.current = onSynced;

  const refresh = useCallback(async () => {
    let rows: QueuedSave[] = [];
    try {
      rows = await listQueue();
    } catch {
      // Without IndexedDB nothing can wait.
    }
    // #778: a set-aside save is sent on the timer only, not after every request that succeeds.
    waitingNow.current = rows.some((q) => !q.error && !isSetAside(q));
    unsent.current = rows.some((q) => !q.error);
    setQueue(rows);
  }, []);

  const flush = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    clearTimeout(timer.current);
    setSending(true);
    try {
      do {
        again.current = false;
        let result;
        try {
          result = await flushQueue();
        } catch {
          break;
        }
        failures.current = result.offline && !result.sent ? failures.current + 1 : 0;
        if (result.sent > 0) {
          await synced.current();
          setNotice(
            result.replaced.length
              ? result.replaced
                  .map(
                    (r) =>
                      `The server copy of "${r.title}" (${r.date}) was replaced by the version saved on this phone.`,
                  )
                  .join(' ')
              : `Sent ${result.sent} saved ${result.sent === 1 ? 'workout' : 'workouts'} from this phone to the server.`,
          );
        }
      } while (again.current);
    } finally {
      running.current = false;
      await refresh();
      setSending(false);
      clearTimeout(timer.current);
      if (mounted.current && unsent.current)
        timer.current = setTimeout(
          () => void flush(),
          Math.min(firstWait * 2 ** Math.max(0, failures.current - 1), longestWait),
        );
    }
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    void flush();
    const online = () => void flush();
    const ifWaiting = () => {
      // The queue's own requests succeed too; they are not a reason to start again.
      if (waitingNow.current && !running.current) void flush();
    };
    const visible = () => {
      if (document.visibilityState === 'visible') ifWaiting();
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    const stopListening = onApiSuccess(ifWaiting);
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visible);
      stopListening();
    };
  }, [flush]);

  const discard = useCallback(
    async (key: string) => {
      try {
        await removeQueued(key);
      } catch {
        // The entry stays listed; the user can try again.
      }
      await refresh();
    },
    [refresh],
  );

  // #483: a rejected or set-aside (#778) save goes back to waiting (its error cleared) and is sent again at once.
  const retry = useCallback(
    async (key: string) => {
      try {
        const entry = (await listQueue()).find((q) => q.key === key);
        if (entry) {
          const { error: _error, failures: _failures, ...waiting } = entry;
          // The user chose this edit, so it counts as made now: it may replace a newer save of the log (#731).
          await updateQueued({ ...waiting, queuedAt: Date.now() });
        }
      } catch {
        // The entry stays rejected; the user can try again.
      }
      await flush();
    },
    [flush],
  );

  return {
    queue,
    waiting: queue.filter((q) => !q.error && !isSetAside(q)),
    setAside: queue.filter(isSetAside),
    rejected: queue.filter((q) => q.error),
    notice,
    /** A send is running. */
    sending,
    dismissNotice: () => setNotice(''),
    flush,
    retry,
    discard,
  };
}
export type OfflineSync = ReturnType<typeof useOfflineSync>;
