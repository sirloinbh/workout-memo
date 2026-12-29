# 743. Say what a smaller step does to a running routine

[Issue #743](https://github.com/sirloinbh/workout-memo/issues/743)

- The stall card no longer says "keep the weight". It says that a smaller step recalculates the routine from its start, so
  the current target can drop below the stalled weight. Example: a routine from 60 kg that stalled at 70 kg with a 5 kg
  step asks for 65 kg after the step is set to 2.5 kg.
- Only the text changed. A step history with dates, which would keep the current target, is its own card: #789.

Changing only the text is a coordinator choice of 2026-12-29, not an owner decision.

## Checks

- `routine-stalls.test.tsx` (2) and backend `routine-progression` (14) tests pass; lint and both typechecks pass.
- Chrome at 390x844 and 1440x900 on a production build: the card text wraps without sideways scrolling.
