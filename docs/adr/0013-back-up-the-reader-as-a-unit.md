# Back up the reader as a unit

Learner progress refers to shared stories, and their generated covers are stored in PostgreSQL. The Admin Center will schedule a single kind of full backup that preserves these records together. After a restore, the operator reconnects the AI provider.

Compose will expose a dedicated backup directory backed by an operator-selected host path so archives can survive loss of the database disk. Admin Settings will offer a daily morning default, let the administrator choose one or more daily run times, and keep an administrator-selected number of backups by removing the oldest after a new backup succeeds.
