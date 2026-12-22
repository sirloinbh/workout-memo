# #573 Stage 3: the weekly summary job runs as a user

- Issue: https://github.com/sirloinbh/workout-memo/issues/573 (epic sirloinbh/project-standards#1321)
- Branch: `feat/573-user-scope-jobs`

## Purpose

After stage 2 the database role still skips row-level security (the migration is applied, the policies exist). The weekly summary job built one summary from every user's workouts and sent it to everyone who turned the push on. This stage gives the job a user, so a role that row-level security applies to can be created later (a user step, not done here), and a second person gets their own numbers.

## Changes

- `backend/src/weekly-summary.ts`: `buildSummary(from, userId)` builds one user's week. Its queries filter on `user_id` explicitly (so the numbers are one person's even while the role skips the policy) and run inside `runAsUser`, so a role the policy applies to sees that user's rows. `sendDue` claims the week for the users who turned it on (the claim table has no policy), then builds and sends each user's own summary; a user with no workout that week gets nothing, and one user's failure is logged and does not stop the others. It returns how many users were notified.
- `backend/src/user-scope.ts`: `runAsUser` is exported.
- `backend/src/server.ts`: with the sign-in on, the job gets `scopedPool(pool)` so `runAsUser` takes effect.
- `backend/test/weekly-summary.integration.test.ts`: workouts and goals carry their user; a new test checks that two users get different summaries and a third user's workouts count for neither.

## Already done in stage 2

- The AI tools run as the user their signed call names (`toolsAsCaller`).

## Not done

- Creating the non-owner database role and switching `DATABASE_URL` to it: user step (server and `.env`). Until then only the owner can use the API.
- A per-user restore: the restore can create brands, which are shared, so it stays the owner's alone.

## Verification

- `tsc`, eslint and prettier locally; the backend suite (with a Postgres) runs in CI.
