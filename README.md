<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/dudian-logo.png">
    <img src="public/dudian-logo-dark.png" alt="Dudian (读点)" width="300">
  </picture>
</h1>

Dudian (读点) is a self-hosted app for learning Chinese through illustrated stories. Follow Baobao through short chapters at your HSK level, look up unfamiliar words as you read, and revisit them in word reviews. Your reading desk keeps track of what you’ve read this week and suggests a story to pick up next.

[Explore Dudian on the project website](https://timhoogervorst.github.io/Dudian/).

![Dudian’s dark reading desk featuring Three Apples, this week’s reading activity, and progress toward HSK 2](docs/dashboard.png)

## Inside the reader

In *Three Apples*, tap 教室 (jiàoshì) to see “classroom” in the dictionary while keeping your place in the chapter. Read along with pinyin, listen to a paragraph, or reveal its English translation.

![The One Book chapter in dark mode, with pinyin above the Chinese text and the dictionary open to 教室](docs/reader.png)

## Run with Docker

### Deploy published images with Portainer

GitHub Actions publishes Linux x86-64 images for the reader, backend, and admin together. Set `DUDIAN_RELEASE=0.2.0` to pin that release or `DUDIAN_RELEASE=latest` to follow new releases. Each image also has a `sha-<full commit>` tag.

1. In Portainer, open the existing Docker Standalone stack (or create one for a fresh installation). Use [compose.production.yaml](compose.production.yaml) from the release commit as the stack definition. For a Git-backed stack, select that commit or a corresponding Git ref and set the Compose path to `compose.production.yaml`.
2. Set `DUDIAN_RELEASE` in the stack environment. Supply `ADMIN_PASSWORD`, `POSTGRES_PASSWORD`, and the existing deployment settings. When moving a running installation, keep the stack name, current database password, named volumes, ports, and host directories. Set any relative bind mounts, including `COVER_JOBS_DIR`, to their existing absolute host paths before changing the stack's working directory.
3. Deploy the stack. Compose pulls the images and runs the database migration before starting the API, admin, and recovery services. Check the migration exit status and open the reader and admin center.

For each update, check the release notes for upgrade instructions and apply any changes to the release's Compose file. If pinned, update the version. If following `latest`, enable image re-pulling when redeploying in Portainer. From the command line, run `docker compose -f compose.production.yaml pull` followed by `docker compose -f compose.production.yaml up -d` with the stack environment set. A current database backup is useful before a release with schema changes. An older image may require an older schema.

### Prepare a release

Work on `dev`. Before promoting it to `main`, add one file such as `releases/0.2.1.md`. The filename sets the version for every image and the reader. Increment the patch number for fixes and the minor number for features during the 0.x series. Keep earlier files intact.

Write for someone opening the version button between chapters. Lead with the change they’re most likely to notice. Use the bullets for details they can act on, using the same names they’ll see on screen. For an internal-only update, a short, factual opening is enough. The app shows the opening paragraph and the bullets under `## Reader`. GitHub publishes the entire file. Omit sections that have no changes.

```markdown
[In one or two sentences, tell readers what’s new and when it might help them.]

## Reader

- [Name one thing readers can now do.]
- [For a fix, say what now works.]

## Admin center

- Describe a change for administrators.

## Backend API

- Describe an API or infrastructure change for developers and operators.

## Upgrading

- Explain any action a self-hosted operator needs to take.
```

Keep each reader bullet to one short sentence about one change. Put each bullet on its own line. Run `node --experimental-strip-types scripts/check-release.ts origin/main` to check the release locally.

Pull requests to `main` must pass **Validate release notes**. After merge, Actions tests the stack, publishes the numbered images, advances the three `latest` tags, and publishes a GitHub Release using the same notes. The version button beside the Dudian logo opens release notes for the installed reader’s version and includes its earlier releases.

### Build locally

With Git and Docker Compose installed, run:

```sh
git clone https://github.com/TimHoogervorst/Dudian.git
cd Dudian
cp .env.example .env
# Set ADMIN_PASSWORD in .env before starting Compose.
docker compose up -d --build
```

### First launch

A fresh installation starts with an empty library. Generate the first stories in the admin center before opening the reader.

1. Open the [admin center](http://127.0.0.1:3001) on the Docker host. Sign in with `ADMIN_USERNAME` (default `admin`) and the `ADMIN_PASSWORD` you set in `.env`. For a remote Docker host, use the SSH tunnel below first.
2. In **Settings**, select **Connect catalog AI**, then **Continue with ChatGPT**. Codex is currently the only supported provider for story generation.
3. Choose **Generate → Generate missing stories**. The progress bar counts published levels. The reader becomes available automatically once every half-level from 0.5 through 6.0 has a story. Use the same action to retry failed levels or fill a gap later.
4. Open the [reader](http://localhost:3000) and create a learner account. Everyone shares the library, and each learner keeps their own bookmarks, word strength, practice sessions, and reading history across devices.

Under **Settings → Story generation**, choose how many catalog stories can run at once (1–12, default 1). Raising the limit lets queued stories start on the next worker check. Lowering it lets active stories finish before the queue uses the smaller limit.

### Remote access

If Docker runs on another machine, run this command on your workstation to reach the admin center and complete provider sign-in.

```sh
ssh -N -L 3001:127.0.0.1:3001 -L 14551:127.0.0.1:14551 user@docker-host
```

For hosted use, set `READER_ORIGIN` to the public HTTPS origin and point the HTTPS proxy at the reader on port 3000. Set `TRUSTED_PROXY_IPS` to the comma-separated peer IPs of proxies that append the client IP to `X-Forwarded-For`. Other peers are rate-limited by their connection address. In private admin **Settings**, toggle self-service registration. In **Users**, create a learner and share their seven-day password setup link. In Admin Settings, connect the AI provider for both apps. An existing installation reuses its saved connection. Use **Stories** to inspect suggestions, choose an audience, and publish a new reading. [Connection and cover artwork setup](docs/chatgpt-connection.md)

To stop the app, run `docker compose down`. PostgreSQL keeps stories and progress in the `postgres-data` volume. Only Admin mounts the `reader-data` provider volume. The reader web container has no database credential. Compose provisions restricted database logins for the API and admin after applying migrations.

Compose stores scheduled backups in the `backup-data` volume by default. Open **Admin Center → Settings → Backups** to manage them. To use another disk, set `BACKUP_DIR`. See [backup setup and recovery](docs/backups.md).

See [production error monitoring](docs/monitoring.md) for optional Docker settings, alerts, and the public uptime check.

## Development

Commit development work to `dev` and open a pull request into `main`. The **Dudian typecheck and tests** check runs against PostgreSQL 16. Once it has run, maintainers can require this check and a pull request in the branch protection settings for `main`.

A push to `main` repeats the checks, builds the three images, and tests them together with the production Compose file. The workflow pushes those same images using GitHub's built-in token. After the first successful publication, set the three packages (`dudian-reader`, `dudian-backend`, and `dudian-admin`) to **Public** in GitHub Packages so Portainer can pull them anonymously.

The web entry point is `src/web.ts` (`npm start`). It proxies to `BACKEND_URL`. The Fastify API runs with `npm run serve`, and `src/admin/server.ts` serves the private admin center. Use Compose for the full stack. For native startup, run `npm run db:migrate` with the owner connection and paths for `READER_CREDENTIAL_PATH`, `ADMIN_CREDENTIAL_PATH`, and `ADMIN_SERVICE_SECRET_FILE`. Start each database service with its own provisioned login and `READER_PASSWORD_FILE` pointing to its password. Both services read the shared service token from `ADMIN_SERVICE_SECRET_FILE`; admin calls the API at `BACKEND_URL`. The API defaults to port 3002 and uses `READER_ORIGIN` for setup links, browser origin checks, and secure cookies.

Run `npm ci` and `npm run typecheck`. Set `TEST_DATABASE_URL` to a PostgreSQL test database and run `npm test`. Integration tests create and remove isolated schemas. To rehearse onboarding against a disposable fresh Compose project, set `READER_URL`, `ADMIN_URL`, and `ADMIN_PASSWORD`, then run `node tests/reader-deployment.mjs`. This rehearsal creates accounts and closes self-service registration in that project.

## License

Copyright (c) Street Talk contributors. Dudian’s original application code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).

Bundled dictionary and curriculum data carry their own licenses. The application license excludes the supplied design references and illustrations. [Dictionary and vocabulary credits](data/NOTICE.md)
