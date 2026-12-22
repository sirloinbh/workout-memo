// The AI tools of Workout Memo (project-standards#559, ADR-0017). shared-ai lists and calls them over
// /internal/tools; standard/tools.ts checks the signed call, the scope, and writes the audit row.
import { createHash } from 'node:crypto';

import { z } from 'zod/v4';

import { seoulToday } from './contract.js';
import { dateRange, workoutSchema } from './domain.js';
import { scheduleItems, scheduleRange } from './schedule-items.js';
import { defineTool } from './standard/tools.js';
import type { Db } from './store/db.js';
import { findRetry, insertWorkout, listWorkouts, summary } from './store/workouts.js';
import { todaySummary } from './today-summary.js';

// A tool reads at most a year of journals, so one call cannot return the whole history.
const MAX_DAYS = 366;
const listInput = dateRange.refine(
  (r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= MAX_DAYS,
  `List at most ${MAX_DAYS} days at a time`,
);

export const tools = [
  defineTool({
    name: 'today_summary',
    description:
      "Today's figures of this app for the home screen: a headline, up to 4 label/value pairs, whether anything was recorded, and the app path to open. Counts only; no titles or notes.",
    input: z.object({ date: z.iso.date().optional() }),
    access: 'read',
    action: 'read',
    entity: 'summary',
    run: async ({ date }, { db }: { db: Db }) => ({
      result: await todaySummary(db, date ?? seoulToday()),
    }),
  }),
  defineTool({
    name: 'schedule_items',
    description:
      'Planned workouts between two Asia/Seoul dates (YYYY-MM-DD, at most 62 days), in date order: the training days of the routine in effect, done when a journal exists that day. Titles are split names; no journal titles or notes.',
    input: scheduleRange,
    access: 'read',
    action: 'read',
    entity: 'schedule',
    run: async (range, { db }: { db: Db }) => ({ result: await scheduleItems(db, range) }),
  }),
  defineTool({
    name: 'list_workouts',
    description:
      'List the strength workout journals between two dates (YYYY-MM-DD, at most 366 days), newest first, with their sets.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'workout',
    run: async (range, { db }: { db: Db }) => ({ result: await listWorkouts(db, range) }),
  }),
  defineTool({
    name: 'add_workout',
    description:
      'Add a strength workout journal: date (YYYY-MM-DD), title, notes, and sets of exercise, weight in kg (total, including the machine base) and reps. Pass the same idempotency_key (a UUID) when you retry a call, so the journal is added only once.',
    // A new journal has no version yet. The optional key makes a retried call (the AI client or shared-ai
    // sends it again) answer with the journal the first call made instead of adding a second one (#362).
    input: workoutSchema.omit({ version: true }).extend({ idempotency_key: z.guid().optional() }),
    access: 'write',
    action: 'create',
    entity: 'workout',
    run: async ({ idempotency_key: key, ...w }, { db }: { db: Db }) => {
      const fingerprint = createHash('sha256')
        .update(JSON.stringify(['ai-add', w]))
        .digest('hex');
      if (key) {
        const replay = await findRetry(db, key, fingerprint);
        if (replay) {
          const body = replay.body as { id?: number };
          // A replay answers with the stored journal; a conflict says why nothing was added.
          return replay.status < 400
            ? { result: replay.body, entityId: body.id ?? null }
            : { result: replay.body };
        }
      }
      const id = await insertWorkout(db, w);
      if (key)
        await db.query(
          'INSERT INTO workout_requests(key,fingerprint,status,response) VALUES($1,$2,$3,$4)',
          [key, fingerprint, 201, { id, version: 1 }],
        );
      return {
        result: { id, version: 1 },
        entityId: id,
        after: summary({ date: w.date, title: w.title, version: 1 }, w.sets.length),
      };
    },
  }),
];
