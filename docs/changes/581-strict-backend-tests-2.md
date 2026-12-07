# #581 Backend tests under the strictest tsconfig, part 2: the rest

Refs #581. Continues [part 1](581-strict-backend-tests-1.md). After this change `backend/test` has no error under the `@sirloinbh/tsconfig` strictest preset (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`). The managed tsconfigs are unchanged; the preset was checked with a local, uncommitted config.

## Changes

| Pattern                                                              | Fix                                                                                                                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `const [a, b] = list` then `a.x`                                     | `a` and `b` come out of the destructuring as `aItem` / `bItem` and `const a = defined(aItem, 'a')`; or `at(list, 0)` when the list is built in place |
| `const x = rows[n]`, `.find(...)`                                    | `at(rows, n)`, `defined(rows.find(...), 'x')`                                                                                                        |
| `{ ...rows[0], id: 9 }`                                              | `{ ...at(rows, 0), id: 9 }`: spreading `T \| undefined` made every field optional                                                                    |
| `slots[1]` passed as a `string`                                      | `at(slots, 1)`                                                                                                                                       |
| `a?.cardio?.[0].x`, `list![0]`                                       | `at(defined(a?.cardio, 'cardio'), 0).x`, `at(list!, 0)`                                                                                              |
| `fetch(url, { body: cond ? undefined : text })`                      | `...(cond ? {} : { body: text })`: `exactOptionalPropertyTypes` does not accept `body: undefined`                                                    |
| test-local types `params?: unknown[]`, `completed?: boolean \| null` | `\| undefined` added where a value that may be undefined is passed                                                                                   |
| `for (const [path, method] of [[...], [...]])`                       | `satisfies [string, string][]`, so the pairs are tuples and no element is `string \| undefined`                                                      |
| `createApp(pool, { today })` with an optional `today`                | `{ ...(today ? { today } : {}) }`                                                                                                                    |

`routine-progression.test.ts` imports the helper as `nth` because it has its own `at(date, ...)`.

## Result

Strictest typecheck of `backend/test`: 201 errors after part 1, 0 after this change. The one remaining error under the preset is in `backend/src/standard/vitals.ts` (a managed file, not changed here; reported to the coordinator).

## Verification

- `npm run lint`: passed. `npm run typecheck -w backend` (normal config): passed.
- `npm test -w backend`: 406 tests, 334 passed, 0 failed, 72 skipped (the DB integration tests need `TEST_DATABASE_URL`; they run in CI).
