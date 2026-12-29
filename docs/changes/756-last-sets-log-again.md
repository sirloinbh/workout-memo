# 756. Show the last sets and log a workout again

[Issue #756](https://github.com/sirloinbh/workout-memo/issues/756)

- The workout form shows the completed sets of the last workout with the chosen exercise: "Last time 2026-12-28 · 100 kg
  × 5 reps". It comes from the new `GET /api/last-sets`, so it does not depend on a routine or on the shown period.
- **Use** puts those sets into the exercise as planned sets. Finished sets are never changed, and planned sets of that
  exercise are replaced.
- **Log again** on a saved workout opens a new workout dated today with the same exercises, machines, weights and reps.
  Notes, effort (RPE) and feedback are not copied, no set is marked done, and nothing is saved until the user saves it.
- A workout being edited shows the last sets before it, not later ones.
- The line of today's routine goal no longer repeats the previous sets, because they now have their own line.

No migration. `last-sets` is refreshed after a workout is saved, changed or deleted, and after a restore.

## Checks

- New: `last-sets.integration.test.ts` (needs PostgreSQL, so CI only) and `last-sets.test.tsx`, which covers both "Done
  when" items of the card. The related screen tests, the contract tests, lint and both typechecks pass locally.
- Browser check on a production build with the UI fixtures, in Chrome at 390×844 and 1440×900, together with #757: goals
  page, goal form through Extend, record list, and the form opened by Log again. No sideways scrolling, and Use fills the
  sets. It showed the delete button of a record alone on a second line at 390 px, so the three record actions are now one
  group.
- 18 visual baselines were updated from CI, and no other picture differed: journal and dashboard at 4 widths (Log again in
  the record list), goals at 4 widths and the goal form at 768 and 1280 px (Edit and Extend on the cards behind it), and
  the machine form at 4 widths (the wording of #741).
