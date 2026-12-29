import type { Pool } from 'pg';

import { exerciseKeySql } from './domain.js';
import { newRecordsFor } from './records.js';
import { withTransaction } from './standard/db.js';
import { runAsUser } from './user-scope.js';
import type { PushDelivery, PushPayload, PushService } from './web-push.js';

// #485: the weekly summary push. Sunday 21:00 Asia/Seoul (user decision, 2026-11-25), off until turned on, and
// skipped in a week with no workouts. A week is Monday to Sunday (AGENTS.project.md).
const hourMs = 3600 * 1000;
const dayMs = 24 * hourMs;
// Asia/Seoul has no daylight saving, so a fixed offset is exact.
const seoulOffsetMs = 9 * hourMs;
const sendHour = 21;
// #747: a phone that is off on Sunday evening still gets the summary until Monday evening.
export const summaryDelivery: PushDelivery = { ttlSeconds: 24 * 3600, urgency: 'normal' };
// #747: after a failure the check runs again after these waits, as long as it is still Sunday evening.
export const retryWaitsMs = [5, 10, 20, 40].map((minutes) => minutes * 60_000);
// The longest delay setTimeout accepts.
const maxTimerMs = 2 ** 31 - 1;

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The next Sunday 21:00 Seoul time strictly after `nowMs`, as epoch milliseconds. */
export function nextSendAt(nowMs: number): number {
  const seoul = new Date(nowMs + seoulOffsetMs);
  const daysToSunday = (7 - seoul.getUTCDay()) % 7;
  const target =
    Date.UTC(seoul.getUTCFullYear(), seoul.getUTCMonth(), seoul.getUTCDate() + daysToSunday) +
    sendHour * hourMs;
  const at = target - seoulOffsetMs;
  return at > nowMs ? at : at + 7 * dayMs;
}

/**
 * The Monday of the week whose summary is due at `nowMs`: it is Sunday between 21:00 and midnight in Seoul.
 * Any other time has nothing due, so a restart on Monday never sends last week's summary late.
 */
export function dueWeek(nowMs: number): string | null {
  const seoul = new Date(nowMs + seoulOffsetMs);
  if (seoul.getUTCDay() !== 0 || seoul.getUTCHours() < sendHour) return null;
  return isoDate(Date.UTC(seoul.getUTCFullYear(), seoul.getUTCMonth(), seoul.getUTCDate() - 6));
}

export type WeekSummary = {
  from: string;
  to: string;
  workouts: number;
  days: number;
  volume: number;
  records: number;
  goals_achieved: number;
  goals_total: number;
};

const fmt = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The push text: the week's volume, new records and goal progress. */
export function summaryPayload(s: WeekSummary): PushPayload {
  const parts = [
    `${plural(s.days, 'workout day')} · ${fmt(s.volume)} kg`,
    `${plural(s.records, 'new record')}`,
  ];
  if (s.goals_total > 0) parts.push(`goals ${s.goals_achieved}/${s.goals_total} achieved`);
  return { title: 'Your week in review', body: parts.join(' · '), url: '/', tag: 'weekly-summary' };
}

type Options = { now?: () => number; log?: (message: string) => void };

