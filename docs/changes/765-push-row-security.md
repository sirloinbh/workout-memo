# 765. Row security for the push tables

- `push_subscriptions` and `weekly_summary_settings` now have the same row-level security as the other user tables
  (migration 030). No row is read or changed by it.
- The push service and the weekly summary name the user of each query. The weekly job reads who is due in a
  transaction that names the job, which may only read the settings, then works as each user.
- Saving a subscription whose endpoint exists still moves it to the caller: the policy allows the one endpoint the
  transaction names.
- As for the other tables, the policy takes effect once the database role is one that row-level security applies to.
- Tests: the cross-user test covers both tables and the weekly job with such a role (needs a test database; CI).
