import type express from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// The top bar search over this app's records (project-standards docs/directory-rules.md, "Content search").
// `GET /api/search?q=` answers { results } with at most 20 records, newest first: workouts (title, notes,
// feedback and what was done in them), machines, goals and cardio sessions. A record matches when every word of
// the query appears, ignoring case, in its text. Measured numbers (weights, reps, body measurements) are not looked up.

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
const MAX_TITLE_LENGTH = 80;

const queryMessage = 'Search term must be 1 to 100 characters';
export const contentSearchQuery = z.strictObject(
  {
    q: z
      .string({ error: queryMessage })
      .trim()
      .refine((value) => value.length >= 1 && value.length <= MAX_QUERY_LENGTH, queryMessage)
      .refine(
        (value) => !value.includes('\0'),
        'Search term contains a character that is not allowed',
      ),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? 'The search request contains an unknown filter'
        : queryMessage,
  },
);

/** One ILIKE pattern per word; a backslash, % and _ in a word match literally. */
export const wordPatterns = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);

// Each branch: a sort time, a title, the screen address, a snippet and the text the words are looked up in.
// The day log opens a day with `?from=&to=`; the cardio tab with `tab=cardio` (frontend/src/workspace/model.ts).
const BRANCHES = `
  SELECT w.created_at AS recorded, 'w' || w.id AS key, w.title AS title,
         '/?from=' || w.date || '&to=' || w.date AS path,
         'Workout · ' || w.date AS snippet,
         concat_ws(' ', w.title, w.notes, w.feedback,
           (SELECT string_agg(concat_ws(' ', s.exercise, s.notes), ' ') FROM sets s WHERE s.workout_id = w.id)
         ) AS haystack
    FROM workouts w
  UNION ALL
  SELECT 'epoch'::timestamptz, 'm' || m.id, m.name, '/machines', 'Machine · ' || b.name,
         concat_ws(' ', m.name, m.notes, b.name)
    FROM machines m JOIN brands b ON b.id = m.brand_id
  UNION ALL
  SELECT start_date::timestamptz, 'g' || id, exercise, '/goals', 'Goal · by ' || deadline, exercise
    FROM goals
  UNION ALL
  SELECT date::timestamptz, 'c' || id, replace(kind, '_', ' ') || ' · ' || date,
         '/?tab=cardio&from=' || date || '&to=' || date, 'Cardio · ' || date,
         concat_ws(' ', replace(kind, '_', ' '), memo)
    FROM cardio_sessions`;

type Row = { title: string; path: string; snippet: string };

export function registerSearchRoutes(app: express.Express, pool: Pool) {
  app.get('/api/search', async (req, res) => {
    const { q } = contentSearchQuery.parse(req.query);
    const { rows } = await pool.query<Row>(
      `SELECT title, path, snippet FROM (${BRANCHES}) AS records
        WHERE haystack ILIKE ALL ($1::text[])
        ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
      [wordPatterns(q)],
    );
    res.json({
      results: rows.map((row) => ({
        title:
          row.title.length > MAX_TITLE_LENGTH
            ? `${row.title.slice(0, MAX_TITLE_LENGTH - 1)}…`
            : row.title,
        href: row.path,
        kind: 'content',
        snippet: row.snippet,
      })),
    });
  });
}
