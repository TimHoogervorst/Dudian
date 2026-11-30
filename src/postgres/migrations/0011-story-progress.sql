DROP TRIGGER opened_changed ON opened_stories;
DROP TRIGGER position_created ON positions;
CREATE TRIGGER chapter_progress_changed AFTER INSERT OR DELETE ON chapter_completions
FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER answer_recorded AFTER INSERT OR UPDATE OF choice ON quiz_attempts
FOR EACH ROW WHEN (NEW.choice IS NOT NULL) EXECUTE FUNCTION learner_fit_changed();
CREATE TRIGGER answer_removed AFTER DELETE ON quiz_attempts
FOR EACH ROW WHEN (OLD.choice IS NOT NULL) EXECUTE FUNCTION learner_fit_changed();
