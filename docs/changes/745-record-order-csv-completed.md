# 745, 744. Count records in time order and mark planned sets in the CSV

Issues [#745](https://github.com/sirloinbh/workout-memo/issues/745) and
[#744](https://github.com/sirloinbh/workout-memo/issues/744).

- New records, the record board and the analysis read sets by date, log id and position in the log. They used the set id
  before, but every edit deletes and re-inserts the sets of a log. A note fix in a morning log moved it behind the
  evening log, and the weekly summary could count one record too many.
- The workouts CSV has two new last columns, `completed` and `rpe`. The other columns keep their positions.
- A set that was only planned has an empty `volume_kg`, so the column adds up to the volume the app shows.

Two logs of one day are ordered by when they were first saved: a log has no time of day.

## Checks

- New database tests: the records of a day before and after an edit, and the CSV volume against
  `GET /api/workouts/activity`. They need PostgreSQL, so they run in CI only.
- Lint and format of the changed files, the backend typecheck and `backup.test.ts` pass locally.
