# REST API contract

The request and response rules of the Workout Memo API (`backend`). The source of truth for input validation of logs, sets, machines, goals, body records, and cardio records is the Zod schemas in [shared/contract.ts](../shared/contract.ts). The server (400 responses) and the screen (per-field errors before saving) use the same schemas and the same English messages. The remaining schemas, such as routines, are in [domain.ts](../backend/src/domain.ts). This document sums up their meaning and the endpoint list. `backend/test/api-contract.test.ts` compares the endpoint table below with the Express routes that are really registered, so if you add or delete a route, you must fix this table too for `npm test` to pass.

## Common rules

- The base path is `/api`. The nginx of the web app (8101) forwards `/api` to the API container (3101). Every `/api` path except `/api/health` needs a session from the shared sign-in (`https://auth.daysofme.com`, #303): without one the response is 401 `{ "error": "unauthorized" }`, and 503 `{ "error": "auth_unavailable" }` when the sign-in service cannot be reached. Local development without `AUTH_INTERNAL_URL` runs without the sign-in.
- Every response carries an `X-Request-Id` header: the caller's own ID if it is 1 to 128 letters, digits, `_`, `.` or `-`, else a new one. The API logs one JSON line per request with it (project-standards `docs/logging.md`, #331). Saving, editing and deleting a journal, and every real backup restore (#360), also write one `audit_log` row with the same ID (project-standards `docs/audit-log.md`).
- Every JSON success body has a Zod schema in `backend/src/responses-*.ts` (`docs/openapi.json` describes it as the response of the route). `backend/test/responses-*.integration.test.ts` call each route and check the real answer with `expectResponse`, so a field that is added, removed or changed in a route fails the test until its schema follows (#596).
- Request and response bodies are JSON (UTF-8), and the default request size limit is 256KB. Only the backup restore request accepts up to 10MB (+64KB).
- Dates are `YYYY-MM-DD` strings, and only dates that really exist are accepted. "Today" is based on the service time zone `Asia/Seoul`.
- Weight (`weight`, `target_weight`, `base_weight`) is the total weight in kg including the machine base weight. It is 0 or more and 99999 or less, and a base weight that could not be confirmed is `null`. Reps is an integer from 1 to 1000.
- The `:id` in a path is a positive integer made only of digits, not starting with 0 (up to 15 digits). If it is not only digits or starts with 0, such as `1e3`, `%207%20` with spaces around it, or `07`, the response is 400 `{ "error": "Invalid <target> ID" }` (`parseId` in the central `standard/http.ts`, #172).
- Exercise names are judged to be the same exercise by `lower(trim(name))`, which ignores leading and trailing spaces and letter case. Goal achievement and exercise analysis use the same rule.
- A set that is not completed (`completed=false`) is only kept as a plan. It is not counted in goal achievement, volume, or PR calculation.

## Error format

Every error response has the form `{ "error": "<message>" }`, with the message in English.

| Status | Meaning                                                                                                                                                                                                                                |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Input validation failure (Zod messages joined with `, `, at most 10), a JSON format error, a bad path ID, a reference to a machine, brand, official reference value, or strength log that does not exist, a backup format error        |
| 404    | The target log, machine, routine, body record, goal, or cardio record does not exist. For an `/api` path that does not exist: `{ "error": "API not found" }`                                                                           |
| 409    | A duplicate unique value (the same name or date, the same source and external ID for cardio), a log version conflict, a different body or an expired key for the same retry key, a date or state condition mismatch for a routine rest |
| 413    | The request size limit was exceeded. The backup path gives a message that states the 10MB limit, the cardio import its 2MB limit, and the others "Request body is too large"                                                           |
| 500    | A server error such as a DB connection error. The response is `{ "error": "Server error" }`, and the details are left only in the server log (`request_error`)                                                                         |

Error handling is done by the centrally managed file `backend/src/standard/http.ts` (sirloinbh/project-standards#309), which is the same as in the other apps. The messages that only this app has (reference errors for machines, brands, official reference values, and strength logs, the duplicate cardio external ID, and the 10MB backup limit) are handled first by `appErrors` in `routes/shared.ts` (#172).

## Endpoints

| Method | Path                               | Description                                                                                                                                                                                                                        |
| ------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                      | DB connection check. `{ "status": "ok" }`                                                                                                                                                                                          |
| GET    | `/api/me`                          | The signed-in user. `{ "user": { id, email, name, image } }`                                                                                                                                                                       |
| GET    | `/api/settings`                    | The signed-in user's time zone, weight unit and currency: `{ settings: { timeZone, weightUnit, currency }, saved }`. `saved` is false until the user saves (the first-run guide shows then); the defaults are Asia/Seoul, kg, KRW. |
| PUT    | `/api/settings`                    | Saves all three settings (time zone from the IANA list, `kg` or `lb`, a 3-letter currency code). 400 for any other value.                                                                                                          |
| GET    | `/api/search`                      | Search workouts, machines, goals and cardio sessions for every word of `q` (1-100 characters, ignoring case); at most 20 records, newest first; answers `{ results }` of `{ title, href, kind, snippet }`                          |
| GET    | `/api/brands`                      | Brand list (by id)                                                                                                                                                                                                                 |
| GET    | `/api/official-machine-weights`    | Manufacturer official starting resistance reference values. `?brand=` optional                                                                                                                                                     |
| GET    | `/api/machines`                    | Machine list with the linked official reference values (newest first)                                                                                                                                                              |
| POST   | `/api/machines`                    | Create a machine → 201                                                                                                                                                                                                             |
| PUT    | `/api/machines/:id`                | Update a machine                                                                                                                                                                                                                   |
| GET    | `/api/workouts`                    | Logs and sets in the `?from&to` period (latest date first)                                                                                                                                                                         |
| GET    | `/api/workouts/activity`           | Completed volume (kg) and completed set count per day in the `?from&to` period → `[{ date, volume, sets }]`, earliest first. A day without a completed set is left out                                                             |
| GET    | `/api/workouts/:id`                | One log and its sets, as in the list. A missing log is 404                                                                                                                                                                         |
| POST   | `/api/workouts`                    | Save a log → 201 `{ id, version, records }`. `Idempotency-Key` optional                                                                                                                                                            |
| PUT    | `/api/workouts/:id`                | Replace a whole log → `{ id, version, records }`. `version` required                                                                                                                                                               |
| DELETE | `/api/workouts/:id`                | Delete a log and its sets → `{ ok: true }`                                                                                                                                                                                         |
| GET    | `/api/goals`                       | Goal list with the server-evaluated `achieved` and `best_weight`                                                                                                                                                                   |
| POST   | `/api/goals`                       | Create a goal → 201. `Idempotency-Key` optional                                                                                                                                                                                    |
| PUT    | `/api/goals/:id`                   | Replace a goal → the goal                                                                                                                                                                                                          |
| DELETE | `/api/goals/:id`                   | Delete a goal → `{ ok }`                                                                                                                                                                                                           |
| GET    | `/api/routines`                    | Saved routines with the 84-day schedule (`schedule`)                                                                                                                                                                               |
| POST   | `/api/routines`                    | Save a routine → 201 `{ id }`. `Idempotency-Key` optional                                                                                                                                                                          |
| GET    | `/api/routines/:id`                | One routine with its schedule                                                                                                                                                                                                      |
| DELETE | `/api/routines/:id`                | Delete a routine and its rest days → `{ ok: true }`. Saved workouts stay                                                                                                                                                           |
| POST   | `/api/routines/:id/end`            | End the routine in progress today → `{ ended_on }`. 409 for any other routine                                                                                                                                                      |
| GET    | `/api/routine-progress`            | Today's goal, weekly and 12-week progress, previous records and `stalls` (3 misses in a row) of the routine in progress. `routine: null` if none                                                                                   |
| POST   | `/api/routines/:id/rests`          | Choose to rest today `{ date }` → 201 (applied) or 200 (already applied)                                                                                                                                                           |
| DELETE | `/api/routines/:id/rests/:date`    | Cancel the rest on the same day                                                                                                                                                                                                    |
| GET    | `/api/body-measurements`           | Body records in the `?from&to` period (by date)                                                                                                                                                                                    |
| POST   | `/api/body-measurements`           | Create a body record → 201. The same date is 409                                                                                                                                                                                   |
| PUT    | `/api/body-measurements/:id`       | Replace a whole body record. Omitted values become `null`                                                                                                                                                                          |
| DELETE | `/api/body-measurements/:id`       | Delete a body record → `{ ok: true }`                                                                                                                                                                                              |
| GET    | `/api/records`                     | Record board `{ today, records }`: per exercise the best estimated 1RM and heaviest set with dates                                                                                                                                 |
| GET    | `/api/analysis`                    | `?from&to` (up to 371 days) PR by exercise, estimated 1RM, and weekly volume by body part                                                                                                                                          |
| GET    | `/api/exercise-body-parts`         | Body part mapping per exercise                                                                                                                                                                                                     |
| PUT    | `/api/exercise-body-parts`         | Replace the body part mapping of one exercise. An empty array deletes the mapping                                                                                                                                                  |
| GET    | `/api/last-sets`                   | Completed sets of the latest log with `?exercise`, up to `date` (#756). `last: null` if none                                                                                                                                       |
| GET    | `/api/exercise-names`              | Exercise name autocomplete candidates (#124). Recent, then most used, up to 50                                                                                                                                                     |
| GET    | `/api/exercise-weight-steps`       | Weight step per exercise (#86). Only the exercises that were set                                                                                                                                                                   |
| PUT    | `/api/exercise-weight-steps`       | Save the weight step of one exercise. `null` goes back to the default 5 kg                                                                                                                                                         |
| GET    | `/api/goal-suggestion`             | Next goal suggestion for `?exercise=` (not saved)                                                                                                                                                                                  |
| GET    | `/api/push/config`                 | Whether Web Push is set up on the server and its public VAPID key (#260)                                                                                                                                                           |
| POST   | `/api/push/subscriptions`          | Save this browser's push subscription for the signed-in user → 201. 503 when push is not set up                                                                                                                                    |
| DELETE | `/api/push/subscriptions`          | Remove a push subscription (`endpoint` in the body) → `{ ok: true }`                                                                                                                                                               |
| DELETE | `/api/push/subscription`           | The same removal, under the name the sign-out step uses (#767)                                                                                                                                                                     |
| GET    | `/api/push/weekly-summary`         | Whether the weekly summary push is on for the signed-in user → `{ enabled }` (off by default) (#485)                                                                                                                               |
| PUT    | `/api/push/weekly-summary`         | Turn the Sunday 21:00 weekly summary push on or off (`{ enabled }`) → `{ enabled }`. 503 when turning it on and push is not set up                                                                                                 |
| POST   | `/api/vitals`                      | Store one page view's LCP, INP and CLS from the owner's browser: `{ device, path, metrics }`, no user data (#1344) → 204. 400 for a body that is not a beacon, 413 over 1 KiB                                                      |
| GET    | `/api/cardio-sessions`             | Cardio records in the `?from&to` period (newest first). `kind` optional                                                                                                                                                            |
| GET    | `/api/cardio-sessions/records`     | Cardio personal records (all time): longest distance per kind, best running 5km and 10km times                                                                                                                                     |
| GET    | `/api/cardio-sessions/:id`         | One cardio record                                                                                                                                                                                                                  |
| POST   | `/api/cardio-sessions`             | Create a cardio record → 201. The same source and external ID is 409. `Idempotency-Key` optional                                                                                                                                   |
| POST   | `/api/cardio-sessions/import`      | Save imported cardio records in bulk (all or nothing) → 201. Rejected rows are in `rows`                                                                                                                                           |
| PUT    | `/api/cardio-sessions/:id`         | Replace a whole cardio record (transaction). Omitted optional values become `null`                                                                                                                                                 |
| DELETE | `/api/cardio-sessions/:id`         | Delete a cardio record → `{ ok: true }`                                                                                                                                                                                            |
| GET    | `/api/export/cardio.csv`           | CSV for cardio analysis (`?from&to` optional). Cannot be used for restore                                                                                                                                                          |
| GET    | `/api/cardio-goals`                | Cardio goal list with the server-evaluated `achieved` and `progress`                                                                                                                                                               |
| POST   | `/api/cardio-goals`                | Create a cardio goal → 201. `Idempotency-Key` optional                                                                                                                                                                             |
| PUT    | `/api/cardio-goals/:id`            | Replace a cardio goal → the goal                                                                                                                                                                                                   |
| DELETE | `/api/cardio-goals/:id`            | Delete a cardio goal → `{ ok: true }`                                                                                                                                                                                              |
| GET    | `/api/cardio-goals/:id/suggestion` | Next goal suggestion for that goal (not saved). `suggestion: null` if out of range                                                                                                                                                 |
| GET    | `/api/level`                       | The goal, its metrics, the current plan, results, the Lv0 to Lv11 ladder with computed status, plan changes, sub-goals and links (#561)                                                                                            |
| PUT    | `/api/level/setup`                 | Save the Lv0 setup (dates and metrics) while the plan is not fixed; 409 after it is fixed                                                                                                                                          |
| POST   | `/api/level/plan`                  | Fix the plan as version 1 from the Lv0 setup; 409 if already fixed                                                                                                                                                                 |
| POST   | `/api/level/results`               | Record an actual value of a metric at a level → 201                                                                                                                                                                                |
| DELETE | `/api/level/results/:id`           | Delete a recorded result                                                                                                                                                                                                           |
| POST   | `/api/level/targets`               | Change one target with a reason: a new plan version                                                                                                                                                                                |
| POST   | `/api/level/replan`                | Re-plan a metric from its latest result: a new plan version                                                                                                                                                                        |
| POST   | `/api/level/sub-goals`             | Add a sub-goal → 201                                                                                                                                                                                                               |
| PUT    | `/api/level/sub-goals/:id`         | Update a sub-goal                                                                                                                                                                                                                  |
| DELETE | `/api/level/sub-goals/:id`         | Delete a sub-goal                                                                                                                                                                                                                  |
| POST   | `/api/level/links`                 | Link a level to a level of this or another app → 201; 409 for a duplicate                                                                                                                                                          |
| DELETE | `/api/level/links/:id`             | Delete a link                                                                                                                                                                                                                      |
| GET    | `/api/export/workouts.csv`         | CSV for analysis (`?from&to` optional). Planned sets have no volume. Cannot be used for restore                                                                                                                                    |
| GET    | `/api/backup`                      | JSON backup file for restore                                                                                                                                                                                                       |
| POST   | `/api/backup/preview`              | Restore preview (the same procedure, then ROLLBACK)                                                                                                                                                                                |
| POST   | `/api/backup/restore`              | Run a restore. `mode: "replace"` requires `confirm: "Replace all"`                                                                                                                                                                 |

The Level routes come from the central module `backend/src/standard/level.ts` (project-standards#1268, `docs/level-menu.md` there). Its input messages are in English, and the goal values are entered on the screen, never in this repository.

## Main request bodies

### Log `POST /api/workouts`, `PUT /api/workouts/:id`

```json
{
  "version": 3,
  "date": "2026-10-20",
  "title": "하체",
  "notes": "",
  "feedback": "medium",
  "sets": [
    {
      "exercise": "스쿼트",
      "machine_id": null,
      "weight": 100.25,
      "reps": 5,
      "notes": "",
      "completed": true,
      "rpe": 8.5
    }
  ]
}
```

(In the example, `하체` means "lower body" and `스쿼트` means "squat".)

- `title` and `exercise` are 1 to 120 characters after trimming spaces, and `notes` is 4000 characters or less. A log has 1 to 200 sets, saved in array order.
- If `completed` is omitted it is `true` (compatible with existing clients). `rpe` is `null` or 1 to 10 in 0.5 steps. The screen has not asked for RPE since #83, and a stored value is sent back as it is when you edit.
- `superset` (#481) was removed in #529. A request that still sends it is accepted and the value is ignored; responses and backups no longer carry it, and the old column keeps its stored values unread. Backups made before the removal restore normally.
- `feedback` (#83) is the feeling of the whole log: `hard`, `medium`, `easy`, or `null` (not entered). If omitted it is saved as `null`. For an automatic double progression routine, even in a session where the goal was achieved, it keeps the goal of the next session if a log that contains that exercise within that session's period is `hard`.
- `version` is required only in PUT. If it differs from the fetched value it is 409, and on success it increases by 1.
- If you send an `Idempotency-Key` (UUID) header, the same response is resent for the same request for 7 days from the first successful commit. For the storage format, see [database/README.md](../database/README.md).
- The same header works on `POST /api/cardio-sessions`, `/api/goals`, `/api/cardio-goals` and `/api/routines` (#758). A repeat answers 201 with the record as it is now and creates nothing; it is 409 when the record was deleted since.

### Machine `POST /api/machines`, `PUT /api/machines/:id`

`{ "brand_id": 1, "name": "레그 프레스", "base_weight": null, "notes": "", "official_weight_id": 12 }` (`레그 프레스` is "Leg Press")

- `official_weight_id` is the link to an official reference value. It does not change `base_weight`. If omitted in an update request the existing link is kept, and sending `null` removes the link.
- `single_joint` (#84, boolean) says whether the machine is for a single-joint exercise. If omitted at creation it is `false`, and if omitted in an update the existing value is kept.

### Goal `POST /api/goals`, `PUT /api/goals/:id`

`{ "exercise": "벤치프레스", "target_weight": 80, "target_reps": 5, "start_date": "2026-10-01", "deadline": "2026-12-31" }` (`벤치프레스` is "Bench Press")

- `deadline` cannot be earlier than `start_date`. `best_weight` (#644) is the heaviest completed set of the same exercise with at least the target reps within the period (dates after today excluded), or `null` when there is none; `achieved` is `true` when `best_weight` reaches the target weight, which is the same as one completed set meeting both the weight and the reps.

- PUT (#757) replaces the whole goal and writes an audit row with the goal before and after. `achieved` and `best_weight` follow the new target and dates on the next read, so an extended goal also counts the days between its old end date and today. Cardio goals work the same way.

### Exercise name candidates `GET /api/exercise-names` (#124)

`[{ "name": "스쿼트", "uses": 12, "last_used": "2026-11-09" }, { "name": "레그 프레스 머신", "uses": 0, "last_used": null }]`

- It gathers the exercise names of workout log sets, goals, and routine plans, and machine names. It groups them by the same normalized name as goal evaluation (letter case and leading and trailing spaces ignored) and returns the spelling used most recently as `name`.
- `uses` is the number of logs, goals, and routines that used that name. A log with several sets counts as 1. If there is only a machine name it is 0.
- `last_used` is the latest of the log date, the goal start date, and the routine creation date (Asia/Seoul), and it is `null` if there is only a machine name.
- It returns up to 50, ordered by the latest `last_used`, and by the larger `uses` on a tie. The screen computes the hint about similar names (ignoring even inner spaces) from this list.

### Last sets `GET /api/last-sets` (#756)

`?exercise=Squat&date=2026-12-30` → `{ "last": { "date": "2026-12-28", "machine_id": null, "sets": [{ "weight": 100, "reps": 5 }] } }`

- It takes the latest log dated `date` or earlier that has a completed set of the exercise, by the same normalized name as goal evaluation, and answers its completed sets in order. `last` is `null` when there is none.
- `before` (optional) is the ID of the log being edited: a log of the same date counts only when it was created earlier.

### Weight step `PUT /api/exercise-weight-steps`, goal suggestion `GET /api/goal-suggestion` (#86)

`{ "exercise": "벤치프레스", "weight_step": 2.5 }`

- An exercise is identified by the same normalized name as goal evaluation (letter case and leading and trailing spaces ignored). `weight_step` is greater than 0 and at most 100 kg, with up to two decimal places, and `null` clears the setting and goes back to the default 5 kg. A change counts from the day it is saved (Asia/Seoul), and a second change that day replaces the first (#789). In an auto routine an increase uses the step of the day the target was met, and a deload the step of its own day, so past targets and results stay.
- An automatic double progression routine (including routines that were already saved) raises the total weight by this value when the rep upper limit is passed. An exercise at 0 kg (bodyweight) only adds reps.
- `GET /api/goal-suggestion?exercise=벤치프레스` → `{ exercise, weight_step, custom, base, target_weight }`. `base` is the most recent goal of that exercise (`source: "goal"`), or if there is none, the heaviest completed set of the most recent log (`source: "record"`), and if there is neither it is `null` (`target_weight` is also `null`).

### Web Push subscriptions `/api/push/*` (#260)

`POST /api/push/subscriptions` takes `{ "endpoint": "https://…", "expirationTime": null, "keys": { "p256dh": "…", "auth": "…" } }` (what `PushSubscription.toJSON()` returns; `expirationTime` is optional, a number or `null`, and not stored, #501). The rest-end push routes (`PUT` and `DELETE /api/push/rest`) were removed (#528); they now answer the JSON 404 like any unknown `/api` path.

- Push is on only when the server has the `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` environment variables ([deployment](deployment.md)). `GET /api/push/config` → `{ enabled, public_key }` (`public_key` is `null` when off). When off, saving a subscription answers 503.
- A subscription belongs to the signed-in user (`req.user.id` from the shared sign-in, #303); without sign-in (local development) there is one user. The same `endpoint` saved again is updated, and a different user cannot remove it.
- The only push the server sends is the weekly summary below. Each send has a 10 second deadline, so a stalled push service does not delay other users. A subscription the push service answers 404 or 410 for is removed.

### Weekly summary push `/api/push/weekly-summary` (#485)

`PUT` takes `{ "enabled": true }`; `GET` answers `{ "enabled": false }` until it was turned on.

- Sent on **Sunday 21:00 Asia/Seoul** (user decision, 2026-11-25) to every subscription of each user who turned it on. A week is Monday to Sunday.
- Text: workout days and total volume, new records (the #477 rule), and goals achieved out of the goals whose period overlaps the week.
- A week with no completed workout sends nothing. The week is still marked handled, so it is not retried.
- At most once a week: `weekly_summary_settings.last_sent_week` is claimed with one `UPDATE` before sending, so a restart or two overlapping checks never send it twice. The push service keeps the push for 24 hours for a phone that is offline. When the summary cannot be built, or no device was reached because of an error that can pass (no answer, 429, 5xx), the claim is given back and the check runs again after 5, 10, 20 and 40 minutes, until midnight (#747). A server that starts between Sunday 21:00 and midnight sends a summary it has not sent yet; at any other time nothing is sent late.

### Body record `POST /api/body-measurements`, `PUT /api/body-measurements/:id`

`{ "date": "2026-10-20", "body_weight_kg": 72.4, "body_fat_percent": null, "skeletal_muscle_kg": 33.1 }`

- At least one of the three values is needed, and only up to two decimal places are accepted. A third or later decimal place is not rounded and is rejected with 400.

### Cardio record `POST /api/cardio-sessions`, `PUT /api/cardio-sessions/:id` (#114)

```json
{
  "date": "2026-11-08",
  "start_time": "07:30",
  "kind": "running",
  "duration_sec": 1800,
  "distance_km": 5.25,
  "avg_heart_rate": 152,
  "max_heart_rate": 171,
  "calories_kcal": 380,
  "elevation_gain_m": 35,
  "avg_cadence": 168,
  "effort": "medium",
  "workout_id": null,
  "source": "manual",
  "external_id": null,
  "memo": ""
}
```

- `date`, `kind`, and `duration_sec` are required. The rest become `null` if omitted (`""` for the memo, `manual` for the source) and are not filled with 0. PUT replaces the whole record, so omitted optional values become `null`.
- `date` is a real date, and if it is after today (`Asia/Seoul`) the response is 400 "The cardio record date cannot be after today". Strength logs allow future dates because of planned records, so the two behave differently. This rule needs today's date, so it is not in the OpenAPI schema.
- `start_time` is Seoul time `HH:MM` (00:00 to 23:59).
- `kind`: `running`, `walking`, `outdoor_cycling`, `indoor_cycling`, `rowing`, `stairs`, `elliptical`, `swimming`, `other`.
- `duration_sec` is an integer number of seconds from 1 to 86400 (24 hours). `distance_km` is in km for every kind, greater than 0 and at most 1000, up to the third decimal place (1 m). Swimming is shown in m only on the screen.
- Heart rate `avg_heart_rate` and `max_heart_rate` are integers from 30 to 250 bpm, and if both are present the maximum must be at least the average. `calories_kcal` is 0 to 20000, `elevation_gain_m` (cumulative elevation gain) is 0 to 10000 m, and `avg_cadence` is an integer from 1 to 300 (steps per minute or revolutions per minute). `memo` is 2000 characters or less.
- `effort` (perceived effort) is `hard`, `medium`, `easy`, or `null`, the same as the log feedback (#83).
- `workout_id` is an optional link to a strength log of the same day. If the log does not exist it is 400 "The strength journal to link does not exist", and if the log is deleted only the link becomes `null`.
- `source` is `manual`, `garmin`, `nike`, or `file`, and `external_id` is the original ID of an imported record (1 to 200 characters after trimming spaces). `manual` cannot have an `external_id` (400). If the same `source` and `external_id` already exist it is 409 "A cardio record with the same source and external ID already exists", and records whose `external_id` is `null` are not treated as duplicates of each other.
- The response is the saved fields plus `id`, `created_at`, `updated_at`, and the calculated values `pace_sec_per_km` (seconds per km, 1 decimal place) and `speed_kmh` (km/h, 2 decimal places). The calculated values are not stored and are calculated with SQL on query, and both are `null` if there is no distance.
- The list `GET /api/cardio-sessions?from&to[&kind]` is ordered by date and start time, newest first. A record that does not exist is 404 "Cardio record not found", and a bad path ID is 400 "Invalid cardio record ID".
- Laps (intervals) and GPS routes are not stored (summary values only).

### Cardio record import `POST /api/cardio-sessions/import` (#119)

```json
{
  "sessions": [
    {
      "date": "2026-11-02",
      "start_time": "07:10",
      "kind": "running",
      "duration_sec": 1210,
      "distance_km": 4.006,
      "source": "file",
      "external_id": "2026-11-01T22:10:05Z"
    }
  ]
}
```

- Saves records read from activity files (TCX, GPX) in one request. The browser reads the file and sends only summary values; the original file is never sent to the server.
- Each row is validated with the same rules as `POST /api/cardio-sessions`. The source must not be `manual`, and `external_id` is required. A request holds 1–200 rows. Only this path has a 2MB body limit (other paths: 256kb) so that rows with long notes (up to 2000 characters) fit. Over the limit, the response is 413 "Request size limit exceeded (imports up to 2 MB at a time).".
- All rows are saved in one transaction, or none are (user decision 3, 2026-11-08). Success is 201 `{ "sessions": [saved records…] }`.
- On rejection nothing is saved, and the reason is returned per row number (`index`, from 0). A validation failure or the same activity twice in the request (same `source` and `external_id`) is 400; a source and external ID that is already saved is 409.

```json
{
  "error": "1 record has a problem, so nothing was saved",
  "rows": [{ "index": 0, "message": "This activity was already imported" }]
}
```

- Duplicate candidates from a different source (start within ±2 minutes, or the same date when there is no start time; distance within ±1%, or duration within ±1% when there is no distance) are not rejected. The screen asks about them in the preview, unchecked by default, and saves them if the user selects them.

### Cardio personal records `GET /api/cardio-sessions/records` (#115)

```json
{
  "longest": [
    { "kind": "running", "id": 12, "date": "2026-10-26", "distance_km": 21.1, "duration_sec": 7380 }
  ],
  "best5k": { "id": 9, "date": "2026-11-02", "distance_km": 5.02, "duration_sec": 1470 },
  "best10k": null
}
```

- It searches all stored records regardless of the period. There is no input it accepts, so there is no 400.
- `longest`: the longest single record for each kind that has a distance. The order follows the `kind` list (running first), and kinds with no distance are left out. For the same distance, the earlier date wins.
- `best5k` and `best10k`: among running records whose distance is within ±2% of 5 km or 10 km (4.9 to 5.1 km, 9.8 to 10.2 km, boundaries included), the record with the shortest total time. It does not estimate by scaling the time of a longer record by pace (user decision 4 of 2026-11-08). If there is no such record it is `null`, and for the same time the earlier date wins.
- This path is registered before `/api/cardio-sessions/:id` so that `records` is not read as an ID.

### Cardio goals `GET` and `POST /api/cardio-goals`, `PUT` and `DELETE /api/cardio-goals/:id` (#116)

- They are stored separately from strength goals (`/api/goals`). The evaluation criteria are a user decision of 2026-11-08 (comment on #116).
- `goal_type` and the target values it needs:

| `goal_type`        | Meaning                                         | `period`                    | Target values                               | `kind`                  |
| ------------------ | ----------------------------------------------- | --------------------------- | ------------------------------------------- | ----------------------- |
| `distance`         | Total distance per period                       | `week` or `month`, required | `target_distance_km`                        | Optional (`null` = all) |
| `duration`         | Total time per period                           | Required                    | `target_duration_sec`                       | Optional                |
| `count`            | Number of records per period                    | Required                    | `target_count`                              | Optional                |
| `record_time`      | One record of at least a distance within a time | `null`                      | `target_distance_km`, `target_duration_sec` | Required                |
| `longest_distance` | The longest distance of one record              | `null`                      | `target_distance_km`                        | Required                |

- Target values that the kind does not use must be `null` (400). Ranges: distance greater than 0 and at most 10000 km with up to the third decimal place, time 1 to 2678400 seconds (31 days), count 1 to 1000. The end date is the same as or after the start date, and the goal period is 5 years (1826 days) or less.
- Evaluation (the server calculates it on every query and does not store it):
  - It counts only cardio records between the start date to the end date and today (Seoul). If `kind` is set, it counts only that kind. A record with no distance is left out only for distance goals.
  - Cumulative per period: it is evaluated per week (Monday to Sunday) and per calendar month. For a period that straddles the start or end date, it counts only the records within the goal period and the target value stays the same. `progress` is `{ kind: "period", current, periods, periods_achieved }`, and each period in `periods` is `{ start, end, value, achieved }` (`start` and `end` are the calendar period, and `value` is km, seconds, or a count). `current` is the period that contains today, and it is `null` before the start and after the end. `achieved` is whether `current` is achieved.
  - Record goals: `record_time` is achieved when the total time of one record with distance >= the target distance is at most the target time (not estimated by pace). `longest_distance` is achieved when the longest single record is at least the target distance. `progress` is `{ kind: "record", best }` (the fastest time in seconds or the longest distance in km, `null` if none).
- A goal that does not exist is 404 "Cardio goal not found", and a bad path ID is 400.
- Next goal suggestion (#251) `GET /api/cardio-goals/:id/suggestion` → `{ goal_id, suggestion }`. `suggestion` has the same shape as the `POST /api/cardio-goals` body and is not saved. Following a user decision of 2026-11-08, it raises from the target values of that goal (not based on real records): cumulative distance and longest distance +10% (in 0.1 km units, 0.05 km for swimming), cumulative time +10% (in 1 minute units), count +1, and record time -3% (in 5 second units). Even after rounding, the raised value is at least the next unit boundary (61 seconds → 2 minutes), and the record time decreases by at least 5 seconds (102 seconds → 95 seconds). The kind, the exercise kind, the period unit, and the record distance are the same, the start date is today (Seoul), and the end date has the same length as the original goal. If the result is out of the allowed range it is `null`. It is calculated whether or not the goal is achieved, and the screen shows it only for goals that were achieved.

### Routines and backup

The routine plan format follows `routineSchema` in [domain.ts](../backend/src/domain.ts). For manual progression the 12-week changes are required, and for `progression: "auto"` the rep range is required. The schedule is chosen with `schedule_mode` (#88). With `cycle`, `cycle: { train_days, rest_days }` (workout days 1 to 7, rest days 0 to 7) repeats from the start date and `rest_days` (weekdays) must be an empty array. If omitted or `weekday`, as before, the sum of the rest weekdays and the workouts per week is 7. Each exercise can name a machine with the optional field `machine_id` (#82), and a machine that does not exist is 400. Today's goal (`today_plan.target.exercises`) also returns `machine_id` (`null` if none), and a new log fills the sets with this value. The body parts are chest, back, shoulders, biceps, triceps, legs-front, legs-back, and abs (the stored Korean values are `가슴`, `등`, `어깨`, `이두`, `삼두`, `하체-앞`, `하체-뒤`, `복근`), and the previously saved `팔` (arms) is still allowed. The backup file format and the restore rules follow [App export and backup in database/README.md](../database/README.md#app-export-and-backup-33). Each split can list up to 10 cardio items in the optional `cardio` array (#117), done after the split's strength work: `kind` (a cardio record type), `intensity` (`zone2`, `tempo`, `interval`, `recovery`), and either `minutes` (1 to 600) or `distance_km` (0.1 to 500, 1 decimal) for the week 1 target, or `interval: { repeats, work_sec, recovery_sec }` for an interval item (which takes no time or distance). Steady targets grow 10% a week, rounded to 1 minute or 0.1 km, and weeks 4, 8 and 12 are deloads at 80% of the week before (`cardioWeeklyTargets` in `shared/contract.ts`). In `/api/routine-progress`, each session target of a split with cardio carries `cardio`: the split's items with that routine week's `minutes` or `distance_km` (an interval item unchanged). A target moved by a rest keeps the cardio of its planned week, and a split without cardio has no `cardio` key. Each item also has `result` (#117 part 3, 2026-11-16 decision): `achieved` when a saved cardio record of the same `kind` dated in the session's window (from the session date until the next session of the same split, exclusive; the last until the plan end) meets the week's time or distance, or for an interval item any record of that kind; `missed` when the window has closed without one; `null` while it is open. One record counts for one item only (the most demanding item of a session picks first); targets excluded past the plan end have `result: null`. `cardio_summary: { done, planned }` counts the items of sessions dated on or before today, and is `null` when no split has cardio.

A saved routine also has `status` and `ended_on` (#753). The routine in progress is the one with the latest start on or before today (`active`); later starts are `upcoming`, earlier ones `replaced`. Deleting the active routine makes the one before it active again. `POST /api/routines/:id/end` sets `ended_on` to today: the routine becomes `ended`, stays in the list, and no routine is in progress until another one starts, so an earlier routine does not come back. Ending it again returns the same day. Neither call touches saved workouts. The `audit_log` rows of a delete hold the whole plan and its rest days (a long one in numbered `json` parts).

## Change procedure

1. Change the shared input schemas in `shared/contract.ts` and copy them to `backend/src/contract.ts` with `npm run contract:sync` (do not edit the copy directly; `npm run check` fails on a mismatch). The frontend imports `shared/contract.ts` itself. Change other schemas in `domain.ts` (or the feature module), and fix the unit and DB integration tests of that feature too.
2. Put routes in `backend/src/routes/<feature>.ts`. Because of its separate request size limit, the backup route is registered in `backup.ts` before the JSON parser.
3. Update the endpoint table in this document and the matching request rules. If the table differs from the real routes, `api-contract.test.ts` fails.
4. Fix `operations` (request schemas and status codes) in `backend/src/openapi.ts`, regenerate [openapi.json](openapi.json) with `npm run openapi`, and commit it. `openapi.test.ts` fails on an old file.
5. For a change that breaks existing clients (removing a field, changing a meaning), write the effect and the migration method in the issue before you go ahead.

The shared Zod contract for frontend and backend was introduced in #64 as a copy. Since #784 the frontend imports `shared/contract.ts` directly (the Docker builds use the repo root). The backend keeps one copy because its `tsc` build is rooted at `src/`.

## OpenAPI

[openapi.json](openapi.json) (OpenAPI 3.1) is generated from the registered routes, the endpoint descriptions of this document, and the server Zod schemas (#68, `npm run openapi`). It contains the request bodies, the query parameters, the path variables, and the field constraints (required, range, length, integer, date format, null allowed, default). Response body schemas and cross-field rules (end date >= start date, RPE in 0.5 steps, routine week rules, and so on) were not moved into JSON Schema, so follow the descriptions in this document.

## AI tools (internal)

The shared AI service `shared-ai` calls the app's AI tools on `/internal/tools` (#334, project-standards `docs/ai-tools.md`, ADR-0017). They are not under `/api`: nginx does not forward them, and they are registered only when the server `.env` has `AI_TOOLS_PUBLIC_KEY`. Each call needs a short-lived token signed by `shared-ai` and the `workout-memo:read` or `workout-memo:write` scope, and leaves one `audit_log` row.

| Tool             | Scope | What it does                                                                                                                                                 |
| ---------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `today_summary`  | read  | Today's counts for the home screen (`date`, `headline`, `items`, `empty`, `path`; project-standards `docs/ai-tools.md`)                                      |
| `schedule_items` | read  | Planned workouts between `from` and `to` (at most 62 days), in date order: the training days of the routine in effect, `done` when a journal exists that day |
| `list_workouts`  | read  | Journals and sets between `from` and `to` (at most 366 days), latest first, like `GET /api/workouts`                                                         |
| `add_workout`    | write | Adds a journal with its sets, with the same body rules as `POST /api/workouts` (without `version`)                                                           |
