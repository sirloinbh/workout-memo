import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { type Changed, changed } from './api';

/**
 * #576: one write owned by the page that makes it. `run` sends the request, then refetches only the `changes` lists
 * (the workout lists by default), then calls `done`. The page shows `error` and disables its controls while `saving`.
 */
export function useWrite() {
  const client = useQueryClient();
  const [error, setError] = useState('');
  const mutation = useMutation({
    mutationFn: ({ send }: { send: () => Promise<unknown>; changes: Changed }) => send(),
    onSuccess: (_data, { changes }) =>
      Promise.all(changes.map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
  const run = async (
    send: () => Promise<unknown>,
    done?: () => void,
    changes: Changed = changed.workouts,
  ) => {
    setError('');
    try {
      await mutation.mutateAsync({ send, changes });
      done?.();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return { run, saving: mutation.isPending, error };
}
