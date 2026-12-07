ALTER TABLE reader_preferences ALTER COLUMN appearance SET DEFAULT 'dark';
CREATE TABLE reader_visits (
  id uuid PRIMARY KEY, first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(), browser text NOT NULL, screen text NOT NULL,
  account boolean NOT NULL, explored boolean NOT NULL DEFAULT false, opened boolean NOT NULL DEFAULT false,
  signed_in boolean NOT NULL DEFAULT false, registered boolean NOT NULL DEFAULT false
);
CREATE INDEX reader_visits_recent ON reader_visits(last_seen DESC);
