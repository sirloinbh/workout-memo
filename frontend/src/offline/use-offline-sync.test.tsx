import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { at } from '../test/at';
import { api } from '../workspace/api';
import { listQueue, type QueuedSave, type QueueStore, useQueueStore } from './queue';
import { useOfflineSync } from './use-offline-sync';

// #483: retry puts a rejected save back to waiting and sends it again.
const rows = new Map<string, QueuedSave>();
const store: QueueStore = {
  all: () => Promise.resolve([...rows.values()]),
  put: (e) => Promise.resolve(void rows.set(e.key, e)),
  remove: (k) => Promise.resolve(void rows.delete(k)),
  replace: (e, old) => {
    for (const k of old) rows.delete(k);
    return Promise.resolve(void rows.set(e.key, e));
  },
};
let previous: QueueStore;
let fail: boolean;
beforeEach(() => {
  rows.clear();
  fail = true;
  previous = useQueueStore(store);
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(JSON.stringify(fail ? { error: 'Enter a title' } : { id: 1, version: 1 }), {
        status: fail ? 400 : 201,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
});
afterEach(() => {
  useQueueStore(previous);
  vi.unstubAllGlobals();
});

test('retry clears the error, resends the save and empties the queue once the server accepts it', async () => {
  rows.set('k', {
    key: 'k',
    path: '/workouts',
    method: 'POST',
    body: JSON.stringify({ title: 'Legs', date: '2026-11-25' }),
    queuedAt: 1,
  });
  const onSynced = vi.fn();
  const { result } = renderHook(() => useOfflineSync({ onSynced }));
  await waitFor(() => expect(result.current.rejected).toHaveLength(1));
  expect(at(result.current.rejected, 0).error).toBe('Enter a title');
  fail = false;
  await act(() => result.current.retry('k'));
  await waitFor(() => expect(result.current.queue).toHaveLength(0));
  expect(await listQueue()).toEqual([]);
  expect(onSynced).toHaveBeenCalled();
});

test('discard removes a rejected save', async () => {
  rows.set('k', {
    key: 'k',
    path: '/workouts',
    method: 'POST',
    body: JSON.stringify({ title: 'Legs', date: '2026-11-25' }),
    queuedAt: 1,
  });
  const { result } = renderHook(() => useOfflineSync({ onSynced: vi.fn() }));
  await waitFor(() => expect(result.current.rejected).toHaveLength(1));
  await act(() => result.current.discard('k'));
  expect(result.current.queue).toHaveLength(0);
});

test('retry of an older edit counts as made now, so it may replace the newer save (#731)', async () => {
  rows.set('k', {
    key: 'k',
    path: '/workouts/5',
    method: 'PUT',
    body: JSON.stringify({ title: 'Legs', date: '2026-11-25', version: 2 }),
    queuedAt: 1,
    error: 'This phone saved the log again after this edit.',
  });
  const { result } = renderHook(() => useOfflineSync({ onSynced: vi.fn() }));
  await waitFor(() => expect(result.current.rejected).toHaveLength(1));
  const before = Date.now();
  await act(() => result.current.retry('k'));
  expect(at(result.current.rejected, 0).queuedAt).toBeGreaterThanOrEqual(before);
});

// #729: a server outage fires no `online` event, so waiting saves are sent again by themselves.
describe('while a save waits for the server', () => {
  let status: number;
  const sends = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  async function start() {
    const onSynced = vi.fn();
    const view = renderHook(() => useOfflineSync({ onSynced }));
    await advance(0);
    expect(view.result.current.waiting).toHaveLength(1);
    expect(sends()).toHaveLength(1);
    return { ...view, onSynced };
  }
  beforeEach(() => {
    vi.useFakeTimers();
    status = 502;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) =>
        Promise.resolve(
          init?.method === 'POST' && status !== 201
            ? new Response('<html>', { status })
            : new Response('{"id":1,"version":1}', { status: 201 }),
        ),
      ),
    );
    rows.set('k', {
      key: 'k',
      path: '/workouts',
      method: 'POST',
      body: JSON.stringify({ title: 'Legs', date: '2026-11-25' }),
      queuedAt: 1,
    });
  });
  afterEach(() => vi.useRealTimers());

  test('it is sent without a reload once the server answers again', async () => {
    const { result, onSynced } = await start();
    status = 201;
    await advance(5_000);
    expect(result.current.queue).toHaveLength(0);
    expect(onSynced).toHaveBeenCalledOnce();
    // Nothing waits any more, so nothing is sent again.
    await advance(600_000);
    expect(sends()).toHaveLength(2);
  });

  test('the wait doubles after each failure and ends with the screen', async () => {
    const { unmount } = await start();
    await advance(5_000);
    expect(sends()).toHaveLength(2);
    await advance(9_000);
    expect(sends()).toHaveLength(2);
    await advance(1_000);
    expect(sends()).toHaveLength(3);
    unmount();
    await advance(600_000);
    expect(sends()).toHaveLength(3);
  });

  test('a save that is set aside is sent on the timer only, and Retry starts it afresh (#778)', async () => {
    const { result } = await start();
    await advance(15_000);
    expect(sends()).toHaveLength(3);
    expect(result.current.waiting).toHaveLength(0);
    expect(result.current.setAside).toHaveLength(1);
    await act(async () => {
      await api('/goals');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(sends()).toHaveLength(3);
    await advance(20_000);
    expect(sends()).toHaveLength(4);
    status = 201;
    await act(() => result.current.retry('k'));
    expect(result.current.queue).toHaveLength(0);
  });

  test('coming back to the foreground sends it at once', async () => {
    const { result } = await start();
    status = 201;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.queue).toHaveLength(0);
  });

  test('another request that succeeds sends it at once', async () => {
    const { result } = await start();
    status = 201;
    await act(async () => {
      await api('/goals');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.queue).toHaveLength(0);
  });
});
