-- #753: the day a routine was ended in the app. NULL (every existing row) means it was not ended, so nothing changes for
-- saved routines. An ended routine stays in the list but no longer sets today's goal. Safe to run again.
ALTER TABLE routines ADD COLUMN IF NOT EXISTS ended_on date;
