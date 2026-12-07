ALTER TABLE reader_visits ADD COLUMN browser_session uuid,
  ADD COLUMN account_id uuid, ADD COLUMN username text, ADD COLUMN ip text;
UPDATE reader_visits SET browser_session=id;
CREATE UNIQUE INDEX reader_visits_browser_session ON reader_visits(browser_session) WHERE browser_session IS NOT NULL;
CREATE INDEX reader_visits_history ON reader_visits(first_seen DESC,id DESC);
