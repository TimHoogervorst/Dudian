-- Keep the catalog lookup current for both publication and editorial changes.
CREATE FUNCTION catalog_focus(payload jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT ARRAY(
    SELECT DISTINCT value FROM unnest(ARRAY[
      '$.preview.characters[*].text', '$.preview.reviewCharacters[*]',
      '$.preview.words[*].text', '$.preview.review[*].text',
      '$.preview.compound.text', '$.chapters[*].focus[*]'
    ]) path
    CROSS JOIN LATERAL jsonb_array_elements_text(jsonb_path_query_array(payload,path::jsonpath)) f(value)
    WHERE char_length(value)=1 ORDER BY value
  )
$$;
ALTER TABLE stories ADD COLUMN focus_characters text[] GENERATED ALWAYS AS (catalog_focus(content)) STORED;
CREATE INDEX stories_focus_idx ON stories USING gin(focus_characters);
CREATE INDEX stories_level_idx ON stories (((content->>'storyLevel')::numeric));

CREATE TABLE catalog_revision (id boolean PRIMARY KEY CHECK(id), revision bigint NOT NULL);
INSERT INTO catalog_revision VALUES(true,0);
GRANT SELECT ON catalog_revision TO dudian_learner;
GRANT UPDATE ON catalog_revision TO dudian_catalog_writer;
CREATE FUNCTION catalog_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE catalog_revision SET revision=revision+1;
  RETURN NULL;
END $$;
CREATE TRIGGER catalog_changed AFTER INSERT OR UPDATE OR DELETE ON stories
FOR EACH STATEMENT EXECUTE FUNCTION catalog_changed();

-- A completion can award many characters in one transaction. All those writes
-- invalidate one learner's shortlist with a single revision change.
ALTER TABLE score_tracking ADD COLUMN fit_revision bigint NOT NULL DEFAULT 0;
CREATE FUNCTION learner_fit_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE score_tracking SET fit_revision=txid_current()
    WHERE account_id=coalesce(NEW.account_id,OLD.account_id) AND fit_revision<>txid_current();
  RETURN NULL;
END $$;
CREATE TRIGGER strength_changed AFTER INSERT OR UPDATE OR DELETE ON reading_strength
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER opened_changed AFTER INSERT OR DELETE ON opened_stories
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER position_created AFTER INSERT OR DELETE ON positions
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER completion_changed AFTER INSERT OR DELETE ON story_completions
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
