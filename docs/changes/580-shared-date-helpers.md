# #580 Remove the copied date helpers and use the shared ones

## Why

`addDays` was copied into the activity calendar and two cardio import files, and `round` into two backend files, next to the versions in `period-nav/periods.ts` and `shared/contract.ts`.

## Changes

| File                                                                                                       | Change                                                |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `shared/contract.ts` (and its backend copy)                                                                | Exports `round`, `addDays` and `mondayOf`             |
| `backend/src/routes/weight-steps.ts`, `backend/src/stalls.ts`                                              | Import `round` instead of their own                   |
| `frontend/src/workspace/activity-calendar.tsx`, `frontend/src/cardio/cardio-import.tsx`, `import-check.ts` | Import `addDays` from `components/period-nav/periods` |

## Notes

`components/ui/date-fields.ts` keeps its own `addDays`: it returns an invalid date unchanged instead of failing, which the date picker relies on. Under `frontend/src` outside `components/` no definition is left.
