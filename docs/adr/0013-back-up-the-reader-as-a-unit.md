# Back up the reader as a unit

Learner progress refers to shared stories, and their generated covers are stored in PostgreSQL. The Admin Center will schedule a single kind of full backup that preserves these records together. After a restore, the operator reconnects the AI provider.

Compose provides a dedicated backup volume by default. Operators can mount a host directory on another disk so archives can survive loss of the database disk. Admin Settings offers a daily morning default, lets the administrator choose one or more daily run times, and keeps an administrator-selected number of backups by removing the oldest after a new backup succeeds.

The Admin container owns the mount and runs the scheduler alongside the private Admin Center. Backup jobs use a dedicated database login to read the full catalog and all learners. The same image supplies the offline restore command.
