# Production error monitoring

Every installation starts with reporting disabled. To enable it, create projects called Reader, Backend and Admin in your tracker. Copy each project's client DSN into the deployment's `.env`. These addresses accept error events. Browser users can inspect the Reader and Admin DSNs, so use public client DSNs only.

```dotenv
SENTRY_READER_DSN=
SENTRY_BACKEND_DSN=
SENTRY_ADMIN_DSN=
SENTRY_RELEASE=
```

Set `SENTRY_RELEASE` to the deployed Git revision or release tag. Leave a project's DSN empty to disable it independently. Reader and Admin DSNs need to be reachable from both the respective container and its users' browsers. Use HTTPS for HTTPS installations. If your reverse proxy sets a Content Security Policy, allow the tracker's origin in `connect-src`.

Build the integration on first deployment with `docker compose up -d --build`. Apply subsequent DSN changes with `docker compose up -d`. For native development with monitoring enabled, run `npm ci` and `node scripts/build-monitoring.mjs` before serving the browser pages.

## What goes where

| Project | Events |
|---|---|
| Reader | Reader JavaScript errors and public proxy failures |
| Backend | API and session failures, with admin operations tagged separately |
| Admin | Admin browser and server errors, story generation failures, and backup failures |

Events include the release, error class, a fixed diagnostic message, application source paths and line numbers, and the tags `service`, `impact`, and `workflow`. Free-form exception messages can contain private inputs, so use the source location and local logs for further diagnosis. The SDKs omit user details, URL parameters and fragments, request bodies, and breadcrumbs. Session replay and performance tracing are disabled.

## Email and uptime

In the tracker, enable email for new or regressed issues with `impact:reader` in Reader and Backend. In Admin, route backup failures with `workflow:backup` to email. Inspect generation failures and repeat counts in the issues dashboard. Alert rules belong to each operator's tracker account.

Create one external uptime monitor for an HTTP **GET** to `https://<reader-host>/api/catalog-readiness`. Require HTTP 200. This request traverses the public proxy and queries PostgreSQL. Both values of the JSON `ready` field indicate a successful check. A closed catalog is expected during setup.

## Changing trackers

Replace the DSNs, recreate the containers, and check a test event in the destination. Browser and Node exceptions have been verified against a local GlitchTip 6 instance. Recreate email rules and the uptime monitor in the new tracker. Existing event history stays with the previous provider.