export function createWeeklySummary(
  // The scoped pool when the sign-in is on, so that everything here runs as the user it is about.
  pool: Pick<Pool, 'query' | 'connect'>,
  push: PushService,
  options: Options = {},
) {
  const now = options.now ?? Date.now;
  const log = options.log ?? ((message: string) => console.error(message));

  /**
   * The summary of Monday `from` to Sunday for one user, or null when that week has no completed workout. The user
   * filter is explicit as well as the row-level policy, so the numbers are one person's even while the database role
   * skips the policy (#573).
   */
  async function buildSummary(from: string, userId: string): Promise<WeekSummary | null> {
    const to = isoDate(Date.parse(`${from}T00:00:00Z`) + 6 * dayMs);
    const totals = (
      await pool.query(
        `SELECT count(DISTINCT w.id)::int workouts, count(DISTINCT w.date)::int days,
                coalesce(sum(s.weight * s.reps), 0)::float8 volume
         FROM workouts w JOIN sets s ON s.workout_id=w.id
         WHERE s.completed AND w.date BETWEEN $1 AND $2 AND w.user_id = $3`,
        [from, to, userId],
      )
    ).rows[0] as { workouts: number; days: number; volume: number };
    if (!totals.workouts) return null;
    const ids = (
      await pool.query(
        `SELECT DISTINCT w.id FROM workouts w JOIN sets s ON s.workout_id=w.id
         WHERE s.completed AND w.date BETWEEN $1 AND $2 AND w.user_id = $3`,
        [from, to, userId],
      )
    ).rows as { id: number }[];
    let records = 0;
    for (const { id } of ids) records += (await newRecordsFor(pool, id)).length;
    // Goals whose period overlaps the week; achieved as of the end of the week.
    const goals = (
      await pool.query(
        `SELECT count(*)::int total,
                count(*) FILTER (WHERE EXISTS(
                  SELECT 1 FROM sets s JOIN workouts w ON w.id=s.workout_id
                  WHERE s.completed AND w.user_id = g.user_id AND ${exerciseKeySql('s.exercise')}=${exerciseKeySql('g.exercise')}
                    AND s.weight>=g.target_weight AND s.reps>=g.target_reps
                    AND w.date BETWEEN g.start_date AND LEAST(g.deadline, $2::date)))::int achieved
         FROM goals g WHERE g.start_date <= $2::date AND g.deadline >= $1::date AND g.user_id = $3`,
        [from, to, userId],
      )
    ).rows[0] as { total: number; achieved: number };
    return {
      from,
      to,
      workouts: totals.workouts,
      days: totals.days,
      volume: totals.volume,
      records,
      goals_achieved: goals.achieved,
      goals_total: goals.total,
    };
  }

  // Who is due: the one read across users. The job names itself for this transaction only (migration 030).
  async function dueUsers(week: string): Promise<string[]> {
    const rows = await withTransaction(pool as Pool, async (client) => {
      await client.query("SELECT set_config('app.job', 'weekly-summary', true)");
      const found = await client.query(
        `SELECT user_id FROM weekly_summary_settings
         WHERE enabled AND (last_sent_week IS NULL OR last_sent_week < $1) ORDER BY user_id`,
        [week],
      );
      return found.rows as { user_id: string }[];
    });
    return rows.map((row) => row.user_id);
  }

  // #747: users whose claim of a week has to be given back, because nothing was sent. An entry stays while the database
  // does not answer, and the next check tries again.
  const toRelease = new Map<string, string>();
  async function release() {
    for (const [userId, week] of toRelease) {
      await runAsUser(userId, () =>
        pool.query(
          'UPDATE weekly_summary_settings SET last_sent_week=NULL WHERE user_id=$1 AND last_sent_week=$2',
          [userId, week],
        ),
      );
      toRelease.delete(userId);
    }
  }

  /**
   * Sends the summary when it is due. Each user's week is claimed first (one UPDATE sets `last_sent_week` if the
   * summary is still on and the week not had), so a restart or two overlapping checks never send it twice. A week
   * with no workouts is claimed too, and nothing is sent to that user. The claim is given back when the summary could
   * not be built or no device was reached for a reason that can pass (#747). `sent` counts the users notified and
   * `failed` the ones to try again.
   */
  async function check(): Promise<{ week: string | null; sent: number; failed: number }> {
    const week = dueWeek(now());
    if (!week || !push.enabled) return { week, sent: 0, failed: 0 };
    await release();
    // Each user is handled as that user: the claim, the numbers and the devices are the user's own rows, and a user
    // with no workout that week gets nothing.
    const results = await Promise.all(
      (await dueUsers(week)).map((userId) =>
        runAsUser(userId, async (): Promise<'sent' | 'failed' | 'nothing'> => {
          let claim = false;
          try {
            const claimed = await pool.query(
              `UPDATE weekly_summary_settings SET last_sent_week=$1
               WHERE user_id=$2 AND enabled AND (last_sent_week IS NULL OR last_sent_week < $1) RETURNING user_id`,
              [week, userId],
            );
            if (!claimed.rows.length) return 'nothing';
            claim = true;
            const summary = await buildSummary(week, userId);
            if (!summary) return 'nothing';
            const { delivered, retryable } = await push.sendToUser(
              userId,
              summaryPayload(summary),
              summaryDelivery,
            );
            // One device that has it is enough: a retry would give it to that device twice.
            if (delivered || !retryable) return 'sent';
          } catch (error) {
            log(`Weekly summary for one user failed: ${(error as Error).message}`);
          }
          if (claim) toRelease.set(userId, week);
          return 'failed';
        }),
      ),
    );
    await release().catch((error: Error) =>
      log(`Weekly summary claim not given back yet: ${error.message}`),
    );
    return {
      week,
      sent: results.filter((r) => r === 'sent').length,
      failed: results.filter((r) => r === 'failed').length,
    };
  }
  const sendDue = async () => (await check()).sent;

  let timer: NodeJS.Timeout | null = null;
  const inFlight = new Set<Promise<unknown>>();
  let started = false;
  let retries = 0;

  function arm(waitMs: number) {
    if (!started) return;
    timer = setTimeout(fire, Math.min(maxTimerMs, waitMs));
    timer.unref();
  }
  function fire() {
    timer = null;
    // Woken early by the timer cap: nothing is due, so just arm again.
    const work = check()
      .then(
        (result) => result.failed > 0,
        (error: Error) => {
          log(`Weekly summary failed: ${error.message}`);
          return true;
        },
      )
      .then((failed) => {
        const wait = failed && dueWeek(now()) ? retryWaitsMs[retries] : undefined;
        retries = wait === undefined ? 0 : retries + 1;
        arm(wait ?? nextSendAt(now()) - now());
      });
    inFlight.add(work);
    void work.then(() => inFlight.delete(work));
  }

  return {
    buildSummary,
    sendDue,
    async isEnabled(userId: string): Promise<boolean> {
      const rows = (
        await runAsUser(userId, () =>
          pool.query('SELECT enabled FROM weekly_summary_settings WHERE user_id=$1', [userId]),
        )
      ).rows as { enabled: boolean }[];
      return rows[0]?.enabled ?? false;
    },
    async setEnabled(userId: string, enabled: boolean): Promise<void> {
      await runAsUser(userId, () =>
        pool.query(
          `INSERT INTO weekly_summary_settings(user_id, enabled) VALUES($1,$2)
           ON CONFLICT (user_id) DO UPDATE SET enabled=EXCLUDED.enabled`,
          [userId, enabled],
        ),
      );
    },
    /** Arms the Sunday timer and sends a summary that is due right now (a restart during Sunday evening). */
    start(): () => Promise<void> {
      if (!push.enabled) return () => Promise.resolve();
      started = true;
      fire();
      return async () => {
        started = false;
        if (timer) clearTimeout(timer);
        timer = null;
        await Promise.allSettled([...inFlight]);
      };
    },
  };
}
export type WeeklySummary = ReturnType<typeof createWeeklySummary>;
