# Reader backend specification

Approved for implementation. The [design brief](reader-backend-design-brief.md) records the architecture alternatives and the reasons for choosing Fastify and PostgreSQL.

## Learner experience

The release must preserve every existing reader workflow. After an upgrade, learners can sign in with their existing accounts and continue with their saved bookmarks, reading history, word strength, and practice progress.

Alice and Bo can open the same catalog story. Each learner can save a bookmark for that story and resume from their own chapter and paragraph. When Bo saves a new position, Alice's saved position stays where she left it.

## Reader access

Access to the reader, including the catalog, shared stories and personal progress, requires a valid learner session. Opening a story link while signed out takes the visitor to sign-in. Direct API requests for reader content or progress require the same session.

Every reader API route, including a newly added route, passes through the shared backend session guard unless its method and operation are explicitly designated for signed-out use. With a missing, expired, or revoked session, the guard returns a JSON `401 Unauthorized` before the feature handler runs. When the reader UI receives that response from a protected route, it takes the learner to `/login`.

Signed-out operations support checking session and signup status, reading the reader count, submitting login, registering when enabled, using a valid password setup link, and logging out. The existing public methods are `GET /api/session`, `GET /api/reader-count`, `POST /api/login`, `POST /api/register`, and `POST /api/logout`. Logout remains callable after session expiry so the browser can clear its stale cookie. Private admin operations require separate admin authorization.

Every reader API operation exempt from the session guard has a separate request allowance per client IP. Login, registration, and password setup use tighter limits than routine session and reader-count checks. Once an operation’s allowance is exhausted, the API returns `429 Too Many Requests` with `Retry-After`. The UI tells the visitor when to retry. An ordinary mistyped password can be retried immediately within the limit. Throttling public requests does not lock the learner’s account or invalidate an active session.

The backend owns session checks and sign-in redirects. The web container forwards the learner’s cookie, passes the backend’s `Set-Cookie` headers back to the browser, and serves the page or passes on the redirect selected by the backend. A signed-out visit to `/` redirects to `/login`. A signed-in visit to `/login` redirects to `/`.

If the backend is unavailable when checking a session, the reader shows “Reader temporarily unavailable” with a retry action and preserves the session cookie. Once the backend recovers, retrying with a still-valid session opens the reader.

## Account creation

**Allow self-service registration** is a reader-wide setting in private admin Settings. It defaults to on for fresh installs and upgrades. When enabled, visitors can create a learner account from the login page.

When an admin turns the setting off, the login page hides “Create account.” If a visitor submits a previously opened form, the API rejects registration, the reader explains that registration is closed, and the attempted username remains available. Existing learners can still sign in and current sessions continue.

A signed-in admin can create a learner account from the Users page whether self-service registration is open or closed. The learner starts with the same preferences and progress as someone who registered themselves. The admin stays signed in as admin, and the learner signs in separately.

The admin chooses a username and receives a shareable, one-time password setup link for that account. The admin sends the link privately to the learner. It opens a reader page where the learner sets their own password, even when self-service registration is closed. Opening the page leaves the link usable. Successfully setting the password uses it up.

Each setup link expires seven days after issuance. Until the learner sets their password, an admin can use **Create new setup link** on the Users page for the same account. Issuing a replacement immediately invalidates the previous link and starts a new seven-day period.

Successful password setup signs the learner in and opens the reader. Once setup is complete, the admin can no longer issue a setup link for that account.

The login page displays the reader count whether self-service registration is open or closed. Creating a learner account increases the count immediately, including when an admin creates it. Issuing or replacing a setup link and completing password setup leave the count unchanged.

## Reader sessions

Each sign-in starts a session that expires 30 days later. Reading activity does not extend it. Sessions on different devices expire independently, and signing out ends only the current session.

If Alice opens Bo’s password setup link while signed in, the setup page identifies the current and intended learner and asks Alice to sign out before Bo continues. Opening the link preserves Alice’s session and leaves the link usable. After Alice signs out, Bo can finish setup using that link and enter the reader as Bo.

### Release checks

- Exercise a protected story read and bookmark write with missing, expired, and logged-out sessions. Each returns a JSON 401, the bookmark stays unchanged, and the reader UI opens the login page.
- Verify every signed-out API operation has a limit. Exceed its configured allowance, verify the 429 response and retry interval, then verify requests succeed again after the interval with otherwise valid input.
- Exhaust the reader-count allowance from one client IP. Verify that IP can still submit a login and a second IP can still read the count.
- Submit logout with an expired session cookie while within the logout allowance. Verify the response clears the cookie.

