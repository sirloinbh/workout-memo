# FORM · My Workout Log

A personal service for logging my own workouts and checking training volume and progressive overload goals by period. There is one user (me); in production every API route sits behind the shared owner-only sign-in.

## What and why

I wanted one place that answers "am I actually progressing?" without a spreadsheet. FORM records each set (exercise, total weight, reps), plans a 12-week routine, and sets the next target by double progressive overload: add reps up to the top of a range, then add weight. It also keeps body measurements and cardio next to the lifting, so the trend of volume, personal records and body weight reads on one screen. It is a single-owner tool, so there is no sign-up and nothing is shown to anyone else.

## Screenshots

Taken by CI from fake seed data (desktop 1280 px and phone, dark theme); no real records appear in them.

| Dashboard                                                 | Workout journal                                       |
| --------------------------------------------------------- | ----------------------------------------------------- |
| ![Dashboard](docs/screenshots/dashboard-desktop-dark.png) | ![Journal](docs/screenshots/journal-desktop-dark.png) |

| Routines                                                | Goals                                             | Analysis                                                |
| ------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| ![Routines](docs/screenshots/routines-desktop-dark.png) | ![Goals](docs/screenshots/goals-desktop-dark.png) | ![Analysis](docs/screenshots/analysis-desktop-dark.png) |

On a phone: [dashboard](docs/screenshots/dashboard-phone-dark.png), [journal](docs/screenshots/journal-phone-dark.png), [routines](docs/screenshots/routines-phone-dark.png).

## Demo

The app runs at `workout-memo.<root domain>` behind the shared owner-only sign-in, so there is no public demo. To try it, follow [Run](#run).

## Features

- **Workout log**: sets with exercise name, total weight (including the machine's base weight), reps and a note; view by day, Monday-based week, month, or the last 4 or 12 weeks, with volume charts.
- **Routines**: a no-split to 5-split plan with a 12-week schedule (cycle or weekday mode), deload weeks 4, 8 and 12, a "rest today" shift, and "log with today's routine" to prefill a session.
- **Automatic goals**: double progressive overload per exercise (8 to 12 reps by default, a weight step you can change), progress only when the planned sets were met, and a stall hint after three missed sessions.
- **Analysis**: personal records (best weight, most reps, best set volume), estimated 1RM (Epley), and weekly volume by body part you assign yourself.
- **Body and cardio**: body weight, body fat and skeletal muscle by date, an InBody CSV or photo import, and cardio sessions imported from TCX, GPX or FIT files.
- **Phone-friendly**: installable PWA, saves made offline wait in a queue and are sent later, and an optional weekly summary push on Sunday evening.
- **Backup**: analysis CSV and an app-restore JSON backup with validation and preview.
- **Read and write tools for shared-ai**: workouts can be listed, added and summarized through the shared AI service.

## Architecture

```text
 React app (PWA, offline queue)
          |
          v
 Express 5 API ---> PostgreSQL 17
     |   |
     |   +--> shared-auth (owner-only sign-in)
     +------> shared-ai (read and write tools)
```

- `frontend/`: React 19, Vite, TanStack Query and Tailwind, with the shared design system.
- `backend/`: Express 5 API with Zod validation; goals, records and analysis are computed on the server.
- `database/`: plain SQL migrations. `shared/contract.ts` is the single source of the input schemas for both sides.
- Sign-in comes from [shared-auth](https://github.com/sirloinbh/shared-auth); the AI tools go through [shared-ai](https://github.com/sirloinbh/shared-ai). The AWS infrastructure lives in [shared-aws-infrastructure](https://github.com/sirloinbh/shared-aws-infrastructure).

## Technical highlights

- **One contract, checked.** The input schemas live in `shared/contract.ts`; the REST docs, the OpenAPI file and the routes are compared by tests, so a drifting API fails CI instead of the app.
- **Honest numbers.** An unconfirmed machine base weight is stored as NULL and an unmeasured body value is never estimated or drawn as 0. Goal checks and PRs are recalculated on every query, so an edit or delete shows up immediately.
- **No lost sets.** Saves that cannot reach the server are queued in the browser with an idempotency key, so a resend after an uncertain first try never makes a second log.
- **Private data stays private.** InBody photos are read in the browser with Tesseract and never uploaded.

## Run

Both ways need Docker, Node and npm in the versions of [CONTRIBUTING.md](CONTRIBUTING.md), and a GitHub token with `read:packages`, because the `@sirloinbh` packages are private.

```powershell
Copy-Item .env.example .env          # then change the password, in both places
$env:NODE_AUTH_TOKEN = '<token>'     # only in this shell; never write it into a file of the repo
npm ci
docker network create shared-auth    # only when shared-auth does not run on this PC (it creates this network)
docker network create shared-ai      # skip it when the network exists
docker compose up -d --wait db
npm run db:migrate                   # Docker creates an empty database; this creates the tables
```

**For development, without the sign-in:** the API then listens on 127.0.0.1 only.

```powershell
$env:AUTH_DISABLED = '1'
npm run dev                          # http://localhost:5201
```

**The whole app in Docker, as in production:** every API route needs the sign-in, so [shared-auth](https://github.com/sirloinbh/shared-auth) must run on this PC first. Set `OWNER_USER_ID` in `.env` to your user id there; without it the API refuses to start.

```powershell
docker compose up --build -d --wait  # http://localhost:8101
```

Data is stored in the `workout-data` volume; `docker compose down -v` deletes it. After an update, run `npm run db:migrate` again ([database/README.md](database/README.md#applying-migrations-58)). The API rules are in [docs/api.md](docs/api.md). Node versions, the command table, ports and the repo layout are in [CONTRIBUTING.md](CONTRIBUTING.md).
