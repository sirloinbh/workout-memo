# #663 Backup preview and restore retry after a deadlock

## Why

On PR #658 (run 47714791974) `backup routes answer their schemas` got a 500 from `POST /api/backup/preview`. The server log of that run names the cause: `backup_restore_error` with `"message":"deadlock detected"` (action `preview`). A restore (and its preview, which runs the same steps and rolls back) writes to many tables, and the backend tests run in parallel processes on one test database, so another request writing at the same time can make PostgreSQL abort one of the two as the deadlock victim. The rerun of the same job passed, so it is intermittent. A real user can meet the same thing if a save lands during a restore.

## Changes

- `backend/src/transaction.ts`: `retryOnConflict` runs a whole transaction again (up to 3 attempts) when PostgreSQL aborts it with `40P01` (deadlock) or `40001` (serialization failure). The aborted transaction was rolled back completely, so a rerun is safe.
- `backend/src/backup.ts`: the preview and restore transaction runs through it. The audit row is written inside the same transaction, so a rerun cannot write it twice.
- `backend/test/resilience.test.ts`: retry after `40P01` and `40001`, give up after three attempts, and no retry for another error.

## Verification

The new test passes locally (the DB integration tests run in CI only). The deadlock itself cannot be forced in a unit test, so it is covered by the retry test and the CI suite.
