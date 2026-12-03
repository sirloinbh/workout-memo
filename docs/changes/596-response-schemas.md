# #596 Response schemas for every JSON success route

## Why

`docs/openapi.json` described requests but not what the API sends back, so mocks returned empty bodies and the contract could drift (project-standards#1336).

## Changes

| File                                                                            | Change                                                                                        |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `backend/src/responses.ts`                                                      | `Responses` type, `withResponses`, shared `okResponse` and `dateText`                         |
| `backend/src/responses-core.ts`, `responses-routines.ts`, `responses-cardio.ts` | One Zod schema per success body, by area                                                      |
| `backend/src/openapi.ts`                                                        | `operations = withResponses(baseOperations, ...)`                                             |
| `backend/test/response-call.ts`                                                 | `withApp`: a real app and `call` helper for the test database                                 |
| `backend/test/responses-*.integration.test.ts`                                  | Call each route and check the answer with `expectResponse`; a deliberately wrong answer fails |
| `docs/openapi.json`, `docs/api.md`                                              | Regenerated; the rule                                                                         |

## Notes

- The two CSV exports have a `produces` type and no schema. `/api/me` has a schema, but the test app runs without the shared sign-in, so it is not called. The Level routes come from the managed `standard/level.ts` and have no schema here.
- Backup rows inside `GET /api/backup` are described loosely (`backup-schema.ts` validates them on restore).
- Restore is never run for real in the tests: only preview and a refused restore.

## Tests

Integration tests ran against a local PostgreSQL 17 (`TEST_DATABASE_URL`); see the PR for results.
