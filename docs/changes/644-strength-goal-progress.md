# #644 Numeric progress and a bullet chart for strength goals

## Why

`GET /api/goals` returned only `achieved`, so strength goals showed a target and a badge but no progress, unlike cardio goals (#586).

## Changes

| File                                                         | Change                                                                                                                                                                                                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/goals.ts`                                | Adds `best_weight`: the heaviest completed set of the exercise with at least the target reps in the goal period (up to today), or `null`. `achieved` is now `best_weight >= target_weight`, the same rule as before. Read-only query, no migration |
| `docs/api.md`, `backend/src/openapi.ts`, `docs/openapi.json` | Describe `best_weight`                                                                                                                                                                                                                             |
| `backend/test/goals.test.ts`                                 | Checks `best_weight` across the existing boundary scenarios (runs with a test DB, in CI)                                                                                                                                                           |
| `workspace/goal-progress.tsx`                                | `GoalProgress`: a `BulletChart` (`role="meter"`) of best weight against the target                                                                                                                                                                 |
| `workspace/goals-page.tsx`                                   | Each strength goal card shows it                                                                                                                                                                                                                   |
| `workspace/dashboard-page.tsx`                               | A "Goal progress" card lists up to three open goals (not achieved, period not over) with it                                                                                                                                                        |
| `workspace/model.ts`, `goal-list.test.tsx`                   | `Goal.best_weight`; tests for both screens                                                                                                                                                                                                         |

## Notes

- Only sets with at least the target reps count, so a heavier set with fewer reps does not move the bar; the label says "Best weight at N+ reps".
- Visual baselines for the dashboard and goals screens change; they are regenerated from the CI `visual-baselines` artifact.

## Visual baselines

12 files under `e2e/__screenshots__/ui-visual.spec.ts/` were updated from the CI `visual-baselines` artifact: `dashboard`, `goals` and `goal-editor` at 360, 390, 768 and 1280. The goals and dashboard screens gain the bullet charts (the goal editor modal shows the goals page behind it). The e2e goal fixtures in `e2e/support/ui-fixtures.ts` now carry `best_weight`.
