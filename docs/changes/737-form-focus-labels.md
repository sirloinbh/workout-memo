# 737, 738, 739, 741. Body form in a dialog, named sets, a question before input is lost

Issues [#737](https://github.com/sirloinbh/workout-memo/issues/737),
[#738](https://github.com/sirloinbh/workout-memo/issues/738),
[#739](https://github.com/sirloinbh/workout-memo/issues/739) and
[#741](https://github.com/sirloinbh/workout-memo/issues/741).

- **Body records (#737):** the form opens in the shared dialog, like the cardio, goal and machine forms. It used to open
  above the charts, out of sight on a phone. Closing it returns focus to the button that opened it.
- **Workout editor (#738):** each exercise block and each set card is a named group ("Set 3, Bench press"), and the
  delete button says its set number.
- **Unsaved input (#739):** closing a changed cardio or body form asks first. Another Edit can no longer replace an open
  body draft, because the dialog covers the list. The cardio and body dialogs stay open while a save runs.
- **Machine form (#741):** the single-joint option and two comments no longer mention the rest timer removed in #527.

## Checks

- Screen tests: body, cardio panel, form and import, set completion, workout draft and official weights pass. New
  ones cover the focus on open and close, the question before input is lost, a running save, and the names of the sets.
- Lint, both typechecks and the contract sync pass. Full suites and e2e run in CI only.
- Chrome at 390x844 and 1440x900, a production build with the fixed UI fixtures: the body form is fully in view and holds
  focus, Escape on a changed form asks, focus returns to Edit, and nothing scrolls sideways.
