# Mobile layouts and responsiveness

These design decisions cover the learner-facing reader, including its dashboard, Library, Dictionary, Progression, profile and reading screens. Faster interactions apply to desktop and mobile. The Admin Center stays local and unchanged. Full offline sessions are outside this scope.

## Phone layouts

Use dedicated phone CSS and share content, actions and business logic across layouts. Choose layout according to available space and handle hover capability separately. Check portrait phones, short landscape screens and tablets.

Keep Home, Library, Dictionary, Progression and the profile menu in a persistent bottom bar on phones. Open Profile and Settings above the bar. Omit the phone masthead and automatic release notes. Inside a story, keep the reading dock and place feedback and passage selection below the content. Preserve desktop navigation.

Use one row for search, Filters and the Dictionary Practice action. Place reading type or reading strength, help and the live result count inside Filters. In the mobile footer, pair © Dudian with Give feedback and put project links on a second row.

| Screen | Phone layout |
| --- | --- |
| Home | Keep Start or Continue visible without scrolling on typical phones. Follow with compact weekly activity, progression and a horizontally scrollable row of recommendations. |
| Library | Show two columns with cover, title, difficulty, progress and locked or completed states. Keep direct access to reading. Put descriptions and vocabulary previews in the introduction. |
| Dictionary | Aim for three columns, adapting to width and longer words. Keep search and filters accessible and test a sticky toolbar on long lists. Show Hanzi, pinyin, strength colours, dots and the Perfect treatment. Tap once for the full entry, including English definitions and strength labels. |
| Progression | Connect round HSK buttons along a vertical path. Show the selected test beside its button and expand the next relevant milestone by default. Allow inspection of completed levels and locked prerequisites. Preserve scoring and progression rules. |
| Profile | Stack sections with expandable details. |

Keep essentials visible. Reserve hover for supplementary previews and offer explicit controls for details on touch devices. Keep primary actions one tap away without requiring a long press.

Use compact phone headers, generous touch targets and safe-area spacing. Avoid horizontal page overflow. Give tablets more room for grids and details. Keep Dudian's typography, illustrations and colours. Use brief press feedback and subtle transitions, respect reduced motion and skip repeated entrance animations on cached pages.

Preserve scroll position, search, filters, selected levels, expanded sections and loaded results when returning during a visit. Tapping the active tab returns to the top. Show cached content with local changes immediately and refresh quietly. Show a static layout on the first visit to an unprepared tab. Keep the previous view visible when opening a detail page until the new page has content. After 150 ms, show a thin loading line. Keep the phone tab labels stationary while the highlight slides between them.

Use shared bottom sheets for filters, sorting and short explanations. Give Dictionary entries and account settings full pages. Use compact confirmation dialogs, brief success messages and persistent, dismissible notices for synchronization problems. Keep spacing, animation, close controls and browser Back behaviour consistent. Avoid stacking overlays.

Retain paper textures, illustrations, typography, colour schemes, character artwork and growth symbols. Adjust their scale and prominence for smaller screens.

## Repeat visits and reading

Keep one rendered view each for Home, Library, Dictionary and Progression. After the first page loads, prepare missing tabs one at a time during idle periods. Skip this on connections reporting data saving or 3G and slower. Preparing a tab must leave the address, guides and reading activity untouched. Restore the same elements on return, recheck stale data in the background and rebuild only affected views. Clear views on account change, logout and progress reset.

Cache unchanged artwork across browser restarts and refresh it when replaced. Prioritize visible covers, then nearby ones. Reuse page results and opened stories in memory during a visit and refresh stale data in the background. Separate preloading from starting a reading so fetching content alone cannot select a learner's story version or record activity.

Preload upcoming comprehension checks and selectively warm the current reading. Follow [ADR 0022](adr/0022-give-immediate-feedback-before-saving-progress.md) for answer feedback and background saves. Show a discreet indicator when confirmation takes unusually long.

Keep pending actions in browser storage across restarts, scoped to the learner and activity. Retry only under the matching account and warn after repeated failures. Open the summary immediately with available results and wait for confirmation before displaying earned rewards or permanent progression changes.

## Performance targets

Measure a baseline before implementation. Measure from input to visible feedback, separately from background saves. Compare phones, tablets and desktops. Track cold loads separately from cached navigation.

