ALTER TABLE reader_preferences
  ADD COLUMN placement jsonb NOT NULL DEFAULT '{"phase":"done"}',
  ADD COLUMN placement_milestone integer NOT NULL DEFAULT 0 CHECK (placement_milestone BETWEEN 0 AND 6);
ALTER TABLE reader_preferences ALTER COLUMN placement SET DEFAULT '{"phase":"welcome","revision":0,"history":[]}';
UPDATE reader_preferences SET placement=DEFAULT WHERE account_id IN (SELECT account_id FROM password_setup);
