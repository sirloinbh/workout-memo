# #576 Give each page its own writes (part 1)

## Why

`app.tsx` carried the shared `action()` wrapper around one mutation for every goal, machine and workout-delete write, and refreshed the whole cache with an argument-less `invalidateQueries()` after a restore.

## Changes

| File                                                | Change                                                                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workspace/use-write.ts`                            | `useWrite()`: one write with its own saving flag and error; refetches only the lists it names (workout lists by default)                                                       |
| `workspace/goals-page.tsx`                          | Owns its header, the goal editor dialog, create and delete; refetches only the goal list                                                                                       |
| `workspace/machines-page.tsx`, `machine-editor.tsx` | Own their header, brand filter, the editor dialog and the save; refetch machines and brands; the editor keeps its own field issues                                             |
| `workspace/workout-records.tsx`                     | Owns the workout delete                                                                                                                                                        |
| `workspace/api.ts`                                  | `restored`: every query key a restore replaces; `WriteAction` removed                                                                                                          |
| `app.tsx`                                           | No `action()`, no goal or machine state or dialogs, no argument-less `invalidateQueries`; the restore refetches `restored`; Goals and Machines render in the page routes block |
| `workspace/restored-keys.test.ts`                   | Fails when a screen reads a query key that `restored` does not name                                                                                                            |

## Not done (stays in #576)

Merging the two `<Routes>` blocks and keeping the workout editor draft and recovery card without the hidden duplicate block.
