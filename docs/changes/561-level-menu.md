# Level menu (#561)

The app has a "Level" menu at `/level`. It shows the long-term goal of this app ("Strength and running") as levels Lv0 to Lv11 (project-standards ADR-0032). The routes, tables, page, and tests come from the central Level module (project-standards#1268, `docs/level-menu.md`), which sync delivered in #558 and #559. This change only wires the module in. Nothing in it holds a goal value: the owner enters the metrics and targets on the Lv0 setup screen.

## Change

| File                                                                                | Content                                                                                                                           |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/026_level_tables.sql`                                          | An unchanged copy of `backend/src/standard/level-tables.sql`; `backend/test/standard-level.test.ts` checks that the two match     |
| `backend/src/app.ts`                                                                | `registerLevelRoutes(app, pool)` after the JSON parser and the sign-in, with the other routes                                     |
| `backend/src/openapi.ts`, `docs/openapi.json`                                       | `...levelOperations` in the operation table; regenerated with `npm run openapi` (50 paths)                                        |
| `docs/api.md`                                                                       | The 12 `/api/level` routes in the endpoint table, and a note that they come from the central module                               |
| `frontend/src/workspace/model.ts`, `frontend/src/pages.tsx`, `frontend/src/app.tsx` | The `level` page at `/level` (its own header, like Analysis), a lazy `LevelPage` chunk, and the "Level" menu item after Dashboard |
| `e2e/layout.spec.ts`, `e2e/support/ui-fixtures.ts`                                  | `/level` in the page lists, with a first-visit fixture (no metrics yet, so the Lv0 setup shows)                                   |
| `e2e/__screenshots__/`                                                              | New `level-*` baselines, and updated baselines for the menu that now has a Level item                                             |

## Checks

See the PR for the commands and their results.
