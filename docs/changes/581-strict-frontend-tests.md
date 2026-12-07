# Strictest compiler flags, step 3: frontend tests and the activity calendar (#581)

## Purpose

Part of #581 (epic #574): the last frontend errors under the strictest preset of `@sirloinbh/tsconfig`. The user chose to fix test reads with a throwing helper instead of leaving tests out of the preset (option A). No behavior change and no tsconfig touched.

## Changes

| File                              | Change                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `frontend/src/test/at.ts` (new)   | `at(list, index)` returns the item (negative counts from the end) or throws `RangeError`; `defined(value)` returns the value or throws `TypeError`. A miss in a test is a test bug, so it fails loudly |
| About 30 `*.test.ts(x)` files     | `list[0]` reads become `at(list, 0)`, and a failed `find` or match group goes through `defined(...)`; index signatures are read with brackets; `override` on a fake worker method                      |
| `cardio/activity-fit.test.ts`     | `fit()` takes `withStart` so the "no start time" case omits the field instead of passing `undefined`; a byte edit no longer assigns through a call                                                     |
| `workspace/activity-calendar.tsx` | The month and the first day of a week fall back instead of assuming (its earlier PR #667 is merged)                                                                                                    |

## Notes

- `components/toggle-chips.test.tsx` (not a managed file) is fixed here. The three errors in the managed `components/layout/ai-shell.test.tsx` are fixed centrally (design-system 1.6.1) and arrive with the next sync PR.
- The backend tests are a separate change by another lane, with the same helper shape in `backend/test/at.ts`.
- Verified with the preset extended locally in `frontend/tsconfig.json` (uncommitted): only the three errors in the managed `ai-shell.test.tsx` remain.

## Verification

- `npm run check`: passed (frontend 1166 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
