# 742. A deload target below the working weight for light exercises

[Issue #742](https://github.com/sirloinbh/workout-memo/issues/742)

- A deload week takes 10% off and rounds to the exercise's own weight step (5 kg when none is set) instead of always to
  2.5 kg. When that did not go down, it takes one step off.
- Where one step off would be 0 kg, 0.5 kg steps are used, and half the weight at 0.5 kg or less. So every weighted
  exercise deloads to more than 0 and less than its working weight.
- The stall card now uses the same function (`deloadWeight` in `shared/contract.ts`).

| Working weight, 5 kg step | 42.5 | 12.5 | 10  | 7   | 5   | 2   | 1   | 0.5  |
| ------------------------- | ---- | ---- | --- | --- | --- | --- | --- | ---- |
| Before                    | 37.5 | 12.5 | 10  | 7.5 | 5   | 2.5 | 0   | 0    |
| Now                       | 40   | 10   | 5   | 5   | 4.5 | 1.5 | 0.5 | 0.25 |

**Deload targets of running routines can change** at once, also for heavier weights: 115 kg with a 5 kg step deloads to
105 kg, before 102.5 kg. A smaller weight step in the exercise settings gives finer deloads. Saved workouts and saved
plans do not change.

The rule for light weights is a coordinator choice of 2026-12-30, not an owner decision.

## Checks

- Backend `routine-progression` (13), `stalls` (7), `routine-cycle` (4), `routine-progress` (15), `routine-cardio` (11), `weight-steps` (1) and `routines` (53) tests pass.
- Frontend `routines.test.tsx` (30), `routine-stalls.test.tsx` (2), `routine-progress.test.tsx` (11) and `new-workout-defaults.test.tsx` (6) pass; lint, both typechecks and the contract check pass.
- No browser check: no layout changed, only numbers.