- Bo saves paragraph 8. His session expires before the save for paragraph 9 succeeds. The reader explains that his session expired and takes him to sign-in. When Bo signs back in, the same story opens at paragraph 8. If Alice signs in instead, she enters her own reader and her bookmark is unaffected by Bo’s interrupted save.
- Upgrade an installation while Bo has twelve days left on a valid session. His existing browser session still opens his reader after the upgrade and expires at its original deadline.

## Service responsibilities

Each installation configures one public reader origin. Setup links use that origin so they open at the learner-facing address even when created in the private admin center. The backend uses the same origin to check the origin of browser requests that change data.

The public proxy terminates HTTPS for hosted installations. The backend marks hosted reader session cookies `Secure`. Local development supports sign-in over HTTP at `localhost` without certificates.

- The reader web container serves the UI and forwards same-origin API requests. It has no PostgreSQL credentials.
- The Fastify API owns learner accounts, sessions, and authorization. For personal data, it takes the learner identity from the validated session and performs the operation within a learner-scoped database transaction.
- The API uses one restricted runtime database login. Account and session access is confined to authentication and account management. Personal reader operations run under the learner role, with PostgreSQL row policies enforcing account isolation.
- Each reader feature handler receives only the operations it needs, already bound to the signed-in learner. For example, the bookmark handler can read and save a position for a story. Its interface exposes neither a learner selector nor a database connection.
- A migration job and the API run from the same TypeScript image. Only the job receives the privileged setup credential and can change the schema. Admin startup delegates schema initialization to the job.
- The private admin service owns catalog management and jobs.
- The private admin service verifies the admin session before requesting learner creation or setup-link replacement through a private backend interface. The backend owns username reservation, learner initialization, and setup-link issuance and invalidation.

## Migration behavior

The migration job supports fresh installations and the existing upgrade path through schema version 9. Subsequent schema changes use ordered SQL migration files. Concurrent jobs run one at a time. After waiting, each job reads the recorded version again and applies only pending migrations.

The job recognizes existing installations from the highest recorded version in `dudian_schema_versions`. At version 9 it begins with the first pending migration. For earlier supported versions it first follows the existing upgrade path to 9. Both paths run automatically.

If the recorded version exceeds the highest version the backend supports, the job reports both versions and exits before making changes. The API and admin stay stopped until an operator runs a compatible release.

Each new migration commits its changes and its version record together. If migration 10 succeeds and migration 11 fails, the database remains at version 10. Migration 11’s changes roll back. The API and admin wait for a successful migration job before starting. After the cause is fixed, the next run retries migration 11.

## Release rehearsals

Release sign-off requires all four rehearsals. Exercise learner actions through the public reader and administrator actions through the private admin center.

- **Fresh installation.** Start with an empty database. After migrations succeed, register a learner, open a story, save a bookmark, and reopen the story at the saved paragraph.
- **Version-9 upgrade.** Before upgrading, sign in as Alice and Bo in separate browsers and save different paragraphs in the same story. After upgrading, reopen the story in both existing sessions and verify each learner resumes at their own paragraph. Move Bo’s bookmark and reopen the story as Alice to verify hers is unchanged.

- **Closed registration.** Open the signup form, close registration in admin Settings, and submit the form. Verify the reader explains that signup is closed. From Users, create an account with that same username and replace its setup link. Verify the old link cannot set a password, the replacement signs the learner in after setup, and the admin session remains valid.
- **Migration recovery.** On a disposable database, interrupt a pending migration after its first database change. Verify the partial change rolled back, the recorded version is still the last successful one, and the API and admin stayed stopped. Resolve the failure and retry. Verify the pending migration succeeds and both services start.

The migration job runs ordered SQL files with the existing PostgreSQL client. The private admin service authenticates its requests to the backend's account-management interface with a provisioned service credential. The reader exposes `GET /api/registration`, `POST /api/setup-info`, and `POST /api/setup` for registration status, setup-link inspection, and password setup respectively.

The backend applies fixed one-minute windows per client IP and operation. Session, registration status, and reader-count reads each allow 120 requests per window. Login and setup-link inspection each allow 20, signup and password setup each allow 10, and logout allows 60.
