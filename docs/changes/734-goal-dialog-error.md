# 734. Show a failed goal save in the goal dialog

[Issue #734](https://github.com/sirloinbh/workout-memo/issues/734)

- The goal dialog now owns its save, as the machine editor does. A failed save shows its message above Save goal, not on
  the page behind the dialog, and the message is gone when the dialog opens again.
- A failed delete still shows on the page.

## Checks

- `goal-list.test.tsx`: 8 passed; lint of the changed files and the frontend typecheck pass.
- Chrome at 390x844 and 1440x900 on a production build with a refused save: the message is in the dialog, no sideways scrolling.
