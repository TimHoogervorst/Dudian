GRANT SELECT,INSERT,UPDATE(password_hash) ON accounts TO dudian_reader;
GRANT SELECT,INSERT,DELETE ON sessions TO dudian_reader;
GRANT SELECT,INSERT,UPDATE,DELETE ON password_setup TO dudian_reader;
GRANT SELECT,UPDATE(enabled) ON reader_registration TO dudian_reader;
GRANT SELECT(id,username,email), DELETE ON accounts TO dudian_admin;
GRANT SELECT(account_id) ON password_setup TO dudian_admin;
GRANT SELECT ON pending_accounts, backup_settings, backup_runtime TO dudian_admin;
GRANT UPDATE(times,zone,retention,paused,next_at) ON backup_settings TO dudian_admin;
GRANT UPDATE(requested) ON backup_runtime TO dudian_admin;
GRANT SELECT ON reader_registration TO dudian_admin;
GRANT SELECT,INSERT,UPDATE ON catalog_jobs TO dudian_admin;
GRANT SELECT,UPDATE(status) ON story_requests TO dudian_admin;
GRANT DELETE ON stories,story_art,story_levels TO dudian_admin;
GRANT UPDATE(next_at) ON backup_settings TO dudian_backup;
GRANT INSERT,UPDATE ON backup_runtime TO dudian_backup
