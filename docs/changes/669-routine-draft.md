# Keep the routine form as a local draft (#669)

## Purpose

#647 made Cancel, in-app link clicks and closing the tab ask before a changed routine form is thrown away. The browser's Back button cannot be blocked with `BrowserRouter` (no `useBlocker`), so Back still dropped a form that took minutes to fill. The user chose option A on #669: keep the form as a local draft like the workout editor (#585), so Back, a reload or a closed tab loses nothing and the draft is offered again. The existing guard stays.

## Changes

| File                                       | Change                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/routines/local-draft.ts`     | Reads, writes and clears the draft in `localStorage` (`workout-memo:routine-draft:v1`): the plan and the step. A draft older than 7 days, damaged, or not shaped like a routine form is ignored                                                                  |
| `frontend/src/routines/draft-recovery.tsx` | The "Routine draft" card: when it was last changed, Restore draft and Discard draft                                                                                                                                                                              |
| `frontend/src/routines.tsx`                | A form with changes is written to storage as it changes; Restore opens it on the saved step (still with changes, so Cancel still asks); saving, and Discard in the Cancel, start-over or open-plan questions, delete the copy. An untouched form is never stored |
| `frontend/src/routines.test.tsx`           | Back keeps and restores the draft, Discard draft, untouched form not stored, Cancel's Discard clears it, saving clears it, bad stored data is ignored                                                                                                            |
| `e2e/routine-draft.spec.ts`                | Real browser (desktop and 375×812 phone): change the form, press Back, return, Restore                                                                                                                                                                           |

## Notes

- Creating a new routine while a stored draft is offered leaves the stored one until the new form has changes, which then replace it; Cancel on an untouched new form keeps the stored one.
- Only one routine draft is kept, as with the workout editor.
- No new package, no migration, no server change.

## Verification

- `npm run check`: passed. The e2e spec runs in CI only (needs the e2e database).
