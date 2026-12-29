# 753. End, delete or duplicate a saved routine

[Issue #753](https://github.com/sirloinbh/workout-memo/issues/753)

- **Delete** (after a dialog) removes the plan and its rest days. The routine that started before it becomes active again,
  and the dialog names it, or says that no routine will be active. Saved workouts are never touched.
- **End** keeps the routine in the list, marked as ended, and no routine is active afterwards. An ended routine never comes
  back, not even when a later one is deleted.
- **Duplicate and edit** opens the new routine form filled from the saved plan, with the same start date. The saved plan
  stays until it is deleted.
- The list shows Active, Upcoming or Ended, and each start date.

These rules are a coordinator choice of 2026-12-29, not an owner decision.

## Data

- `031_routine_ended_on.sql` adds the nullable column `routines.ended_on`. No existing row changes. An older app version
  ignores the column, so a rollback needs no database step.
- The backup file carries `ended_on` (still version 4). A file without it restores as "not ended". A merge that finds the
  same plan keeps the existing routine, ended or not.
- A deleted routine can be put back by hand from its `audit_log` rows, which hold the whole plan and its rest days.
- The assistant's `schedule_items` tool plans nothing from the day a routine was ended.

## Checks

- `routines.test.tsx` (30; one test timed out in `waitFor` in a first run under load, then the whole file passed) and `routine-refresh.test.tsx` (7) pass.
- `routine-actions.test.tsx` (8), and in the backend `schedule-items` (4), `backup` (16), `openapi` (7) and `api-contract` (2) tests pass; lint of the changed files and both typechecks pass.
- Chrome at 390x844 and 1440x900 on a production build: open plan, delete dialog and duplicated form, no sideways scrolling; Escape returns focus to the button.
- The new database tests need PostgreSQL, so they run in CI only.
- The routine tests with a fake database also pass after a fix: a row without the new column counts as not ended.
- The four `routines` screenshots were updated from CI run 52567505861: the status badge and the start date are new, nothing else differs.
