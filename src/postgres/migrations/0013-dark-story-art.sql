ALTER TABLE story_art
  ADD COLUMN dark_image bytea,
  ADD COLUMN dark_job uuid,
  ADD COLUMN dark_error text,
  ADD COLUMN light_job uuid;
