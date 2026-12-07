# Draft indicator and unsaved-changes question in the workout editor (#585)

## Purpose

The workout editor kept a local draft with every edit but never said so, and closing it with changes gave no question. It now shows the kit's autosave indicator beside Save and asks before Close or Escape throws changes away. Part of epic #582.

## Changes

| File                                          | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/workspace/use-workout-draft.ts` | Keeps a snapshot of what the editor opened (or was restored) with and exposes `dirty`; `draftStatus` (saved or error) from the local-storage write; `discardEditor()` and `retryDraft()`; `saveWorkout()` now returns whether it saved or queued                                                                                                                                                                                                         |
| `frontend/src/workspace/workout-editor.tsx`   | `AutosaveIndicator` with the label "Draft on this device" above the Save button (Saved after each kept edit, Could not save + Retry when storage fails; blank while a server save runs or after one failed, because the status line already says that and a second "Saved" must never read as a server save); `useUnsavedChanges` + `UnsavedChangesDialog` for Close and Escape; the browser's own prompt on tab close or reload while there are changes |
| `frontend/src/workout-draft.test.tsx`         | Indicator states, no question without changes, Keep editing / Discard, Escape, and a page change keeping the open editor                                                                                                                                                                                                                                                                                                                                 |

## Notes

- The shared components are the synced, managed ones (`components/inline-edit/autosave-indicator.tsx`, `components/unsaved-changes/*`); nothing was copied.
- Discard deletes the local draft and closes. A close with no changes behaves as before (the draft stays and the recovery card can offer it).
- The dialog has no Save button: a failed save would leave the person looking at a dialog with the reason hidden behind it, so Keep editing returns to the form where "Save record" and its errors are.
- No router guard (`useBlocker`) is added: the app uses `BrowserRouter`, and the editor is mounted over every page, so following a menu link changes the address but keeps the editor and its draft (covered by a test). Close, Escape and closing the tab are the only ways to lose input.

- Visual baselines: 4 files (`workout-editor-360/390/768/1280.png` in `e2e/__screenshots__/ui-visual.spec.ts/`) were refreshed from the `visual-baselines` artifact of the CI container run; only the workout editor differed, by the indicator row above Save.

## Verification

- `npm test -w frontend -- src/workout-draft.test.tsx`: 32 passed.
- `npm run check`: passed (frontend 1157 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
- Browser check at 390x844 and 1280x800 (local Vite, no API): the indicator row sits above Save and above the tab bar; the question opens centered with Keep editing.
