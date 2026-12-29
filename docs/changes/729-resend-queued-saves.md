# 729. Resend queued workout saves after a server outage or a temporary error

[Issue #729](https://github.com/sirloinbh/workout-memo/issues/729). Changes the behaviour of
[#476](476-offline-save-queue.md) and [#483](483-sync-status.md).

- While a save waits, the queue is sent again on a timer (5 s after the first failure, doubled each time, at most
  5 minutes), when the app comes back to the foreground, and after any other request succeeds. Before, only an app start
  and the browser's `online` event did it, and a server outage fires neither.
- Only a definite refusal (a 4xx other than 401, 408 and 429) marks a save as rejected. An ended session, a rate limit,
  a 5xx (also with a JSON body) or no answer stops the run and leaves every save waiting without an error.
- The waiting list has one "Send now" button for the whole list, because the saves are always sent in order. Its text
  now says that a log is sent as soon as the server answers.
- Limit: saves are sent in order, so one that always gets a 5xx holds back the later ones. They stay on the phone and
  are listed as waiting.

## Tests

- `offline/sync.test.ts`: 401 (JSON and HTML), 429, JSON 500 and 502 leave the saves waiting, also in the middle of
  resolving a conflict.
- `offline/use-offline-sync.test.tsx`: sent by the timer after a 502, the doubling wait, the foreground, another request.
- `offline/sync-status.test.tsx`: Send now.
- `e2e/offline-save.spec.ts` checks the list and the button at 390 and 1280 px (CI).
