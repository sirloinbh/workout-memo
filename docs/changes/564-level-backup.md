# Level data in the backup (#564)

The JSON backup (`GET /api/backup`) now carries the Level menu's goal, plan, and results as an optional `data.level` section, and a restore brings them back. The section and its restore rules come from the central Level module (project-standards#1283, #1285: `exportLevel`, `restoreLevel`, `levelBackup` in `backend/src/standard/level.ts`). The backup version stays 4, because the section is optional: an older file has none and leaves the Level data unchanged, even with Replace all.

## Change

| File                                      | Content                                                                                                                                                                                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/backup.ts`                   | `data.level = exportLevel(client)` in the backup snapshot; the Replace all message names the Level plan                                                                                                                                                              |
| `backend/src/backup-schema.ts`            | `level: levelBackup.optional()` in `data`, so a broken section is refused with 400 before anything changes                                                                                                                                                           |
| `backend/src/backup-restore.ts`           | `restoreLevel` at the end of the restore transaction with the same mode. Merge restores the section only into an empty Level menu and otherwise keeps the plan and reports a conflict; Replace all swaps it. The summary has one `level` row counting the Level rows |
| `frontend/src/backup.tsx`                 | The label "Level plan and results" for that row                                                                                                                                                                                                                      |
| `backend/test/backup.integration.test.ts` | Round trip into an empty database (same `GET /api/level` view), a second merge keeps the plan, an older file leaves it alone, Replace all restores it, a broken section is refused; the backup key list has `level`                                                  |

## Checks

See the PR for the commands and their results.
