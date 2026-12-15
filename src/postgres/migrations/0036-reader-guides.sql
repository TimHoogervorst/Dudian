ALTER TABLE reader_preferences
  ADD COLUMN dictionary_guide_seen boolean NOT NULL DEFAULT false,
  ADD COLUMN progression_guide_seen boolean NOT NULL DEFAULT false;
