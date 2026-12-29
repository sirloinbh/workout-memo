# 736. Lists no longer claim to be empty while loading or after a failed load

[Issue #736](https://github.com/sirloinbh/workout-memo/issues/736)

- Goals and Machines show placeholders while their first load runs. After a failed load, they and the workout list show no
  empty state; the banner with the error and Reconnect stands for it.
- An empty period says "No workout records in the selected period". "Log your first record" is left for an account with
  no name used in a log, a goal or a routine, which the already loaded exercise names tell. An account with only a goal
  or a routine gets the neutral text, which is true as well.
- The load error is above the content on every page. The other shared banners stay where they were.

## Checks

- `loading-placeholders.test.tsx` (14), `goal-list.test.tsx` (6), `routing.test.tsx`, `machines.contract.test.tsx` and `period.test.tsx` pass; lint of the changed files and the frontend typecheck pass.
- Chrome at 390x844 and 1440x900 on a production build: a failed goals load and an empty day with history, no sideways scrolling.
