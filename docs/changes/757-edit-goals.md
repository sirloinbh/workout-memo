# 757. Edit a goal and extend its end date

[Issue #757](https://github.com/sirloinbh/workout-memo/issues/757)

- Strength and cardio goal cards have an **Edit** button that opens the form with the saved values.
- An ended goal that was not achieved also has **Extend**. It opens the same form with an end date four weeks ahead,
  counted with today. Nothing is saved until the user saves the form.
- `PUT /api/goals/:id` and `PUT /api/cardio-goals/:id` replace a goal and write an audit row with the goal before and
  after.
- The start date stays, so an extended goal also counts the days between its old end date and today.

Four weeks is a choice of the implementing agent; the user can change the date in the form. The default end date of a new
goal stays the end of the shown period, a project rule in `AGENTS.project.md`.

## Checks

- New: `goal-edit.integration.test.ts` (needs PostgreSQL, so CI only), and tests of both cards in `goal-list.test.tsx` and
  `cardio-goals.test.tsx`. These two files, the contract tests, lint and both typechecks pass locally.
- Browser check: see [756](756-last-sets-log-again.md), which is in the same PR.
