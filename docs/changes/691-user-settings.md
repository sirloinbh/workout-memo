# #691 Per-user settings and the first-run guide (project-standards#1327)

- Issue: https://github.com/sirloinbh/workout-memo/issues/691
- Pilot: study-log#735 (`docs/changes/734-user-settings.md` there). Needs the stage-2 per-user data (#573, deployed).

## Changes

- `database/migrations/029_user_settings.sql`: the `user_settings` table (body of `USER_SETTINGS_SQL`) with forced row-level security on `app.user_id`. No backfill: a user who saved nothing reads the owner's defaults (Asia/Seoul, kg, KRW), so nothing changes for the owner. It creates a table only; no existing row changes.
- `backend/src/app.ts`: mounts `settingsHandlers(pool)` at `GET` and `PUT /api/settings` (the scoped pool, after the sign-in and the body parser). `backend/src/openapi.ts`, `backend/src/responses-core.ts` and `docs/openapi.json` describe both. `saved` carries `example: true` so the MSW screen tests, which answer from the contract, stay on the app and not on the guide.
- `frontend/src/first-run-guide.tsx`: until `saved` is true, shows the welcome screen, then the settings form with the browser's time zone filled in. "Skip for now" is remembered in this browser. A failed load never blocks the app. Wrapped around the workspace in `app.tsx`, inside the sign-in gate.
- Tests: `backend/test/user-settings.integration.test.ts` (defaults, per-user isolation, 400 on a bad value; needs a test database) and `frontend/src/first-run-guide.test.tsx`.

## Not done

- Since #740 the first-run form offers no choice of these settings until a screen uses them.
- The app does not format weights or dates with these settings yet (stored values stay in kg); the settings are stored for the screens to adopt.
- No new empty states: the app already has them on its list screens.
- The full export and the backup do not include `user_settings` (the export lists workout data only).

## Rollback

Revert the PR; the table is unused by older code and can stay (`DROP TABLE user_settings` removes it).
