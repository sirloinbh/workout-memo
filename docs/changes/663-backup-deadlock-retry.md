# #663 Backup preview and restore retry after a deadlock

## Why

On PR #658 (run 47714791974) `backup routes answer their schemas` got a 500 from `POST /api/backup/preview`. The server log of that run names the cause: `backup_restore_error` with `"message":"deadlock detected"` (action `preview`). A restore (and its preview, which runs the same steps and rolls back) writes to many tables, and the backend tests run in parallel processes on one test database, so another request writing at the same time can make PostgreSQL abort one of the two as the deadlock victim. The rerun of the same job passed, so it is intermittent. A real user can meet the same thing if a save lands during a restore.

## Is it only the test run?

No. The Postgres log of the failing run shows the two statements (timestamps 23:14:02.610 UTC): the restore/preview `LOCK TABLE brands, machines, workouts, sets, ... IN EXCLUSIVE MODE` (`backend/src/backup-restore.ts:94`) against a workout save's `INSERT INTO sets ...` from another test file running in parallel. The restore takes its table locks one after the other in a fixed order; the save locks `workouts` first and then needs a `RowShareLock` on a table the restore already holds (foreign key checks), while the restore waits for the table the save holds. The tests make it likely because \`node --test\` runs the files in parallel against one test database (\`TEST_DATABASE_URL\`), but the same pair of statements exists in production: a restore (or its preview) started while a save is running, for example the offline queue sending a save, or a second tab. So the fix is in the production path, and the retry is the minimal change. Making the test files take turns would only hide it. A deadlock can also pick the save as the victim; that case is not covered here.

## Changes

- `backend/src/transaction.ts`: `retryOnConflict` runs a whole transaction again (up to 3 attempts) when PostgreSQL aborts it with `40P01` (deadlock) or `40001` (serialization failure). The aborted transaction was rolled back completely, so a rerun is safe.
- `backend/src/backup.ts`: the preview and restore transaction runs through it. The audit row is written inside the same transaction, so a rerun cannot write it twice.
- `backend/test/resilience.test.ts`: retry after `40P01` and `40001`, give up after three attempts, and no retry for another error.

## Verification

The new test passes locally (the DB integration tests run in CI only). The deadlock itself cannot be forced in a unit test, so it is covered by the retry test and the CI suite.
