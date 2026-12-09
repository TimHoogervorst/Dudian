ALTER TABLE reader_preferences ADD COLUMN pinyin_scope text NOT NULL DEFAULT 'all'
  CHECK (pinyin_scope IN ('all', 'new'));
