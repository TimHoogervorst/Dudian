ALTER TABLE reader_preferences
  ADD COLUMN sync_owner uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN sync_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN sync_resets jsonb NOT NULL DEFAULT '{}';
ALTER TABLE reading_intervals ADD COLUMN action_key text;
CREATE UNIQUE INDEX reading_interval_retry ON reading_intervals(account_id, action_key) WHERE action_key IS NOT NULL;
