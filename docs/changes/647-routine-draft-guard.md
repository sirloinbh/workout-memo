# Ask before a changed routine draft is thrown away (#647)

## Purpose

The four-step new routine form took several minutes to fill in, but Cancel, a menu link and closing the tab dropped it without a word (opening a plan or starting over already asked, #312, #323). It now reuses the guard from #585. Part of epic #582.

## Changes

| File                             | Change                                                                                                                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/routines.tsx`      | `dirty` from a snapshot of the form when it was started; `useUnsavedChanges` + `UnsavedChangesDialog` for Cancel; a capture-phase click listener (only while dirty) asks before an in-app link leaves the page; the hook adds the browser's prompt for closing the tab or reloading |
| `frontend/src/routines.test.tsx` | Cancel without changes does not ask; Cancel with changes asks (Keep editing / Discard); a menu link asks and Discard leaves; an untouched form's link just goes; the #105 test now confirms the Discard                                                                             |

## Notes

- Unlike the workout editor (#585), the routine form lives inside the Routine Builder page, so a route change unmounts it and drops the draft. `BrowserRouter` has no `useBlocker`, so the page asks on clicks of in-app links while the form has changes. Browser Back is not covered: it cannot be blocked without a data router (a larger change to `main.tsx`/`app.tsx`); closing the tab or reloading is covered.
- "Create new routine" and "View plan" keep their existing confirmations (#312, #323); they ask even for an untouched form, as before.
- The dialog is the synced `components/unsaved-changes/*`; nothing was copied. It has no Save button, for the reason recorded in #585.
- No layout change; the dialog is the same kit component checked at 390 and 1280 in #585.

## Verification

- `npm test -w frontend -- src/routines.test.tsx`: passed (4 new tests; the #105 test updated).
- `npm run check`: passed (frontend 1162 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
