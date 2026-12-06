# #648 Real cause of the machines contract test failure

## Why

#641 / #642 blamed the 1 s default wait. That was wrong: `standard-setup.ts` already sets `asyncUtilTimeout` to 8 s, so the 5 s option from #642 made the wait shorter. In the failing log (run 47676772959, attempt 1) the test failed after 1198 ms and the error points at `.toBeInTheDocument()`, not at `findByText`: the machine was found, and the node was gone from the document by the time it was asserted (a re-render on a loaded runner).

## Changes

- `frontend/src/machines.contract.test.tsx`: the 5 s option is gone; the test asserts the machine row (name and brand) inside `waitFor` on a fresh query.
- The other `findBy…` plus `toBeInTheDocument` lines in the Settings, Backup and Machine Library tests (`settings.test.tsx` heading, `backup.test.tsx` "Restoring…" and "Restore complete.") end the step they are in and are not followed by a held node, so they were left as they are.

## Verification

- The test passes alone repeatedly; lint, format and the standards check pass. The full frontend run is left to CI.
