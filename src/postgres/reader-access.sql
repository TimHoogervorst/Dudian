DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='dudian_catalog_writer') THEN
    CREATE ROLE dudian_catalog_writer NOLOGIN;
  END IF;
  GRANT dudian_learner TO dudian_catalog_writer;
  EXECUTE format('GRANT dudian_catalog_writer TO %I', current_user);
END $$;

GRANT SELECT, INSERT, UPDATE ON stories, story_levels, story_art, art_settings, art_provider, cover_models, flashcard_examples TO dudian_catalog_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON generation_job TO dudian_catalog_writer;
REVOKE INSERT, UPDATE ON stories, story_levels, story_art, flashcard_examples FROM dudian_learner;
REVOKE ALL ON art_settings, art_provider, cover_models, generation_job FROM dudian_learner;
GRANT SELECT (id,portrait) ON art_settings TO dudian_learner;
