# 754. Leave the workout editor and keep the draft

[Issue #754](https://github.com/sirloinbh/workout-memo/issues/754)

## Changes

- The question on closing a changed editor has a third answer, **Close and keep draft**. The editor closes and the
  recovery card offers the draft, as after a reload. Discard still deletes it.
- Following a link while the editor is open shows the requested page with a **Workout in progress** bar and **Resume**.
  This also works for the page the editor was opened on. The skip link does not count as a page change.
- #585 kept the editor on top of every page so that a page change could not lose input. The goal is the same: the editor
  stays mounted but hidden, so its fields, its Undo and a running save go on.
- While a workout is parked, Log workout, Edit and the routine's quick start are off, as they are for a recoverable
  draft: opening another record would replace the only local draft.
- The bar says Saving… or Save failed when a save was still running as the user left.

## Checks

- `src/workout-draft.test.tsx` (36 passed), `src/set-completion.test.tsx` (9), `src/new-workout-defaults.test.tsx` (6), lint of
  the changed files and the frontend typecheck pass locally. The full suites and e2e run in CI only.
- Chrome at 390x844 and 1440x900, a production build with the fixed UI fixtures: the question with its three answers, the
  bar on My Goals and on Day log, Resume and Restore draft with the same input; no sideways scrolling.
