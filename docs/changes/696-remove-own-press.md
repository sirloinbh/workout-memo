# Remove the ownPress workaround (#696)

Design-system 1.9.1 (design-system#307, synced in #695) captures the pointer only after the first clear horizontal move, so a click on a control inside a swipe row is no longer redirected. `workspace/own-press.ts`, its test and its two uses (set card, journal row) are removed. Earlier notes: [584-swipe-delete-undo.md](584-swipe-delete-undo.md).

Tests: lint, typecheck and the test suite run in CI.