| Interaction | Initial target |
| --- | --- |
| Button press or ordinary answer feedback | Under 100 ms |
| Prepare a retained tab or static placeholder | Under 5 ms of preparation and 32 ms to estimated paint |
| Build a tab from cached data | Under 100 ms |
| Open a cached chapter or continue to a loaded chapter | Under 150 ms |
| Revisit Library with unchanged covers still cached | Zero redundant cover downloads |

## Reviewing performance in Sentry

Start with manual review. Leave performance notifications off. Existing error and availability alerts stay unchanged. Consider a notification later only for a sustained cluster of slow interactions in a short period.

Compare the `retained` and `built` view tags separately. The `reader.skeleton` transaction measures placeholder setup. Use `prepare_ms` and `paint_delay_ms` to distinguish preparation from the wait for the next frame.

For each action, compare the representative sample's count, median, P95 and share within budget across releases. Match device category and cache state before comparing. Inspect slow traces to choose an optimization, then repeat the comparison after the patch. Flag sparse samples before drawing conclusions.

Measure each eligible interaction locally. Sample 10% at random across all durations for the baseline. Separately send rate-limited examples over budget, prioritizing those over three times the target. Avoid sending the same trace twice. Exclude extra slow examples from baseline statistics.

Record the action, target, elapsed time, release and cache outcome. Where available, include coarse device, screen, browser, OS and connection categories, item counts, main-thread blocking and pending save count. Connect reader and backend timings for relevant requests. Separate visible response time from background saves. Report measured stages and leave unexplained time unattributed.

Follow [ADR 0015](adr/0015-monitor-production-errors-outside-the-docker-host.md). Use approved technical fields only. Exclude learner identifiers, content, answers, searches, raw URLs, cookies, request bodies and SQL. Keep session recording off.

Deployment settings are `SENTRY_PERFORMANCE_ENABLED=false`, `SENTRY_PERFORMANCE_SAMPLE_RATE=0.1` and `SENTRY_SLOW_INTERACTIONS_ENABLED=true`. The main switch gates both reporting paths. Check the available quota before enabling production reporting.

## Regression checks

Exercise repeat Library visits, cached tab switches, large mobile dictionaries, answers under network delay and chapter transitions with pending saves. Assert deterministic behaviours such as reuse of unchanged cached artwork and navigation while a save is delayed. Report timings until repeatable baselines support automated limits.

## Testing on a phone

Set `ALLOW_LAN_DEV=true` in the local `.env` and recreate the development API service to let a phone use the reader through the computer's private LAN address. Require the browser origin to match the requested reader address. Preserve production restrictions, rate limits and admin access controls.

## Cache and synchronization behaviour

1. Keep ongoing readings on their original story version. Use the current publication for new readings. Refresh changed artwork and Dictionary data automatically.
2. Refresh progress in the background when the app returns to the foreground, with a cooldown. Reconcile conflicting answers against the first saved choice, including when a successful response returns a different choice.
3. Try to save before logout. If saving fails, offer Retry or Log out anyway. Clear personal page caches on logout and keep unsent actions isolated until the same account signs back in on this device.
4. Reject stale actions after a reset using a server-checked progress revision. Invalidate only affected activity, including actions queued on other devices.
5. Use the HTTP cache for versioned assets, bounded memory for visit data and IndexedDB for pending actions. Defer a service worker.
6. Prioritize visible content on startup, defer nonessential work and deduplicate requests. Navigation can cancel obsolete reads while saves continue. Measure cold and warm starts separately.
7. Sequence the work as follows. Release immediate feedback and reliable synchronization together.

| Phase | Deliverable | Verification |
| --- | --- | --- |
| 1 | LAN development option | Test reader writes from a phone and verify default restrictions. |
| 2 | Sentry instrumentation | Establish baselines and inspect outgoing fields. |
| 3 | Responsive navigation and touch controls | Check phone rotation, tablet touch, desktop hover and keyboard use. |
| 4 | Four main screens | Check long entries, locked content and large result sets. |
| 5 | Profile, settings and overlays | Check Back, dismissal and focus restoration. |
| 6 | Asset caching | Verify reuse, artwork replacement and theme switching. |
| 7 | Visit caches and navigation | Verify restored page state and account isolation. |
| 8 | Reader preloading and local feedback | Simulate slow requests and verify preloading leaves reading history unchanged. |
| 9 | Durable saves and reconciliation | Test retries, browser restarts, conflicting answers, logout and partial resets across devices. |
| 10 | Regression review | Compare matched performance samples and retest phone and desktop workflows. |
