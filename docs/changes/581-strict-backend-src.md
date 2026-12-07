# Strictest compiler flags, step 1: shared contract and backend source (#581)

## Purpose

#581 moves workout-memo onto the strictest preset of `@sirloinbh/tsconfig` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`). The tsconfigs are managed files, so the flags are only turned on by the central registry once the whole app compiles clean. This first PR makes `shared/contract.ts` and the backend source clean; it changes no behavior and does not touch a tsconfig. Part of #581 (epic #574).

## Changes

| File                                                                                          | Change                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/contract.ts` (and its generated copy `backend/src/contract.ts`)                       | New `nth(list, index)` that returns the item or throws a `RangeError`, used where an index was already checked; the slot placement loop reads the target once and checks it; `rank` has an explicit tuple type; `progressionStep` accepts `undefined` for its optional fields |
| `backend/src/app.ts`                                                                          | `auth` and `toolsPublicKey` options accept an explicit `undefined`                                                                                                                                                                                                            |
| `backend/src/server.ts`, `web-push.ts`, `backup.ts`, `backup-schema.ts`, `routes/workouts.ts` | Environment variables, `res.locals` and `req.params` are read with bracket access                                                                                                                                                                                             |
| `backend/src/records.ts`                                                                      | The last row is checked instead of assumed                                                                                                                                                                                                                                    |

## Notes

- No `!` or `as` was added. `nth` throws where the old code would have thrown a `TypeError` on `undefined`, so behavior for valid input is unchanged.
- `backend/src/standard/vitals.ts` (one error, `raw.split(...)[0].replace`) is a managed file and is left for the central templates (`templates/vitals/backend/src/standard/vitals.ts`); four errors in managed kit tests (`components/layout/ai-shell.test.tsx`, `components/toggle-chips.test.tsx`) are in the same position.
- Verified locally with the preset extended in `backend/tsconfig.json` and `frontend/tsconfig.json` (uncommitted): the backend source and `shared/contract.ts` report no errors. The backend tests (`backend/test`, about 640 errors) and the frontend are the next steps.

## Verification

- `npm run check`: passed (frontend 1162 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
