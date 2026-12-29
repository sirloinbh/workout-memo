# 732. Refresh today's routine after writes and when the date changes

[Issue #732](https://github.com/sirloinbh/workout-memo/issues/732)

- Today's routine is a query (`['routine-progress']`) instead of local state. Workout saves and deletes, the offline
  sync, cardio saves, deletes and imports, a new routine, and a restore refetch it, so the card is current without a
  page change.
- It loads on the day log and while the workout editor is open. Other pages make no `/api/routine-progress` request.
  "Log workout" on the dashboard loads it at the click, so the new journal still starts with today's sets.
- When the app comes back to the foreground on another date (Asia/Seoul), the routine loads again, and a reference date
  that was on the old today moves to the new one. A date the user chose stays.
- "Log workout" and "Log with today's routine" never use an earlier day's plan: they load the current one first. If that
  fails, or takes longer than 3 seconds, "Log workout" opens with empty sets and today's date, so logging works without
  the server. "Log with today's routine" opens nothing, and the card shows the error.
- Not done: the optional task to drop the unused `days` and top-level `excluded` from the response. It changes the API
  contract and nothing depends on it.

## Tests

- `routine-refresh.test.tsx`: both buttons past midnight (with and without the server), the date change with a followed
  and a chosen day, a cardio save, a workout delete, and pages that make no request.
- `routine-progress.test.tsx` now fixes the clock to its fixture's day.
