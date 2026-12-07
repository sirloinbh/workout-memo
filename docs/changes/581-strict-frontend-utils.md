# Strictest compiler flags, step 2: frontend source (#581)

## Purpose

Part of #581 (epic #574): the frontend source has to compile under the strictest preset of `@sirloinbh/tsconfig` before the central registry turns it on. This PR fixes every frontend source file (not tests) that is not in a file owned by an open PR; the tests and `activity-calendar.tsx` follow. No behavior change, no tsconfig touched.

## Changes

| File                                                | Change                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `cardio/format.ts`, `date.ts`                       | Destructured numbers default to `NaN`, which is what an absent value already produced                                           |
| `date-range.ts`, `cardio/stats.ts`                  | The month name lookup falls back to an empty label (the month is always 1 to 12)                                                |
| `offline/sync.ts`, `workspace/use-workout-draft.ts` | The random key bytes are read with `?? 0` before masking (the array has 16 bytes)                                               |
| `progression.ts`                                    | The session number is computed once; the split's list is read with `?.push`                                                     |
| `cardio/activity-file.ts`                           | The first lap, the maximum heart-rate element and each ZIP entry are checked; `ReadOptions.xml` accepts an explicit `undefined` |
| `inbody.ts`, `cardio/import-rows.ts`                | Regex capture groups fall back to `''`; the date range is `null` when no date is found                                          |

| `cardio/*.tsx`, `cardio/import-check.ts`, `cardio-goals/goal-form.tsx`, `inbody-import.tsx` | Optional props accept `undefined`; index signatures read with brackets; list lookups use `nth` where the index was already valid |
| `routine-cardio.ts`, `routines.tsx`, `routines/*`, `body.tsx`, `workspace/*` | `| undefined` on optional fields, `??` fallbacks, `nth` for set rows in the workout editor, a guard for an unknown split count |

## Notes

- No `!` or `as` was added.
- Verified with the preset extended locally in `frontend/tsconfig.json` (uncommitted): these files report no errors.

## Verification

- `npm run check`: passed (frontend 1162 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
