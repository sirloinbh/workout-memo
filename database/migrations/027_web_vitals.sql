-- Real-use Web Vitals (#1344, project-standards docs/web-vitals.md): LCP, INP and CLS samples from the owner's own
-- browser. No user, session, IP address or user agent is stored. Same SQL as VITALS_SQL in backend/src/standard/vitals.ts.

CREATE TABLE IF NOT EXISTS web_vitals (
  id bigserial PRIMARY KEY,
  name text NOT NULL CHECK (name IN ('LCP', 'INP', 'CLS')),
  value double precision NOT NULL CHECK (value >= 0),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 100),
  device text NOT NULL CHECK (device IN ('phone', 'desktop')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_vitals_created_at_idx ON web_vitals (created_at);
