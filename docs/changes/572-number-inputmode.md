# Number fields open the right phone keypad (#572)

## Purpose

Every workout-memo screen should work on a 375 px phone (epic #582, project-standards#1314). The phone-width e2e project (`mobile`, 375x812 touch, from project-standards#1349) already runs on every spec in CI: 114 mobile tests ran on main at `7d384b7` with no horizontal overflow failure, so no layout fix was needed. The remaining task was the numeric keypad on number fields.

## Changes

| File                                                                                                                                                    | Change                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/workspace/goal-form.tsx`, `workspace/machine-editor.tsx`, `routines/steps.tsx`, `routines/cardio-editor.tsx`, `routines/split-editor.tsx` | 12 `type="number"` inputs set `inputMode`: `decimal` for weight, distance and amount fields that take fractions, `numeric` for counts, days, reps, sets and seconds. No money fields exist in this app. |
| `frontend/src/input-mode.test.ts`                                                                                                                       | Guard test: every `type="number"` input in the app screens (outside the shared `components/`) sets `inputMode`.                                                                                         |

## Notes

- Inputs that already set `inputMode` (body, cardio form, workout editor, level setup, cardio goals) and the shared kit inputs are unchanged.
- The change is an attribute only; the layout does not change. A browser check at 390x844 and 1440x900 was not run because no test DB or API is available in this lane; the mobile e2e project in CI covers the screens.

## Verification

- `npm test -w frontend -- src/input-mode.test.ts src/routines`: 21 passed.
- `npm run lint`, `npm run typecheck`: clean.
- `npm run check`: passed (frontend 184 files, 1120 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
