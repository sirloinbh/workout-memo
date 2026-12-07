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

- `components/toggle-chips.test.tsx` (not a managed file) is fixed here. The managed `ai-shell.test.tsx` and `vitals.ts` fixes arrived with sync PR #675.
- The backend tests are a separate change by another lane, with the same helper shape in `backend/test/at.ts`.
- Verified with the preset extended locally in `frontend/tsconfig.json` (uncommitted): no errors remain, in the frontend or the backend.

## Verification

- `npm run check`: passed (frontend 1166 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
