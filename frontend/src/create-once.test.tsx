import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { useCreateOnce } from './create-once';
import { RequestError } from './lib/api';
import { GENERIC_FAILURE, Unreachable } from './workspace/api';

function mount() {
  const client = new QueryClient();
  const refreshed = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const keys: string[] = [];
  const { result } = renderHook(() => useCreateOnce(), { wrapper });
  const create = (body: unknown, answer: () => Promise<unknown>) =>
    result.current(
      body,
      (key) => {
        keys.push(key);
        return answer();
      },
      [['goals']],
    );
  return { create, keys, refreshed };
}
const ok = () => Promise.resolve({ id: 1 });

test.each([
  ['a timeout', new RequestError('The request timed out', undefined, 'timeout')],
  ['a proxy error', new RequestError(GENERIC_FAILURE, 502)],
  ['no connection', new Unreachable('Cannot reach the server.')],
])('after %s the list is read again and the same record keeps its key', async (_, error) => {
  const { create, keys, refreshed } = mount();
  await expect(create({ a: 1 }, () => Promise.reject(error))).rejects.toThrow(
    /may be saved already: check the list/,
  );
  expect(refreshed).toHaveBeenCalledWith({ queryKey: ['goals'] });
  await create({ a: 1 }, ok);
  expect(keys[1]).toBe(keys[0]);
  // Answered: the same content again is a new record.
  await create({ a: 1 }, ok);
  expect(keys[2]).not.toBe(keys[0]);
});

test('a refusal is shown as it is and the next save has a new key', async () => {
  const { create, keys, refreshed } = mount();
  const refusal = new RequestError('Check the goal end date', 400);
  await expect(create({ a: 1 }, () => Promise.reject(refusal))).rejects.toBe(refusal);
  expect(refreshed).not.toHaveBeenCalled();
  await create({ a: 1 }, ok);
  expect(keys[1]).not.toBe(keys[0]);
});

test('an error the app reports says nothing about a saved record', async () => {
  const { create, refreshed } = mount();
  const failure = new RequestError('The goal could not be saved', 500);
  await expect(create({ a: 1 }, () => Promise.reject(failure))).rejects.toBe(failure);
  expect(refreshed).not.toHaveBeenCalled();
});
