# 749. Load the workout calendar from a daily summary

[Issue #749](https://github.com/sirloinbh/workout-memo/issues/749)

- `GET /api/workouts/activity?from&to` returns one row a day: the completed volume and the number of completed sets. A
  day without a completed set is left out.
- The workout calendar and its streak read it instead of 401 days of workouts with every set and note. The dashboard cards
  read it too for the change from the previous period.
- The reads stay under the `workouts` query key, so a save still refreshes them.

## Checks

- `activity-calendar` (8), `period` (29), `custom-range` (6), `routing` (22) and `loading-placeholders` (7) tests pass; backend `api-contract` and `openapi` tests pass; lint and all typechecks pass.
- Chrome at 390x844 and 1440x900 on a production build: the dashboard asks for its own period and two daily reads only; calendar and card changes show, no sideways scrolling.
- The new database test needs PostgreSQL, so it runs in CI only.
