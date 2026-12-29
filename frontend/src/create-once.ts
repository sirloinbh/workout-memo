import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { RequestError } from './lib/api';
import { createRetryKeys } from './lib/retry-keys';
import { type Changed, GENERIC_FAILURE, Unreachable } from './workspace/api';

// How long a form waits for its lists after a lost answer; a dead connection must not hold it for a minute.
const refreshLimitMs = 10_000;

const serverError = (e: unknown) => e instanceof RequestError && (e.status ?? 0) >= 500;
/**
 * No answer from the app itself, so the record may or may not be stored. A 5xx without a message is the proxy's page;
 * one with a message is the app's, which rolled the create back.
 */
const unanswered = (e: unknown) =>
  e instanceof Unreachable ||
  (e instanceof RequestError &&
    (e.kind !== 'http' || (serverError(e) && e.message === GENERIC_FAILURE)));

/**
 * #758: creates one record from a form. `send` gets the retry key to put in the `Idempotency-Key` header; it stays the
 * same while the same `body` gets no answer, so saving again does not add a second record. After a lost answer the
 * `lists` are read again before the error is thrown, so the user can see whether the record is there.
 */
export function useCreateOnce() {
  const client = useQueryClient();
  const [keys] = useState(() => createRetryKeys());
  return async <T>(body: unknown, send: (key: string) => Promise<T>, lists: Changed) => {
    try {
      const saved = await send(keys.keyFor(JSON.stringify(body)));
      keys.answered();
      return saved;
    } catch (e) {
      if (!unanswered(e)) {
        if (!serverError(e)) keys.answered();
        throw e;
      }
      await Promise.race([
        Promise.all(lists.map((queryKey) => client.invalidateQueries({ queryKey }))),
        new Promise((resolve) => setTimeout(resolve, refreshLimitMs)),
      ]);
      const reason = (e as Error).message.replace(/\.$/, '');
      throw Error(
        `${reason}. It may be saved already: check the list before you change this form. Saving it unchanged does not add it twice.`,
        { cause: e },
      );
    }
  };
}
