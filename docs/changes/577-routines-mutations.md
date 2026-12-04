# #577 Move the Routine Builder's open and save onto mutations

## Why

`routines.tsx` had its own `request()` helper, opened a plan with a hand-written `.then/.catch/.finally` chain and tracked `saving` and `opening` in separate flags, although the list already came from `useApiQuery`.

## Changes

| File                        | Change                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/routines.tsx` | Opening a plan and saving a routine are `useMutation`s; `saving` and `opening` come from the mutations; the `request()` helper is gone |

## Notes

- The save keeps its order: the draft closes as soon as the POST succeeds (in `onSuccess`), so a failed re-read cannot lead to a duplicate; the re-read failure is shown.
- The opened plan is not cached under `['routines', id]`: it is always read fresh when opened, and a failed open keeps the plan that was open, as before.
- The routine progress is not a query (a hook with its own loader), so there is no progress key to invalidate here.
