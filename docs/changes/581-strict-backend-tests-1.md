# #581 Backend tests under the strictest tsconfig, part 1: helper and mechanical fixes

Refs #581. Part of making the backend tests compile with the `@sirloinbh/tsconfig` strictest preset (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, ...). The managed tsconfigs are unchanged; the preset was checked with a local, uncommitted config.

## Changes

| File                                       | Change                                                                                                                                                                                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/test/at.ts` (new)                 | `at(list, index)` (a negative index counts from the end, throws `RangeError`) and `defined(value, what)` (throws `TypeError`), the same names and signatures as `frontend/src/test/at.ts`. A missing row fails the test where it happened |
| `backend/test/*.test.ts` (45 files)        | `process.env.TEST_DATABASE_URL` and other index-signature reads use `['name']` (151 errors); `rows[0].x` becomes `at(rows, 0).x`, and `const x = rows[n]` / `.find(...)` initializers use `at` / `defined`, with no `!` or `as`           |
| `backend/test/routine-progression.test.ts` | Imports the helper as `nth`, because the file has its own `at(date, ...)` lookup                                                                                                                                                          |
| `backend/test/routines.test.ts`            | Keeps the narrowing after `split.cardio = ...` with a local `split`                                                                                                                                                                       |

## Result

Strictest typecheck of `backend/test`: 644 errors before, 201 after (counted with the local config). The rest are handled in the next parts: destructuring, `string | undefined` arguments (TS2345), `exactOptionalPropertyTypes` (TS2379, TS2412, TS2322) and overloads (TS2769).
`src/standard/vitals.ts` has 1 error under the preset; it is a managed file and is not changed here.

## Verification

- `npm run lint`: passed. `npm run typecheck -w backend`: passed.
- `npm test -w backend`: 406 tests, 334 passed, 0 failed, 72 skipped (the DB integration tests need `TEST_DATABASE_URL`; they run in CI).
