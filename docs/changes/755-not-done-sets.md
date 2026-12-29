# 755. Ask about sets not marked done

[Issue #755](https://github.com/sirloinbh/workout-memo/issues/755)

## Changes

- Saving a valid workout that has sets not marked done asks first: **Mark all done and save** or **Save as is**. Escape goes
  back to the editor. Nothing is sent before the answer, and Retry save after a failure does not ask again.
- Each exercise shows its own completed count with **Mark all done** beside it.
- Every such set counts for the question, also one at 0 kg: a bodyweight set has no weight, so the weight cannot tell a
  blank set from a done one.
- `frontend/src/test/save-workout.ts` saves a workout "as is" for the tests that are about something else.

## Checks

- `set-completion.test.tsx` (12 passed), `workout-draft.test.tsx` (36), `exercise-groups.test.tsx` (4),
  `new-workout-defaults.test.tsx` (6), `loading-placeholders.test.tsx` (7), `routine-progress.test.tsx` (11),
  `single-memo.test.tsx` (2), lint of the changed files and the frontend typecheck pass locally. The full suites and e2e
  run in CI only.
- Chrome at 390x844 and 1440x900, a production build with the fixed UI fixtures: the count and button per exercise, the
  question, focus back on Save record after Escape; no sideways scrolling.
- The four `workout-editor` visual baselines come from the CI run 52554600974 of this branch. Only the "Completed n / m"
  row with "Mark all done" is new in them; the other 52 images did not change.
