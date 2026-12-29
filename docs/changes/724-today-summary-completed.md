# 724. The today_summary tool counts only completed sets

[Issue #724](https://github.com/sirloinbh/workout-memo/issues/724)

- `today_summary` counted planned sets and their weight as done. It now counts completed sets only, like the weekly
  summary and the screens, and a journal without a completed set is not a workout yet.

## Checks

- `today-summary.test.ts` (2) passes; lint of the changed files and the backend typecheck pass.
- The new database test needs PostgreSQL, so it runs in CI only. No screen changed.
