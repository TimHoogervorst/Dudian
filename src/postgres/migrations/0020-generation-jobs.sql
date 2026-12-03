ALTER TABLE catalog_jobs
  ADD COLUMN batch_id uuid,
  ADD COLUMN timeline jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN detail text,
  ADD COLUMN pending_light bytea;

CREATE INDEX catalog_job_groups ON catalog_jobs ((coalesce(batch_id, id)), created_at DESC);

CREATE FUNCTION catalog_job_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.stage IS DISTINCT FROM NEW.stage OR OLD.detail IS DISTINCT FROM NEW.detail THEN
    NEW.timeline := NEW.timeline || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'stage', NEW.stage, 'detail', NEW.detail, 'error', NEW.error, 'time', clock_timestamp())));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER catalog_job_progress BEFORE INSERT OR UPDATE OF stage, detail ON catalog_jobs
  FOR EACH ROW EXECUTE FUNCTION catalog_job_event();
