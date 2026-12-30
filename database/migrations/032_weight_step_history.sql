-- #789: the day each weight step took effect, so a new step does not judge past sessions again. This file only creates a
-- table: no existing row is read, changed or deleted. An exercise without rows here keeps its value in
-- exercise_weight_steps (or the 5 kg default) from the start; the API writes the old value, dated 1970-01-01, together
-- with the first change. A NULL weight_step means the default. Safe to re-run.
CREATE TABLE IF NOT EXISTS exercise_weight_step_history (
  user_id text NOT NULL DEFAULT coalesce(nullif(current_setting('app.user_id', true), ''), 'local'),
  exercise text NOT NULL CHECK (exercise <> '' AND length(exercise) <= 120),
  effective_from date NOT NULL,
  weight_step numeric(6,2) CHECK (weight_step > 0 AND weight_step <= 100),
  PRIMARY KEY (user_id, exercise, effective_from)
);

ALTER TABLE exercise_weight_step_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_weight_step_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exercise_weight_step_history_user_isolation ON exercise_weight_step_history;
CREATE POLICY exercise_weight_step_history_user_isolation ON exercise_weight_step_history
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));
