# #573 Stage 2: user_id and row-level security on the tables of user data

- Issue: https://github.com/sirloinbh/workout-memo/issues/573 (epic sirloinbh/project-standards#1321; also project-standards#1631)
- Branch: `feat/573-user-scope-tables`

## Purpose

Every table of user data gets a `user_id` and a row-level security policy, so one user cannot read or change another's rows. Builds on stage 1 (`app.user_id` set per request, #685).

## Changes

- `database/migrations/028_user_scope.sql`: for 13 tables (`audit_log`, `body_measurements`, `cardio_goals`, `cardio_sessions`, `exercise_body_parts`, `exercise_weight_steps`, `goals`, `machines`, `routine_rests`, `routines`, `sets`, `workout_requests`, `workouts`), adds `user_id` (default: the connection's `app.user_id`, else `'local'`), gives the existing rows to the owner (database setting `app.owner_id`; the file fails and changes nothing when rows exist and it is not set), `NOT NULL`, an index, `ENABLE` and `FORCE ROW LEVEL SECURITY`, and one policy `<table>_user_isolation`. The "one per person" keys now include `user_id`, with the same constraint names: `body_measurements_date_key`, `exercise_body_parts_pkey`, `exercise_weight_steps_pkey`, `machines_brand_id_name_key`, `workout_requests_pkey` and `cardio_sessions_source_external_id_key` (the `ON CONFLICT` of the body-measurement and weight-step saves follow).
- Shared on purpose, no `user_id`: `brands` and `official_machine_weights` (reference data), `web_vitals` (anonymous measurements), the Level module tables (central module, owner only in the API). `push_subscriptions` and `weekly_summary_settings` already have their own `user_id`; they get no policy because the weekly summary job reads every user's rows.
- `backend/src/user-scope.ts`: `dbIsolated`, `accessFromEnv` (refuses to start without `OWNER_USER_ID` when the role skips row-level security), `userScope(access)` (while the role skips it, only the owner is let in; `/level` and `/backup/restore` are the owner's alone), `runAsUser` and `toolsAsCaller` (a read AI tool runs as the caller; a write tool already sets the caller in `standard/tools.ts`).
- `backend/src/store/workouts.ts`: the workout list names its columns, so `user_id` never reaches the API answer.
- The backup, the CSV exports and the restore read and write through the request's pool, so they see only the signed-in user's rows (the policy, and the owner-only guard while the role skips it). The restore stays the owner's alone: it can create brands, which are shared.
- `compose.yaml` passes `OWNER_USER_ID`.
- Tests: `user-scope.integration.test.ts` runs as a role that row-level security applies to (user B cannot list, back up or export user A's workout; every table is shared on purpose or has a forced policy); `user-scope.test.ts` has the access and tool cases.

## Before the merge (user steps, in this order)

1. On the server, take a dump as `ubuntu` (see the PR body), then: `ALTER DATABASE workout SET app.owner_id = '<owner's shared-auth user id>'`.
2. In `/opt/workout-memo/.env`: `OWNER_USER_ID=<the same id>`. Without it the new API refuses to start and the deploy rolls back.

## Not done (follow-ups)

- The weekly summary job builds one summary from all workouts and sends it to every user who turned it on. Today only the owner can use the API, so only the owner can turn it on; with more users it must build each user's own summary. Do this before the database role is switched to one that row-level security applies to (a job on that role sees no rows).
- A per-user restore (it creates brands, which are shared).
- Until the database role is one that row-level security applies to (a user step), only the owner can use the API; other accounts get 403.

## Verification

See the PR body.

## Fix after the first deploy attempt (2026-12-22)

Migration 028 failed on the server with `audit_log is append-only (UPDATE rejected)`: the backfill `UPDATE` hit the append-only trigger of migration 019. The transaction rolled back, nothing changed, and the old version kept running. 028 now adds `audit_log.user_id` with the owner as a constant default (`ADD COLUMN ... NOT NULL DEFAULT '<owner>'`), which PostgreSQL stores as table metadata, so no row is rewritten and the trigger is never touched. Tested on a scratch database restored from the pre-merge dump: all 26 audit rows carry the owner id, an `UPDATE` on `audit_log` is still rejected afterwards.
