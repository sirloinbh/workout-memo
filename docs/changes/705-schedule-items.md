# #705 The `schedule_items` tool for the personal assistant

project-standards#1722 (parent project-standards#1712). Contract: project-standards `docs/ai-tools.md`, "The `schedule_items` tool".

| File                                        | Change                                                                                                                                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/schedule-items.ts`             | `scheduleRange` (the existing `dateRange`, at most 62 days), `plannedWorkouts` (pure, reuses `arrangeTargets`) and `scheduleItems` (routines that can be in effect, their rests, the journal dates) |
| `backend/src/ai-tools.ts`                   | Registers the read-only `schedule_items` tool                                                                                                                                                       |
| `backend/test/schedule-items.test.ts`       | Training days, done by journal, a rest moving the targets, a later routine taking over, the end of the 12 weeks, range rules                                                                        |
| `backend/test/ai-tools.integration.test.ts` | The tool list includes `schedule_items`                                                                                                                                                             |

## What is returned

- On each day the routine in effect is the one with the latest start on or before it, as on the routine page, within its 12 weeks.
- Its training days with a target, rests applied (`arrangeTargets`), are the items: id `routine-<id>-<date>`, title `<split>, week <n> session <m>` plus ` (deload)` in deload weeks.
- `status` is `done` when a journal exists on that date, else `planned`. Journal titles and notes are never read.
- `kind: workout`, `fixed: false`, `minutes: null`, `path: /routines`.

## Checks

- `npm test -w backend`: 341 pass, 0 fail (DB integration tests run in CI)
- `npm run lint`, `npm run typecheck -w backend`, Prettier, knip
