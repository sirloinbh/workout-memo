-- Row-level security for the two push tables (#765), which 028 left without a policy. No row is read or changed.
-- Safe to re-run.
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_user_isolation ON push_subscriptions;
-- A browser belongs to whoever is signed in on it, so saving an endpoint moves it to the caller. For that one
-- statement the transaction names the endpoint in app.push_endpoint; the new row must still be the caller's own.
CREATE POLICY push_subscriptions_user_isolation ON push_subscriptions
  USING (user_id = current_setting('app.user_id', true)
         OR endpoint = current_setting('app.push_endpoint', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));

ALTER TABLE weekly_summary_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_summary_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS weekly_summary_settings_user_isolation ON weekly_summary_settings;
CREATE POLICY weekly_summary_settings_user_isolation ON weekly_summary_settings
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));
-- The weekly summary job has to know whom to run for. It may read the settings (not change them) after naming
-- itself; everything else it does as that user.
DROP POLICY IF EXISTS weekly_summary_settings_job_read ON weekly_summary_settings;
CREATE POLICY weekly_summary_settings_job_read ON weekly_summary_settings
  FOR SELECT USING (current_setting('app.job', true) = 'weekly-summary');
