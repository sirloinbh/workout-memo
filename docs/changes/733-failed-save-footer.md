# 733. Show a failed save beside the Save button

[Issue #733](https://github.com/sirloinbh/workout-memo/issues/733)

- The pinned footer of the workout editor repeats, in one line, that the save failed and why. The full message with Retry
  save stays at the top. The line has no live role, because the messages at the top already announce it.
- After a refused input the first wrong field gets focus, so the page scrolls to it.
- A discarded record no longer leaves its "Save failed" message on the next one.

## Checks

- `workout-draft.test.tsx` (38 passed), `set-completion.test.tsx` (12), `loading-placeholders.test.tsx` (7),
  `forms.test.tsx` (6), lint of the changed files and the frontend typecheck pass locally. The full suites and e2e run in
  CI only.
- Chrome at 390x844 and 1440x900, a production build with a refused save after eight sets: the line is visible above Save
  record without scrolling; no sideways scrolling.
