# #1344 Real-use Web Vitals (pilot)

- `database/migrations/027_web_vitals.sql`: the `web_vitals` table (the same SQL as `VITALS_SQL`; `backend/test/web-vitals.test.ts` checks that they match).
- `backend/src/app.ts` mounts `registerVitalsRoutes(app, { db: pool })` under `/api`, so the sign-in guard covers it; `POST /api/vitals` is in `docs/api.md` and the OpenAPI table.
- `frontend/src/app.tsx` calls `reportWebVitals()` once. `main.tsx` is a managed file, so the call lives in `App`.
- The daily server report (`deploy/report.sh`) prints the 75th percentile per metric once samples exist.
