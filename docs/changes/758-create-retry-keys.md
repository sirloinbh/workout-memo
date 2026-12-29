# 758. Saving again after a lost answer does not add a second record

[Issue #758](https://github.com/sirloinbh/workout-memo/issues/758)

- New cardio records, goals, cardio goals and routines are sent with an `Idempotency-Key`, as workouts are. When the
  answer is lost, saving the unchanged form again sends the same key, and the server answers with the first record.
- After a lost answer (no connection, a timeout, the proxy's error page) the list is read again before the form can be saved again, and
  the message says to check it. The form waits at most 10 seconds for that.
- A key is stored in `workout_requests` in the transaction of the insert, with the record id only. The table was made for
  workouts but holds nothing specific to them, so there is no migration.
- A repeat for a record that was deleted since is refused (409), so a late repeat does not bring it back.

## Limits

- Changing the form after a lost answer makes it a new record. That is why the message asks to check the list first.
- The key lives as long as the open form (cardio records, goals) or the page (cardio goals, routines).

## Checks

- New: `create-once.integration.test.ts` (all four paths; needs PostgreSQL, so CI only), `create-once.test.tsx` and a
  cardio panel test.
