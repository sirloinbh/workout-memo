# #579 One injectable today for the backup and SQL date paths

## Why

`createApp` takes a `today` function, but the backup file names formatted their own Seoul date and the analysis, records, goal and goal-suggestion routes asked the database for `CURRENT_TIMESTAMP`. A test could not fix the clock on those paths.

## Changes

| File                                                            | Change                                                                                          |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `backend/src/app.ts`                                            | Passes `today` to the backup, goal, analysis and weight-step routes                             |
| `backend/src/backup.ts`                                         | Drops the local Seoul formatter; file names use `today()`                                       |
| `backend/src/routes/analysis.ts`, `goals.ts`, `weight-steps.ts` | The date is a SQL parameter instead of `seoulTodaySql`                                          |
| `backend/src/routes/shared.ts`                                  | `seoulTodaySql` removed                                                                         |
| `backend/test/pinned-today.integration.test.ts`                 | Pins the clock and checks analysis, goal judgment, the goal suggestion and the three file names |

## Notes

Behavior with the default clock is the same: `seoulToday()` and the database both give the Seoul date.
