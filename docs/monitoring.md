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

Events include the release, error class, a fixed diagnostic message, application source paths and line numbers, and the tags `service`, `impact`, and `workflow`. Free-form exception messages can contain private inputs, so use the source location and local logs for further diagnosis. The SDKs omit user details, URL parameters and fragments, request bodies, and breadcrumbs. Session replay and automatic performance instrumentation are disabled.

## Import and export

Search the Reader and Backend projects for the learner’s `reference` tag. The same reference follows recognition, conversion, preview, confirmation, and review CSV generation. A knowledge CSV export gets its own reference. Unexpected failures are grouped by stage, connector and reason. Context can include the container, file-size range, direct character and word counts, unmatched word count and estimate selection. A stable 10% sample of attempts records successful stage durations under that reference as the trace ID. Time spent reviewing the preview is excluded.

The Reader metric `knowledge_transfer.outcome` counts expected outcomes, including unsupported formats, missing Anki review history, oversized files and empty matches. Filter by stage, container, connector or reason. Counts require a tracker that supports Sentry metrics.

With Reader monitoring enabled, a learner can select **Share file for diagnosis** on a failed import. This sends a separate report with the same reference and the full file as an attachment under a generic filename. Attachment access, quota and retention follow the Sentry project settings. Files above the request budget are gzip-compressed before upload. The UI offers a retry if ingestion fails. The 128 MB import limit also applies to sharing, and Sentry’s smaller wire limit still applies after compression. [Sentry attachments](https://docs.sentry.io/platforms/javascript/enriching-events/attachments/)

## Email and uptime

In the tracker, enable email for new or regressed issues with `impact:reader` in Reader and Backend. In Admin, route backup failures with `workflow:backup` to email. Inspect generation failures and repeat counts in the issues dashboard. Alert rules belong to each operator's tracker account.

Create one external uptime monitor for an HTTP **GET** to `https://<reader-host>/api/catalog-readiness`. Require HTTP 200. This request traverses the public proxy and queries PostgreSQL. Both values of the JSON `ready` field indicate a successful check. A closed catalog is expected during setup.

## Reader performance

Set the Reader DSN and release as above. Enable reporting on the reader web service with these settings and recreate that service. The Admin Center has no performance reporting.

```dotenv
SENTRY_PERFORMANCE_ENABLED=true
SENTRY_PERFORMANCE_SAMPLE_RATE=0.1
SENTRY_SLOW_INTERACTIONS_ENABLED=true
```

In the Reader project, select transactions named `reader.*`. Filter to `sample:baseline` before comparing counts, median duration or P95 by release, action, device and cache state. Compare the same action and cache state across releases. Exclude `severity:unbudgeted` when estimating the fraction within budget. A small sample may give a misleading percentile.

Open a slow transaction to inspect its budget, rendered item count, pending actions, main-thread blocking and approximate delay to paint. API spans contain server and database milliseconds reported through Server-Timing when available. They represent requests observed during the interaction. They can overlap, and database time is part of server time. Inspect `reader.save` separately from `reader.answer`.

The browser sends at most one extra diagnostic example per action and severity per minute per open page. These carry `sample:diagnostic`. A sampled slow interaction stays in the baseline and is sent only once. No performance notification rules are installed. Set the main switch to false to stop both streams while retaining error monitoring.

For local verification, run `node scripts/build-monitoring.mjs` and then `node --experimental-strip-types scripts/test-mobile-reader.mjs` with a disposable PostgreSQL `TEST_DATABASE_URL` and Playwright installed. Optionally point `PLAYWRIGHT_MODULE` to a Playwright module URL and `CHROME_PATH` to a Chromium executable. The test receives reports on loopback.

## Changing trackers

Replace the DSNs, recreate the containers, and check a test event in the destination. Browser and Node exceptions have been verified against a local GlitchTip 6 instance. Recreate email rules and the uptime monitor in the new tracker. Existing event history stays with the previous provider.
