CREATE TABLE story_exceptions (
  id text PRIMARY KEY,
  rules jsonb NOT NULL DEFAULT '[]'
);
GRANT SELECT, INSERT, UPDATE, DELETE ON story_exceptions TO dudian_catalog_writer;
ALTER TABLE story_drafts ADD COLUMN undo jsonb;
