<h1 align="center">
  <img src="docs/dudian-logo.png" alt="Dudian (读点)" width="300">
</h1>

I built Dudian to improve my Chinese. It’s a small app I vibe-coded between other projects to get a reading routine that works for me. I read short stories about Baobao, tap unfamiliar words for their meanings, and practice them again later.

![Dudian dashboard with Baobao’s illustrated stories, weekly reading activity, and progress toward HSK 1](docs/dashboard.png)

## Run with Docker

With Git and Docker Compose installed, run:

```sh
git clone https://github.com/TimHoogervorst/Dudian.git
cd Dudian
cp .env.example .env
# Set ADMIN_PASSWORD in .env before starting Compose.
docker compose up -d --build
```

On a fresh installation, sign in to the admin center, connect the AI provider in **Settings**, then choose **Generate → Generate missing stories**. The progress bar counts published levels. The reader opens automatically once a story is available at each half-level from 0.5 through 6.0. Use the same action to retry failed levels or fill a gap after deleting a story.

Under **Settings → Story generation**, choose how many catalog stories can run at once (1–12, default 1). Raising the limit lets queued stories start on the next worker check. Lowering it lets active stories finish before the queue uses the smaller limit.

Open [Dudian](http://localhost:3000) and create an account with a username and password. Sign in with the same account on another device to resume reading. All learners share the story catalog. Bookmarks, word strength, practice sessions, and reading history belong to each account.

Open [Admin center](http://127.0.0.1:3001) and sign in with `ADMIN_USERNAME` (default `admin`) and `ADMIN_PASSWORD`. The admin service requires a password to start. For remote access, forward the admin and provider sign-in ports on your workstation:

```sh
ssh -N -L 3001:127.0.0.1:3001 -L 14551:127.0.0.1:14551 user@docker-host
```

For hosted use, set `READER_ORIGIN` to the public HTTPS origin and point the HTTPS proxy at the reader on port 3000. Set `TRUSTED_PROXY_IPS` to the comma-separated peer IPs of proxies that append the client IP to `X-Forwarded-For`. Other peers are rate-limited by their connection address. In private admin **Settings**, toggle self-service registration. In **Users**, create a learner and share their seven-day password setup link. In Admin Settings, connect the AI provider for both apps. An existing installation reuses its saved connection. Use **Stories** to inspect suggestions, choose an audience, and publish a new reading. [Connection and cover artwork setup](docs/chatgpt-connection.md)

To stop the app, run `docker compose down`. PostgreSQL keeps stories and progress in the `postgres-data` volume. Only Admin mounts the `reader-data` provider volume. The reader web container has no database credential. Compose provisions restricted database logins for the API and admin after applying migrations.

## Development

The web entry point is `src/web.ts` (`npm start`). It proxies to `BACKEND_URL`. The Fastify API runs with `npm run serve`, and `src/admin/server.ts` serves the private admin center. Use Compose for the full stack. For native startup, run `npm run db:migrate` with the owner connection and paths for `READER_CREDENTIAL_PATH`, `ADMIN_CREDENTIAL_PATH`, and `ADMIN_SERVICE_SECRET_FILE`. Start each database service with its own provisioned login and `READER_PASSWORD_FILE` pointing to its password. Both services read the shared service token from `ADMIN_SERVICE_SECRET_FILE`; admin calls the API at `BACKEND_URL`. The API defaults to port 3002 and uses `READER_ORIGIN` for setup links, browser origin checks, and secure cookies.

Run `npm ci` and `npm run typecheck`. Set `TEST_DATABASE_URL` to a PostgreSQL test database and run `npm test`. Integration tests create and remove isolated schemas. To rehearse onboarding against a disposable fresh Compose project, set `READER_URL`, `ADMIN_URL`, and `ADMIN_PASSWORD`, then run `node tests/reader-deployment.mjs`. This rehearsal creates accounts and closes self-service registration in that project.

## Inside the reader

Tap a word like 苹果 to see its meaning, or reveal the English translation beneath a paragraph.

![The Shopping Trip chapter with pinyin above the text and the dictionary showing 苹果 (apple)](docs/reader.png)

## License

Copyright (c) Street Talk contributors. Dudian’s original application code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).

Bundled dictionary and curriculum data carry their own licenses. The application license excludes the supplied design references and illustrations. [Dictionary and vocabulary credits](data/NOTICE.md)
