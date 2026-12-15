ALTER TABLE stories ADD COLUMN publication integer NOT NULL DEFAULT 1,
  ADD COLUMN archived boolean NOT NULL DEFAULT false;
ALTER TABLE catalog_jobs DROP CONSTRAINT catalog_jobs_story_id_fkey;
CREATE TABLE story_drafts (
  id text PRIMARY KEY, version integer NOT NULL, content jsonb NOT NULL,
  plan jsonb, checks jsonb NOT NULL DEFAULT '{}', image bytea, dark_image bytea,
  created_at bigint NOT NULL, revision uuid NOT NULL DEFAULT gen_random_uuid()
);
CREATE TABLE story_versions (
  id text REFERENCES stories(id), version integer, content jsonb NOT NULL,
  image bytea, dark_image bytea, PRIMARY KEY(id,version)
);
CREATE TABLE story_plans (
  id text, version integer, plan jsonb NOT NULL, PRIMARY KEY(id,version),
  FOREIGN KEY(id,version) REFERENCES story_versions
);
INSERT INTO story_versions SELECT s.id,1,s.content,a.image,a.dark_image
  FROM stories s LEFT JOIN story_art a ON a.id=s.id;
CREATE TABLE reading_versions (
  account_id uuid DEFAULT current_setting('dudian.account_id')::uuid REFERENCES accounts(id) ON DELETE CASCADE,
  story_id text REFERENCES stories(id), version integer NOT NULL, PRIMARY KEY(account_id,story_id)
);
INSERT INTO reading_versions
  SELECT account_id,story_id,1 FROM opened_stories UNION SELECT account_id,story_id,1 FROM positions
  UNION SELECT account_id,story_id,1 FROM story_completions UNION SELECT account_id,story_id,1 FROM quiz_attempts;
ALTER TABLE reading_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON reading_versions TO dudian_learner USING (account_id=current_setting('dudian.account_id')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON reading_versions TO dudian_learner;
GRANT SELECT ON story_versions TO dudian_learner;
GRANT SELECT,INSERT ON story_versions,story_plans TO dudian_catalog_writer;
GRANT SELECT,INSERT,UPDATE,DELETE ON story_drafts TO dudian_catalog_writer;
CREATE FUNCTION bump_draft_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.revision := gen_random_uuid();
  RETURN NEW;
END $$;
CREATE TRIGGER revision_changed BEFORE UPDATE OF content,plan,image,dark_image ON story_drafts
  FOR EACH ROW EXECUTE FUNCTION bump_draft_revision();
