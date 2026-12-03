CREATE TABLE artwork_credentials (id integer PRIMARY KEY CHECK(id=1), key text NOT NULL);
INSERT INTO artwork_credentials SELECT id,key FROM art_settings WHERE coalesce(key,'')<>'';
ALTER TABLE art_settings DROP COLUMN key;
GRANT SELECT, INSERT, UPDATE ON artwork_credentials TO dudian_catalog_writer;

CREATE VIEW pending_accounts AS SELECT id FROM accounts WHERE password_hash IS NULL;

CREATE TABLE backup_settings (
  id integer PRIMARY KEY CHECK(id=1),
  times text[] NOT NULL DEFAULT ARRAY['06:00'],
  zone text NOT NULL DEFAULT 'UTC',
  paused boolean NOT NULL DEFAULT false,
  retention integer NOT NULL DEFAULT 3 CHECK(retention>0),
  next_at timestamptz
);
INSERT INTO backup_settings(id) VALUES(1);

CREATE TABLE backup_runtime (
  id integer PRIMARY KEY CHECK(id=1),
  heartbeat timestamptz, writable boolean NOT NULL DEFAULT false,
  requested boolean NOT NULL DEFAULT false, running boolean NOT NULL DEFAULT false,
  succeeded timestamptz, failed timestamptz, error text
);
INSERT INTO backup_runtime(id) VALUES(1);

CREATE FUNCTION next_backup(times text[], zone text, after_time timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT min(slot) FROM (
    SELECT (((after_time AT TIME ZONE zone)::date + day_offset) + t::time) AT TIME ZONE zone AS slot
    FROM generate_series(0,2) AS day_offset CROSS JOIN unnest(times) AS t
  ) slots WHERE slot > after_time
$$;
