# Back up and restore the reader

## Set up the destination

Compose creates a project-specific `backup-data` volume and mounts it at `/backups` in Admin. Scheduling starts with the default configuration. The volume survives container replacement and ordinary `docker compose down`. Removing project volumes with `docker compose down -v` also removes the default archives.

To keep backups on a separate disk or mounted share, create a dedicated host directory. Restrict access to the operator and Admin. These archives contain learner data and password hashes. On Linux, grant the Admin container's `node` user (UID 1000) permission to read archives and write to the directory. On Docker Desktop, share the host directory with Docker.

Set `BACKUP_DIR` in the Compose project's `.env` file, for example `BACKUP_DIR=D:/Dudian/backups` or `BACKUP_DIR=/mnt/backup/dudian`. Mount the disk before starting Docker. Apply the configuration with `docker compose up -d --build`.

When upgrading from the standalone backup service, stop that service using its old Compose file before switching. Keep the same host directory and grant Admin access to existing archives. Remove the stopped orphan container with the next `docker compose up -d --build --remove-orphans`.

In **Admin Center → Settings → Backups**, choose **Back up now** and wait for the last successful backup time to update. Run `docker compose exec admin ls -l /backups` to list archives in either destination. Each file is an independent PostgreSQL archive. Switching destinations leaves existing archives in their original location.

Admin starts the scheduler when the backup directory is configured and catches up on missed runs after a restart. The initial schedule is 06:00 UTC. Choose a time zone and add daily times as needed. Times follow that zone's clock. PostgreSQL resolves a repeated fall-back time to its later occurrence and moves a skipped spring-forward time forward by the clock change. Pause affects scheduled runs only. Retention counts successful archives, including manual runs. Use `docker compose logs admin` to investigate a failure.

For native development, the Admin server also starts the scheduler when `BACKUP_DIR` is set. Run the normal database provisioning step first and put the PostgreSQL 16 client tools on Admin's PATH. Provisioning writes the scheduler credential beside the Admin database password file specified by `READER_PASSWORD_FILE` at server startup.

## Recover from the Admin Center

Open **Settings → Backups → Available backups**. For an imported backup, put a trusted Dudian PostgreSQL custom-format `.dump` in the configured backup folder and grant UID 1000 read access. PostgreSQL restores the schema as well as the data, so only restore archives from trusted operators. Plain SQL exports require a separate import.

Select **Recover** beside the filename and confirm. While the recovery service restores and migrates a separate database, readers can continue using the current one. At cutover the API, Admin, and scheduler briefly stop, PostgreSQL swaps the database names in one transaction, and the services reconnect. Sign in again and check a known story, its artwork, learner progress, and the backup schedule. Re-enter artwork credentials and replace any outstanding setup links.

The configured database name and Portainer settings stay the same. Writes since the archive was taken remain in the previous database. Admin shows its `dudian_previous_...` name after success. To roll back, set `READER_DATABASE` to that previous name and redeploy the stack. Each successful recovery retains one full previous database, so allow space for both copies.

If recovery fails, the original database remains active. Check the `recovery` service logs. External clients connected directly to the live database can prevent the switch. Disconnect those clients before retrying.

## Restore into a fresh database manually

1. Use the same application release as the backup, or a later release that supports its schema. For the default volume, use the same Compose project name and leave `BACKUP_DIR` unset. For an archive on a host disk, set `BACKUP_DIR` to its directory. On a replacement host, make the archive available, configure the Compose project and its passwords, and build the images with `docker compose build`.
2. Stop writes and the scheduler with `docker compose stop reader api admin`. Start PostgreSQL with `docker compose up -d postgres`. On a fresh cluster, run `docker compose run --rm migrate` once with the default database selected to provision the application roles.
3. Supply the actual archive filename and a new database name. For example:

   ```sh
   docker compose run --rm --no-deps -e PGUSER=dudian admin node scripts/reader-backup.mjs restore dudian-2026-12-03T06-00-00.000Z.dump dudian_recovered
   ```

   Enter the PostgreSQL owner password when prompted. The command creates the named database and restores the archive in one transaction. An existing database name is refused. If the restore fails after database creation, the target remains empty and another attempt can use a fresh name.
4. Set `READER_DATABASE=dudian_recovered` in `.env`, matching the target from step 3. Run `docker compose up -d --force-recreate migrate api admin reader`. Compose provisions access to the restored database before starting the services. The original database is retained.
5. Sign in, open a known story and its artwork, and check a learner's progress. Reconnect the AI provider and enter the artwork API key if used. Issue fresh setup links for pending accounts from **Users**. Check the restored schedule and next run in **Settings → Backups**.
