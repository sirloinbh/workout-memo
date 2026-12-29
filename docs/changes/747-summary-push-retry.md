# 747. The weekly summary reaches a phone that was offline

[Issue #747](https://github.com/sirloinbh/workout-memo/issues/747)

- The push service now keeps the summary for 24 hours (before: 2 minutes) at normal urgency.
- When the summary cannot be built, or no device was reached because of an error that can pass (no answer, 429, 5xx), the
  week is given back and tried again after 5, 10, 20 and 40 minutes, until midnight. A user is not tried again once one
  of their devices has the push.
- A send that got no answer in time may still have arrived. Its retry has the same `topic` and `tag`, so the push service
  and the phone replace the first one instead of showing two.

## Checks

- `web-push.test.ts` (13), `weekly-summary.test.ts` (8), `resilience.test.ts`, `api-contract.test.ts` and `openapi.test.ts` pass; lint of the changed files and the backend typecheck pass.
- The new database test needs PostgreSQL, so it runs in CI only. No screen changed. A real push to a phone was not tried.
