ALTER TABLE reader_preferences
  ADD COLUMN appearance text NOT NULL DEFAULT 'light'
  CHECK (appearance IN ('light', 'dark'));
