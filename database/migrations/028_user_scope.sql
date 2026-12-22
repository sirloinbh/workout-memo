-- Per-user data (#573, epic sirloinbh/project-standards#1321). Every table of user data gets a user_id and a row-level
-- security policy: a request sees and writes only the rows of app.user_id, the user the API sets per connection.
--
-- The rows that exist today belong to the owner. Their id is the database setting app.owner_id, set once on the server
-- (ALTER DATABASE workout SET app.owner_id = '<shared-auth user id>'); this file fails, and changes nothing, when rows
-- exist and it is not set. The default of user_id is the connection's app.user_id, so an INSERT needs no change; outside
-- a request (tests, local runs) the default is 'local'.
--
-- Shared on purpose, no user_id: brands and official_machine_weights (reference data), web_vitals (anonymous
-- measurements), the Level module tables (central module, owner only in the API). Already per user by their own
-- user_id, read by the weekly summary job for every user, so no policy yet: push_subscriptions and
-- weekly_summary_settings.
DO $$
DECLARE
  owner text := nullif(current_setting('app.owner_id', true), '');
  tbl text;
  missing bigint;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'audit_log', 'body_measurements', 'cardio_goals', 'cardio_sessions', 'exercise_body_parts',
    'exercise_weight_steps', 'goals', 'machines', 'routine_rests', 'routines', 'sets', 'workout_requests', 'workouts'
  ] LOOP
    -- audit_log is append-only (019): its trigger rejects every UPDATE, so the backfill below cannot touch it. A column
    -- added with a constant default is stored as table metadata (PostgreSQL 11+): existing rows read as the owner with
    -- no row rewrite and no UPDATE, and the trigger stays untouched.
    IF tbl = 'audit_log' AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'audit_log' AND column_name = 'user_id'
    ) THEN
      SELECT count(*) INTO missing FROM audit_log;
      IF missing > 0 AND owner IS NULL THEN
        RAISE EXCEPTION 'app.owner_id is not set, but audit_log has % rows to give to the owner', missing;
      END IF;
      EXECUTE format('ALTER TABLE audit_log ADD COLUMN user_id text NOT NULL DEFAULT %L', coalesce(owner, 'local'));
    END IF;
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id text', tbl);
    EXECUTE format('SELECT count(*) FROM %I WHERE user_id IS NULL', tbl) INTO missing;
    IF missing > 0 AND owner IS NULL THEN
      RAISE EXCEPTION 'app.owner_id is not set, but % has % rows to give to the owner', tbl, missing;
    END IF;
    EXECUTE format('UPDATE %I SET user_id = $1 WHERE user_id IS NULL', tbl) USING owner;
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN user_id SET DEFAULT coalesce(nullif(current_setting(''app.user_id'', true), ''''), ''local'')',
      tbl);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN user_id SET NOT NULL', tbl);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id)', tbl || '_user_id_idx', tbl);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_user_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)) WITH CHECK (user_id = current_setting(''app.user_id'', true))',
      tbl || '_user_isolation', tbl);
  END LOOP;
END
$$;

-- "One per person" keys now include the person (the constraint names stay, the API reads some of them).
ALTER TABLE body_measurements DROP CONSTRAINT body_measurements_date_key;
ALTER TABLE body_measurements ADD CONSTRAINT body_measurements_date_key UNIQUE (user_id, date);
ALTER TABLE exercise_body_parts DROP CONSTRAINT exercise_body_parts_pkey;
ALTER TABLE exercise_body_parts ADD CONSTRAINT exercise_body_parts_pkey PRIMARY KEY (user_id, exercise, body_part);
ALTER TABLE exercise_weight_steps DROP CONSTRAINT exercise_weight_steps_pkey;
ALTER TABLE exercise_weight_steps ADD CONSTRAINT exercise_weight_steps_pkey PRIMARY KEY (user_id, exercise);
ALTER TABLE machines DROP CONSTRAINT machines_brand_id_name_key;
ALTER TABLE machines ADD CONSTRAINT machines_brand_id_name_key UNIQUE (user_id, brand_id, name);
ALTER TABLE workout_requests DROP CONSTRAINT workout_requests_pkey;
ALTER TABLE workout_requests ADD CONSTRAINT workout_requests_pkey PRIMARY KEY (user_id, key);
DROP INDEX IF EXISTS cardio_sessions_source_external_id_key;
CREATE UNIQUE INDEX cardio_sessions_source_external_id_key ON cardio_sessions (user_id, source, external_id) WHERE external_id IS NOT NULL;
