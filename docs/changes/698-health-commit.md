# Report the deployed commit in /api/health (#698)

- `compose.yaml`: the `api` service gets `APP_COMMIT: ${IMAGE_TAG:-}`.
- `GET /api/health` answers `healthBody()` from the synced `standard/health.ts`: `{ status: 'ok', commit }` (`commit` is null without a git hash).
- The health response schema and `docs/openapi.json` list `commit`; the health test expects `commit: null`.

Why: the admin operations screen shows each app's deployed commit (project-standards#1693).

Checks: CI (typecheck, lint, backend tests, build). After deploy: public health `commit` equals `/opt/workout-memo/.deployed`.
