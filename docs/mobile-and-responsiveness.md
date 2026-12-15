# Mobile layouts and responsiveness

These design decisions cover the learner-facing reader, including its dashboard, Library, Dictionary, Progression, profile and reading screens. Faster interactions apply to desktop and mobile. The Admin Center stays local and unchanged. Full offline sessions are outside this scope.

## Phone layouts

Use dedicated phone CSS and share content, actions and business logic across layouts. Choose layout according to available space and handle hover capability separately. Check portrait phones, short landscape screens and tablets.

Keep Home, Library, Dictionary and Progression in a persistent bottom bar on phones and account access at the top right. Inside the reader, keep its existing dock in place of the bar. Preserve desktop navigation.

| Screen | Phone layout |
| --- | --- |
| Home | Lead with continuing the current reading, then recommendations and compact statistics. |
| Library | Show two columns of covers and open filters in a bottom sheet. |
| Dictionary | Keep search and filters accessible. Show Hanzi, pinyin and a knowledge indicator. Tap once to open the full entry. |
| Progression | Stack levels vertically with expandable details. |
| Profile | Stack sections with expandable details. |

Keep essentials visible. Reserve hover for supplementary previews and offer explicit controls for details on touch devices. Keep primary actions one tap away without requiring a long press.

Use compact phone headers, generous touch targets and safe-area spacing. Avoid horizontal page overflow. Give tablets more room for grids and details. Keep Dudian's typography, illustrations and colours. Use brief press feedback and subtle transitions, respect reduced motion and skip repeated entrance animations on cached pages.

Preserve scroll position, search, filters, selected levels, expanded sections and loaded results when returning during a visit. Tapping the active tab returns to the top. Show cached content with local changes immediately and refresh quietly. Reserve skeletons for missing content.

## Repeat visits and reading

Cache unchanged artwork across browser restarts and refresh it when replaced. Prioritize visible covers, then nearby ones. Reuse page results and opened stories in memory during a visit and refresh stale data in the background. Separate preloading from starting a reading so fetching content alone cannot select a learner's story version or record activity.

Preload upcoming comprehension checks and selectively warm the current reading. Follow [ADR 0022](adr/0022-give-immediate-feedback-before-saving-progress.md) for answer feedback and background saves. Show a discreet indicator when confirmation takes unusually long.

Keep pending actions in browser storage across restarts, scoped to the learner and activity. Retry only under the matching account and warn after repeated failures. Open the summary immediately with available results and wait for confirmation before displaying earned rewards or permanent progression changes.

## Performance targets

Measure a baseline before implementation. Measure from input to visible feedback, separately from background saves. Compare phones, tablets and desktops. Track cold loads separately from cached navigation.

| Interaction | Initial target |
| --- | --- |
| Button press or ordinary answer feedback | Under 100 ms |
| Switch to a cached tab | Under 100 ms |
| Open a cached chapter or continue to a loaded chapter | Under 150 ms |
| Revisit Library with unchanged covers still cached | Zero redundant cover downloads |

## Reviewing performance in Sentry

Start with manual review. Leave performance notifications off. Existing error and availability alerts stay unchanged. Consider a notification later only for a sustained cluster of slow interactions in a short period.

For each action, compare the representative sample's count, median, P95 and share within budget across releases. Match device category and cache state before comparing. Inspect slow traces to choose an optimization, then repeat the comparison after the patch. Flag sparse samples before drawing conclusions.

Measure each eligible interaction locally. Sample 10% at random across all durations for the baseline. Separately send rate-limited examples over budget, prioritizing those over three times the target. Avoid sending the same trace twice. Exclude extra slow examples from baseline statistics.

Record the action, target, elapsed time, release and cache outcome. Where available, include coarse device, screen, browser, OS and connection categories, item counts, main-thread blocking and pending save count. Connect reader and backend timings for relevant requests. Separate visible response time from background saves. Report measured stages and leave unexplained time unattributed.

Follow [ADR 0015](adr/0015-monitor-production-errors-outside-the-docker-host.md). Use approved technical fields only. Exclude learner identifiers, content, answers, searches, raw URLs, cookies, request bodies and SQL. Keep session recording off.

Proposed deployment settings are `SENTRY_PERFORMANCE_ENABLED=false`, `SENTRY_PERFORMANCE_SAMPLE_RATE=0.1` and `SENTRY_SLOW_INTERACTIONS_ENABLED=true`. The main switch gates both reporting paths. Check the available quota before enabling production reporting.

## Regression checks

Exercise repeat Library visits, cached tab switches, large mobile dictionaries, answers under network delay and chapter transitions with pending saves. Assert deterministic behaviours such as reuse of unchanged cached artwork and navigation while a save is delayed. Report timings until repeatable baselines support automated limits.

## Testing on a phone

Plan for `ALLOW_LAN_DEV=false` at the end of `.env.example`. Opting in during local development should let a phone use the reader through the computer's private LAN address. Require the browser origin to match the requested reader address. Preserve production restrictions, rate limits and admin access controls.
