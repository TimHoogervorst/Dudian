# Monitor production errors outside the Docker host

Use Sentry Cloud's free Developer plan at launch so a solo maintainer can inspect failures and receive email alerts even when the Docker host is down. Track browser errors, server errors, failed background jobs, and public reader availability, and distinguish reader, backend, and admin failures so the maintainer can prioritize problems affecting learners. Self-hosted GlitchTip remains an option if operating the tracker privately becomes a priority.

Each installation opts into error reporting by supplying its own project DSNs in the Docker deployment environment. Leave each destination empty by default so operators can enable reader, backend, and admin reporting independently.

Email the maintainer when a learner-facing issue first appears or returns after resolution, when the public reader loses availability, and when a backup fails. Check availability from outside the Docker host through the reader, API, and database. A reachable reader intentionally closed for catalog preparation is healthy. Keep other admin and background failures available in the dashboard.

Limit reports to technical diagnostics such as scrubbed error messages, stack traces, release identifiers, services, and affected workflows. Remove learner text, email addresses, cookies, request bodies, URL queries, and fragments before transmission.

Verify portability with the same Docker images by sending browser and server exceptions to a temporary GlitchTip instance. Keep destinations in runtime configuration.
