CREATE TABLE feedback_settings (
  id integer PRIMARY KEY CHECK (id=1), started_at timestamptz NOT NULL DEFAULT now(),
  guest_secret uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO feedback_settings(id) VALUES (1);

CREATE TABLE reader_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('app','story','feature')),
  message text NOT NULL, context jsonb NOT NULL,
  story_id text REFERENCES stories(id) ON DELETE SET NULL,
  resolved boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reader_feedback_story ON reader_feedback(story_id,kind,resolved);

CREATE TABLE story_activity (
  story_id text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  reader_key text NOT NULL, guest boolean NOT NULL,
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  started boolean NOT NULL DEFAULT false, answered boolean NOT NULL DEFAULT false,
  finished boolean NOT NULL DEFAULT false, rating text CHECK (rating IS NULL OR (guest AND rating IN ('up','down'))),
  PRIMARY KEY(story_id,reader_key),
  CHECK (guest = (account_id IS NULL))
);

CREATE FUNCTION mark_story_participation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  IF TG_TABLE_NAME='story_completions' THEN
    UPDATE story_activity SET finished=true WHERE story_id=NEW.story_id AND reader_key=NEW.account_id::text AND started;
  ELSIF EXISTS (
    SELECT FROM stories WHERE id=NEW.story_id AND
      (content->'chapters'->NEW.chapter->'questions'->NEW.question)->>'reviewRound' IS NULL
  ) THEN
    UPDATE story_activity SET answered=true WHERE story_id=NEW.story_id AND reader_key=NEW.account_id::text AND started;
  END IF;
  RETURN NEW;
END $$;
-- Bind the privileged trigger to the schema being migrated, ahead of temporary relations.
DO $$ BEGIN
  EXECUTE format('ALTER FUNCTION mark_story_participation() SET search_path = pg_catalog, %I, pg_temp', current_schema());
END $$;
REVOKE ALL ON FUNCTION mark_story_participation() FROM PUBLIC;
CREATE TRIGGER mark_account_finish AFTER INSERT ON story_completions
  FOR EACH ROW EXECUTE FUNCTION mark_story_participation();
CREATE TRIGGER mark_account_answer AFTER UPDATE OF choice ON quiz_attempts
  FOR EACH ROW WHEN (OLD.choice IS NULL AND NEW.choice IS NOT NULL) EXECUTE FUNCTION mark_story_participation();
