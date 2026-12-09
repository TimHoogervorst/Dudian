-- Keep lifetime completion credit while allowing the learner to start a new reading.
ALTER TABLE story_completions ADD COLUMN current_reading boolean NOT NULL DEFAULT true,
  ADD COLUMN reset_at bigint;
ALTER TABLE chapter_completions ADD COLUMN current_reading boolean NOT NULL DEFAULT true;
ALTER TABLE word_actions ADD COLUMN current_reading boolean NOT NULL DEFAULT true;
CREATE TRIGGER reading_status_changed AFTER UPDATE OF current_reading ON story_completions
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER chapter_status_changed AFTER UPDATE OF current_reading ON chapter_completions
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
