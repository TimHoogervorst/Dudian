ALTER TABLE reader_preferences
  DROP CONSTRAINT reader_preferences_pinyin_scope_check,
  ALTER COLUMN pinyin_scope DROP DEFAULT;
ALTER TABLE reader_preferences ALTER COLUMN pinyin_scope TYPE text[] USING
  CASE pinyin_scope WHEN 'new' THEN ARRAY['new']
    WHEN 'new-and-struggling' THEN ARRAY['new','struggling']
    ELSE ARRAY['all','new','struggling','learning'] END;
ALTER TABLE reader_preferences
  ALTER COLUMN pinyin_scope SET DEFAULT ARRAY['all','new','struggling','learning'],
  ADD CHECK (pinyin_scope <@ ARRAY['all','new','struggling','learning']);
