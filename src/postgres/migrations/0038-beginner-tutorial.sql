-- Leave existing accounts out of automatic enrolment, including unfinished placements.
ALTER TABLE reader_preferences ADD COLUMN tutorial jsonb;
ALTER TABLE reader_preferences ALTER COLUMN tutorial SET DEFAULT '{"status":"eligible"}';
