ALTER TABLE reader_preferences
  DROP CONSTRAINT reader_preferences_pinyin_scope_check,
  ADD CHECK (pinyin_scope IN ('all', 'new', 'new-and-struggling'));
