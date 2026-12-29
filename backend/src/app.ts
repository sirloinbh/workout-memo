import { meHandler } from '@sirloinbh/auth-client';
import express from 'express';
import type { Pool } from 'pg';
import { types } from 'pg';

import { tools } from './ai-tools.js';
import { registerBackupRoutes } from './backup.js';
import { seoulToday } from './progress.js';
import { registerAnalysisRoutes } from './routes/analysis.js';
import { registerBodyMeasurementRoutes } from './routes/body-measurements.js';
import { registerCardioImportRoute, registerCardioRoutes } from './routes/cardio.js';
import { registerCardioGoalRoutes } from './routes/cardio-goals.js';
import { registerExerciseNameRoutes } from './routes/exercise-names.js';
import { registerGoalRoutes } from './routes/goals.js';
import { registerLastSetsRoute } from './routes/last-sets.js';
import { registerMachineRoutes } from './routes/machines.js';
import { registerPushRoutes } from './routes/push.js';
import { registerRoutineRoutes } from './routes/routines.js';
import { registerSearchRoutes } from './routes/search.js';
import { appErrors } from './routes/shared.js';
import { registerWeightStepRoutes } from './routes/weight-steps.js';
import { registerWorkoutRoutes } from './routes/workouts.js';
import { setInt8Parser } from './standard/db.js';
import { healthBody } from './standard/health.js';
import { errorHandler, notFound, requestLog } from './standard/http.js';
import { registerLevelRoutes } from './standard/level.js';
import { apiRateLimit } from './standard/rate-limit.js';
import { registerToolRoutes } from './standard/tools.js';
import { settingsHandlers } from './standard/user-settings.js';
import { registerVitalsRoutes } from './standard/vitals.js';
import { type Access, scopedPool, toolsAsCaller, userScope } from './user-scope.js';
import { createPushService, type PushService } from './web-push.js';
import { createWeeklySummary, type WeeklySummary } from './weekly-summary.js';
// BIGINT values (row_number(), audit_log ids) come back as numbers, and a value above 2^53 throws (ADR-0025).
setInt8Parser(types);
// DATE columns stay `YYYY-MM-DD` strings instead of being shifted through JS Date.
types.setTypeParser(1082, (value) => value);

// Feature routes live in routes/; the REST contract is documented in docs/api.md.
export function createApp(
  basePool: Pool,
  options: {
    today?: () => string;
    auth?: express.RequestHandler | undefined;
    /** Who may use the API while the database does not keep users apart (#573); see user-scope.ts. Unset: everyone. */
    access?: Access | undefined;
    push?: PushService;
    weeklySummary?: WeeklySummary;
    /** shared-ai's public key (PEM); without it the AI tool routes are off (project-standards#559). */
    toolsPublicKey?: string | undefined;
  } = {},
) {
  const today = options.today ?? (() => seoulToday());
  // With the sign-in on, every request's queries run as the signed-in user (#573). A local run without sign-in
  // uses the plain pool.
  const pool = options.auth ? scopedPool(basePool) : basePool;
  const app = express();
  app.disable('x-powered-by');
  // project-standards#552: a request ID and one JSON log line for every request, a 401 included.
  app.use(requestLog);
  apiRateLimit(app);
  // #361: the health check registers before the sign-in, so it never depends on the auth package skipping it.
  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json(healthBody());
  });
  // #303: the shared sign-in guards every /api route except /api/health, before any route registers.
  if (options.auth) {
    app.use('/api', options.auth);
    app.use('/api', userScope(options.access));
  }
  app.get('/api/me', meHandler);
  // Backup routes parse their own 10MB body, so they register before the 256kb parser.
  registerBackupRoutes(app, pool, today);
  // #119: up to 200 imported cardio sessions; its own 2MB body limit.
  registerCardioImportRoute(app, pool, today);
  app.use(express.json({ limit: '256kb' }));
  // #1327: per-user time zone, weight unit and currency; `saved: false` tells the first-run guide to show.
  const settings = settingsHandlers(pool);
  app.get('/api/settings', settings.get);
  app.put('/api/settings', settings.put);
  registerRoutineRoutes(app, pool, today);
  registerSearchRoutes(app, pool);
  registerMachineRoutes(app, pool);
  registerWorkoutRoutes(app, pool);
  registerBodyMeasurementRoutes(app, pool);
  registerGoalRoutes(app, pool, today);
  registerAnalysisRoutes(app, pool, today);
  registerWeightStepRoutes(app, pool, today);
  registerExerciseNameRoutes(app, pool);
  registerLastSetsRoute(app, pool);
  registerCardioRoutes(app, pool, today);
  registerCardioGoalRoutes(app, pool, today);
  // #561: the Level menu (central module, project-standards#1268).
  registerLevelRoutes(app, pool);
  // #260: without VAPID keys the service is disabled and the routes say so.
  const push = options.push ?? createPushService(pool, { config: null });
  registerPushRoutes(app, push, options.weeklySummary ?? createWeeklySummary(pool, push));
  // #1344: real-use Web Vitals from the owner's browser, behind the same sign-in as the rest of /api.
  registerVitalsRoutes(app, { db: pool });
  // AI tools for shared-ai on /internal/tools: outside /api, so nginx never forwards them and the
  // signed call token, not the session, is the check.
  // #822: shared-ai signs the tool and jti claims (project-standards#670), so the app requires them.
  registerToolRoutes(app, {
    app: 'workout-memo',
    tools: options.auth ? toolsAsCaller(tools, options.access) : tools,
    pool,
    publicKey: options.toolsPublicKey,
    requireBinding: true,
  });
  // #172: an unknown /api path is a JSON 404; the app's own messages come before the central handler.
  app.use('/api', notFound);
  app.use(appErrors);
  app.use(errorHandler);
  return app;
}
