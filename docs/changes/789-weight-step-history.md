# 789. Count a new weight step from the day it is saved

[Issue #789](https://github.com/sirloinbh/workout-memo/issues/789). The owner approved the plan on the card on 2026-12-30.

- Changing the weight step of an exercise no longer recalculates a running routine from its start. Example: 60 kg start,
  5 kg step, stalled at 70 kg. After the step is set to 2.5 kg the target stays 70 kg, and the next one is 72.5 kg. Before,
  it dropped to 65 kg.
- An increase uses the step of the day the target was met. A deload uses the step of its own day. Targets that are not
  reached yet use the present step.
- The stall card says "keep the weight and use a smaller step" again.
- The backup file is now v5 and carries the history. v1 to v4 files still restore; their steps count from the start.

## Database

`032_weight_step_history.sql` only creates a table. The plan was to copy the present steps into it. Instead, no row means
"the present step from the start", and the API writes the old value with the first change. The effect is the same, and the
migration does not have to read rows that row-level security may hide from it.

Rollback: the older app ignores the table and uses the present step for the whole routine again.

## Limits

- Correcting a wrong step does not repair targets already built with it, except increases of the same day. Edit or
  duplicate the routine for that.
- Changes made before this version are not known.
- The 12-week preview still assumes that every session is met, with the present step.
