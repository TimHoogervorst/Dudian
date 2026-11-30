# Reader backend release brief

This is the starting point for a design review. The architecture below is agreed in principle. Implementation and rollout are still ahead.

## Objective

Ship a thin reader that serves the UI and calls a same-origin API. The web container should have no PostgreSQL credentials. One backend should own learner accounts, sessions, authorization, and schema migrations. The learner-facing contract is simple: Alice and Bo can open the same shared story, and each can read and update only their own bookmark.

## How it works today

- The reader is already a backend as well as a web server. Browser code calls relative URLs such as `/api/stories/:id/position`. Node serves the UI, checks the session, dispatches feature handlers, and connects to PostgreSQL as `dudian_reader`. [Browser API helper](../public/ui.js) · [Reader HTTP server](../src/server.ts)
- The server hashes the session cookie and looks up an unexpired session. For learner operations, it sets the `dudian_learner` role and the session’s account ID within a database transaction. Row-level policies compare personal rows against that ID. The server login also has broader privileges on the accounts and sessions tables for authentication. [Session lookup](../src/postgres/session.ts) · [Transaction scope](../src/postgres/learner-database.ts) · [Row policies](../src/postgres/schema.sql)
- Compose runs a privileged one-shot provisioner that initializes or upgrades the schema and prepares the restricted reader login. The reader waits for it. The private admin service also initializes the schema at startup and owns catalog management. [Compose](../compose.yaml) · [Provisioner](../src/postgres/provision-reader.ts) · [Admin startup](../src/admin/server.ts)

## Agreed direction

| Component | Responsibility | Database credential |
| --- | --- | --- |
| Reader web container | Serve browser assets and forward same-origin `/api` requests to the backend. | None |
| Backend migration job | Run the existing provisioning responsibilities and apply versioned migrations before services start. Exit after success or failure. | Privileged setup login |
| Backend API service | Run Fastify. Own registration, login, logout, session validation, and account-scoped reader operations. | Restricted runtime login |
| Private admin service | Manage shared content and jobs. Wait for successful migrations before starting. | Separate from the public reader path |

Build one **TypeScript backend image** with two entry points, provisionally called `db:migrate` and `serve`. Compose runs them as separate processes in separate containers so the serving API never receives the setup credential. A failed migration should block API and admin startup. Keep the existing upgrade path through schema version 9 for fresh and existing databases, and put future schema changes in individually reviewable, ordered SQL migration files. [Current upgrade logic](../src/postgres/database.ts)

Use a shared Fastify session guard for protected routes. For a bookmark write, the browser sends the story ID, chapter, and paragraph. The API derives the learner ID from the validated cookie and passes a learner-scoped operation to the handler. PostgreSQL enforces the row policy within that transaction. The API remains trusted to select the correct identity. Moving it to another container reduces the web server’s privileges, but a wrong account ID selected inside the API would still select the wrong learner’s rows. [Bookmark implementation](../src/store.ts) · [Existing two-account example](../tests/accounts.test.ts)

## Alternatives considered

- **A single web/API process** would allow narrower handler interfaces with less deployment work. We chose a separate API because removing database access from the web-serving process is an explicit objective.
- **A Django/Python port** would provide integrated sessions and model migrations. We chose Fastify and explicit SQL migrations to retain the TypeScript learning logic, existing PostgreSQL behavior, and code shared with admin.
- **One PostgreSQL role per learner** would add role provisioning and still require a trusted component to select the right identity. Learners remain application accounts. Database roles describe service permissions.

## Questions for the next session

1. **What is the public route contract?** Today the five exceptions before the reader session guard are GET session and reader-count, and POST login, register, and logout. Which should remain public at launch? How should registration access and login throttling work? Admin has a separate authentication flow.
2. **Where does the web/API split land?** How will the proxy preserve cookies, `Set-Cookie`, and the public host used for origin checks? Who handles the existing session-aware redirects for `/` and `/login`, and where will HTTPS and secure cookies be configured?
3. **What can a feature handler access?** Decide how the session guard supplies account-scoped operations, where raw pool access is allowed, and how narrowly the runtime role can access accounts and sessions.
4. **How will migration ownership transfer?** Choose the SQL runner, define how it recognizes a version-9 database, and decide how it handles concurrent starts and failed upgrades. Include removal of admin’s independent initialization path.
5. **What proves the split is ready to ship?** Identify a first end-to-end slice. A candidate is login → open story → save bookmark → switch learner. Exercise valid, missing, expired, and logged-out sessions, verify cross-account isolation on reads and writes, and rehearse both a fresh installation and an upgrade with existing learner progress.
