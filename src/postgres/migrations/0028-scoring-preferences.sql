ALTER TABLE reader_preferences ADD COLUMN scoring jsonb NOT NULL DEFAULT '{}';
ALTER TABLE opened_stories ADD COLUMN scoring jsonb NOT NULL DEFAULT '{}';
ALTER TABLE practice_sets ADD COLUMN scoring jsonb NOT NULL DEFAULT '{}';

-- A bookmarked or partially graded reading can predate its first opened record.
INSERT INTO opened_stories(account_id,story_id,at)
SELECT account_id,story_id,max(at) FROM (
  SELECT account_id,story_id,updated_at AS at FROM positions
  UNION ALL SELECT account_id,story_id,at FROM chapter_completions WHERE current_reading
  UNION ALL SELECT account_id,story_id,at FROM word_actions WHERE current_reading
  UNION ALL SELECT account_id,story_id,0 FROM quiz_attempts
) AS started GROUP BY account_id,story_id
ON CONFLICT DO NOTHING;
