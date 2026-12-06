# #641 machines.contract.test.tsx timeout flake

## Why

Main CI failed once on 9f6d8cc (run 47676772959): `findByText(/My Chest Press/)` timed out after opening the Machine Library from Settings. The test passes alone and in repeated runs on the same commit. The wait was the Testing Library default of 1000 ms, and the step includes the first lazy load of the machines route; the failing log shows the suite stalled for about 44 s around it. The `[MSW] Error` line in that log comes from `contract-api.test.ts` on purpose (a request the contract does not have). So it was a timeout flake under load, not a break from the Settings, navigation or chart merges.

## Changes

- `frontend/src/machines.contract.test.tsx`: the find waits up to 5000 ms (the test timeout is 15 s).

## Verification

- The test passes alone three times on origin/main, and after the change.
- The log of the failed run was read from attempt 1 (`actions/runs/47676772959/attempts/1/logs`).
