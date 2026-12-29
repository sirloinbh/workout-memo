# 735. Keep the workout list on screen during background refetches

[Issue #735](https://github.com/sirloinbh/workout-memo/issues/735)

- The workout list shows its placeholders only while a period loads for the first time. A later refetch keeps the rows, so
  open details, focus and scroll position stay; a hidden status line tells screen readers, as on Body records.
- Goals, machines, brands and official weights no longer count for this list.

## Checks

- `period.test.tsx` (30), `set-completion.test.tsx` (9) and `loading-placeholders.test.tsx` (14) pass; lint of the changed files and the frontend typecheck pass.
- Chrome at 390x844 and 1440x900 on a production build: a delete with a slowed refetch showed no placeholders and an open record stayed open.
