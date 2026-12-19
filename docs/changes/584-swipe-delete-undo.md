# Swipe to delete with an Undo toast for sets and journals (#584)

Deleting a set in the editor and deleting a workout journal no longer asks first. The record goes at once and a toast offers "Undo" for 6 seconds.

- **Sets** (`workspace/workout-editor.tsx`): a set card can be swiped left, or reached with Tab, to show its Delete button (`SwipeToDelete`). The existing "Delete set" button stays as the visible fallback. Undo puts the set back at the same position with its values and completed state. The last set cannot be deleted, so a lone set is a plain card. If the editor closes before Undo, the toast does nothing.
- **Journals** (`workspace/workout-records.tsx`): each record row has the same swipe and the existing Delete button. The row is hidden at once and the `DELETE` is sent when the toast ends. Undo brings the row back and sends nothing. If the request fails, the row comes back and the error shows above the list. If the tab closes inside the 6 seconds, the journal stays.
- The confirm dialog stays for goals, cardio records and body measurements.

| File                                                      | Change                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `frontend/src/workspace/workout-editor.tsx`               | `removeSet` with Undo, `SwipeToDelete` on set cards                                      |
| `frontend/src/workspace/workout-records.tsx`              | Hidden rows, delayed delete, `SwipeToDelete`; no dialog                                  |
| `frontend/src/period.test.tsx`, `set-completion.test.tsx` | Delete after the undo window, Undo for a journal and a set, one DELETE on a double click |
| `e2e/workout-crud.spec.ts`                                | The delete step waits for the undo window                                                |

## Tests

`npm run test -w frontend -- src/period.test.tsx src/set-completion.test.tsx src/workout-draft.test.tsx`: passed. `npm run lint`, `npm run typecheck`, `npm run format:check` passed. Full suite and e2e run in CI. A swipe check on a phone stays a user step.

## Follow-up: controls inside a swipe row keep their clicks

Design-system 1.9.0 (the sync in #684) made `SwipeToDelete` capture the pointer on every press in its row. A captured pointer sends the release elsewhere, so a click on a button inside the row never fired: "Delete set" did nothing and main CI (`workout-crud`, `offline-save`) failed after the #686 merge. `workspace/own-press.ts` is put on the content of each swipe row (set card, journal row): a press that starts on a button, link, field or summary stops there, and a press on plain area still swipes. The shared component should capture only after a clear horizontal move; that fix belongs in sirloinbh/design-system (reported to the coordinator).
