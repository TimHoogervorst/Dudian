# Private admin center and shared story generation

**Status** — Implemented

## Purpose

Give the administrator enough evidence to decide which story to add next. The public reader serves the shared story catalog and records personal reading and practice progress. The private admin center shows learning trends across the platform, identifies gaps in the catalog, and lets the administrator generate a story to fill one.

## Deployment and access

- Ship a second app in this repository, with its own frontend, server entry point, and Docker service. Both services use the existing PostgreSQL database and can share domain code.
- Expose the reader over the public HTTPS route. Bind the admin service to host loopback and reach it remotely through an SSH tunnel. Both admin pages and admin API operations belong to the private service.
- Require a separate login after opening the tunnel. Provision one administrator through deployment configuration, with the credential supplied outside version control. Learner registration and reader sessions grant access only to the reader.
- Move the story-generation action and its API off the reader. Admin publishes complete paragraph translations. The reader uses stored chapters for milestone tests. See [ADR 0009](adr/0009-serve-shared-learning-content-read-only.md).

## Admin pages

Use the reader’s logo, masthead, icons, typography, and paper-and-red color palette. Keep Overview, Users, Characters, and Stories in the top navigation on desktop and mobile. Settings and sign-out sit in the account menu.

| Page | What the administrator can see or do |
| --- | --- |
| Overview | See registered accounts, learners active in the last 30 days, average learning progress, and a chart of the observed HSK level distribution. The charts default to active learners and offer an all-learners view. Group learners by the HSK milestone they are working toward, with a separate group for those who passed the final supported level. |
| Users | Browse a username directory. Learning scores, HSK levels, and reading histories appear only in aggregate insights. Email and account-management actions are future work. |
| Characters | Browse and search using the reader dictionary’s interaction pattern. Open a character to see its average recorded reading strength across all learners and the number with a score out of the total. An unscored learner contributes to the total population only. If nobody has a score, show “No recorded scores.” |
| Stories | Browse published readings, inspect chapter questions and their answer keys, regenerate questions or word practice for a whole story, or delete a story from the shared catalog. |
| Generate | Inspect verified character focus coverage by HSK band and Easy, Medium, or Hard difficulty. Show which characters have multiple practice stories, which have none, and where active learners still need a suitable unfinished story. Open manual generation from a ranked suggestion or choose a custom focus. |
| Jobs | Browse generation history newest first, page through older entries and expand a batch or job to inspect its progress. |

Use existing learner records to calculate aggregate insights. The user directory needs no duplicate learning profile. Label each metric with its population so an all-learner character average and a 30-day recommendation count can be interpreted together.

## Story editor (agreed design, pending implementation)

Open a catalog story in the Reader layout with editable Chinese text. Hide the dictionary and support native Chinese input and paste. Keep edits across Introduction, chapter, and Activity navigation. Cancel or leaving the story discards unsaved edits.

Allow edits to the story title, teaser, chapter titles, Chinese text, and paragraph translations within the existing structure. Preserve Dialogue messages and Scenario documents as editing surfaces. The first version keeps the existing chapter, paragraph, and message order and membership.

Highlight reported passages in yellow. Selecting a highlight opens its comment. Preserve the original quotation in Activity if an edit removes the selected occurrence. Resolving feedback is an explicit admin action.

Place Activity after the last chapter in admin navigation. Show reading statistics, ratings, and all story feedback there. Link comments to their passage when it can still be located. Stage resolutions made in the editor until Save succeeds, including when a resolution is the only edit.

Request changes for a selected sentence or passage using admin instructions or the reader’s feedback. Launch a generation job with the surrounding chapter and story constraints. Show its current step beside the passage and allow editing elsewhere. On completion, compare the proposal against the current wording. Accept adds the Chinese replacement and the affected paragraph translations to the draft. A job that finishes after the admin leaves cannot publish its proposal.

Place the existing Regenerate artwork action on the Introduction. Show job progress beside the cover. The artwork job publishes the replacement light and dark pair when ready, independently of text edits.

Save shows progress and publishes the edits together after validation. Refresh English for paragraphs whose Chinese changed after their last translation. Preserve an accepted translation or an English correction made after the last Chinese edit. Verify affected dictionary lookups and chapter focus evidence. Show failures at their location, keep the draft, and leave corrections to the admin. A focus-only edit can use existing eligible chapter-word evidence. For chapters with changed Chinese, show the questions and answers for the admin to keep or revise before publication.

When an edit changes a sentence used in word practice, show the affected item with the revised sentence for the admin to keep or revise before publication.

## Story reading statistics (agreed design)

For each story, report guest and signed-in activity separately. Count each signed-in learner once per milestone for that story. Count guest milestones as described in [ADR 0018](adr/0018-count-guest-story-milestones-by-ip.md).

Opening the introduction or any chapter counts as an open. Entering any chapter counts as a start, including when a reader follows a link directly to that chapter. A first submitted comprehension answer counts as question participation regardless of correctness.

For guests, count the explicit **Finish story** action. For signed-in learners, use the reader's existing completion rules. For each population, divide finishes by starts to get the finish rate.

Start measuring the reading funnel when chapter-entry tracking goes live. Display the measurement start date and count finishes among the readers whose starts were measured. In story details, show **Started, unfinished** for each population by subtracting finishes from measured starts, regardless of how long ago reading began. Show **No starts yet** for an empty denominator. Ratings are lifetime totals and include existing votes.

Display aggregate story statistics exclusively in the private admin center. Combine guest and signed-in votes for each story's headline thumbs-up and thumbs-down totals. Readers can submit their own ratings. Using aggregate ratings for reader recommendations or filtering the catalog by negative feedback is future work.

Show chapter count, thumbs-up and thumbs-down totals, written feedback count, and both populations' finish rates with sample sizes on each Stories row. Open the story for the full reading breakdown. Put maintenance actions in a three-dot menu. Offer newest first, most liked by thumbs-up count, most feedback, and a filter for stories with open feedback. The feedback count opens that story's reports in the Inbox.

Guests can rate a story after finishing it. Keep one current vote per guest IP address per story, replacing the earlier choice when it changes. Keep one current vote per signed-in account per story. Show both populations' vote totals separately in story details.

## Admin Inbox (agreed design)

Replace Requests with **Inbox**. Open it on the **Open** filter, newest first. The **Resolved** filter retrieves closed items. Show the total number of open items in parentheses beside Inbox throughout admin navigation, including when a type filter is active. At zero, show **Inbox**.

Show story requests and written submissions together, with the type and a short preview on each row. Reading an item leaves its state unchanged. **Complete** and **Cancel** each resolve a story request and preserve its existing learner-facing outcome. **Resolve** closes a written submission.

**Reopen** returns a resolved written submission to Open and increments the navigation count. Completed and cancelled story requests retain their final outcome.

## How suggestions work

1. Include learners who read or practiced within the last 30 days. Registration or sign-in alone does not qualify.
2. Identify characters each active learner needs to review and unseen characters appropriate for that learner’s next learning goals. Associate each candidate with a target HSK band and a story difficulty. The HSK band describes accessible vocabulary. Difficulty describes the reading task.
3. Check coverage per learner. A learner has coverage when at least one unfinished catalog story explicitly practices the character at a suitable difficulty with accessible surrounding vocabulary. An incidental appearance contributes no coverage.
4. Rank suggestions by the number of distinct active learners who need the character and lack coverage. Count each learner once per suggestion. Show the review and first-encounter counts separately.

For example, nine active learners might need an HSK 1 Easy story focused on 火. If six need review and three are ready to encounter it for the first time, show both counts. An advanced story focused on 火 does not fill their gap. A suitable story already finished by five of them can still provide coverage for the other four.

## Manual generation and publication

The builder preselects a set of character cards. One chapter starts with two cards on Easy, three on Medium, or six on Hard. Each extra chapter adds two slots up to twelve. Each slot can be rerolled independently, and the administrator can deselect cards to request a smaller focus, including a single character.

Fill slots from ranked suggestions for the selected audience and difficulty first. When those run out, use unmet need across the audience’s other difficulties, then curriculum characters with the least catalog coverage. Publication credits the verified focus of the finished story.

1. Present the highest-ranked suggestion and alternatives. Let the administrator select any suggestion or enter a character and difficulty. Show the target HSK band, expected audience, and existing coverage before generation. Custom generation remains available when the ranking is empty.
2. Show example words and count required companion characters within the focus budget. Assign the targets and their companions to chapters.
3. Verify every assigned character in eligible chapter words. Repair missing focus or unplanned introductions. Each chapter may contain one general dictionary gloss.
4. Publish automatically after successful validation. Show requested and verified focus in the result. Failed jobs retain their draft for repair and resume.
5. Use published chapter evidence for subsequent coverage rankings. See [chapter verification](catalog-chapter-verification.md).

## Story batches and generation jobs

When both level handles coincide, keep the single-story subject and editable focus cards. With different endpoints, request one story per tenth including both endpoints. Share reading type, difficulty and length across the batch. Draw a subject eligible for each level and avoid repeats where possible. Draw focus characters from each level’s eligible pool, giving more weight to learner need and low catalog coverage.

The focus slider sets an upper bound including required companion characters. Its maximum follows the existing difficulty and length budget. Aim to fill the chosen count. Zero requests reinforcement using familiar vocabulary with no planned introductions.

If fewer characters fit at a level, show the actual and requested counts in its job details, for example **3 of 4 focus characters**. If a positive request cannot fit even one at any selected level, identify each affected level before queuing any jobs.

Label the batch action with its story count. One click queues the stories with their subjects and focus selections already saved. Run them under the existing concurrency setting. Replace Recent generation with a link to the submitted job or batch. Keep the generation actions on the story page and link each submission to Jobs.

A deliberate batch submission requests a new story at every selected level, including levels with existing stories. Double-clicks and network retries of the same submission return the original batch. The startup action continues to fill missing levels.

Group batch jobs by level under a summary of their outcomes. A job timeline retains completed steps, shows the current step and exposes chapter progress and errors where available. Retry continues the same job from its latest saved checkpoint with its original selections and failed attempt visible. A new regeneration request creates a fresh job. Include startup catalog jobs and historical entries using the status each recorded.

Publication makes the story readable while artwork finishes. If artwork fails, show **Story published · artwork failed** with a story link and a retry action. **Regenerate Artwork** generates light artwork and then its dark companion. Keep the current pair visible until both replacements are ready, and reuse successful light artwork when retrying the dark step.

When regenerating questions or word practice, keep the current material available throughout the story until the replacement for every applicable chapter is ready. Save completed chapter work so a failed attempt can resume before publishing the replacement as a whole.

## Acceptance checks

- A signed-in learner can read and practice through the public service. The public service offers no route to generate a catalog story or retrieve admin insights. An admin request through the tunnel still requires admin authentication.
- A learner who only registers appears in the directory and registered count. A learner who practices within the window also appears in the active count. Neither has a personal learning dashboard in the admin center.
- A character with recorded scores of 2 and 6 among five learners shows an average of 4 and a denominator of 2 scored out of 5. An empty population shows an empty state.
- The distribution counts each learner in the selected population once. A learner awaiting the HSK 1 milestone stays in the “Working toward HSK 1” group until passing.
- Given nine uncovered learners for one suggestion and four for another, the first ranks higher. Adding a suitable unfinished story changes the recommendation according to its verified focus.
- The administrator can accept, switch, or override a suggestion. Successful generation makes the story available to readers. Relaxed catalog validation leaves milestone-test validation intact.

## First-release selection rules

- Count reading intervals, position advances, vocabulary actions, completions, graded reviews, automatic score changes, and answered milestone questions within the rolling 30-day window.
- Average the reader’s milestone-capped HSK progress across the selected population. A character’s mean uses its recorded character scores across all accounts.
- Hidden and finished stories cannot cover that learner. Require matching difficulty and an accessible vocabulary band. For older stories, use the highest known HSK band in the chapter text. Unclassified vocabulary or missing difficulty prevents automatic coverage credit.
- Use a learner’s saved difficulty preference where available. Otherwise split progress through their current HSK band into thirds for Easy, Medium, and Hard. For first encounters, start with the five reader starter characters, then consider the next twelve unseen characters in curriculum order for the current band. Weak characters and overdue non-perfect items are eligible for review.
- Break ranking ties by review count, HSK band, character, then difficulty. The administrator can override the audience, reading type, and chapter count.
- A selected character counts on its first appearance. An incidental character above the familiar range also counts when it falls within the validation ceiling. The [story level spec](story-levels.md) defines the focus window, validation ceilings and published HSK labels.
- The private admin service manages artwork and the shared AI installation. Refresh-token rotation is coordinated between services. Jobs and catalog publication are persisted in PostgreSQL.

## Backups in Settings

A full backup preserves learner accounts, progress, the shared catalog with its generated covers, and ordinary Admin settings such as the registration policy. Exclude AI provider connection files and the saved artwork API key from the archive itself. After restoring, the operator reconnects the provider.

The default schedule runs daily at 06:00. Show the schedule's time zone and let the administrator edit it and add or remove daily run times. If Docker was offline for one or more scheduled runs, take one catch-up backup on startup and then resume the schedule. Show the last successful backup, the latest failure when applicable, and the next scheduled run.

Compose provides a writable backup volume by default and starts scheduling automatically. Native installations show “Backup location required” until a destination is configured. The administrator can pause and resume the schedule. If the destination becomes unavailable, report the failed run and preserve existing archives.

Provide a “Back up now” button. A successful manual run counts toward retention and leaves the next scheduled time in place. While a backup is running, show its status and prevent overlapping runs.

Keep the three most recent successful backups by default. The administrator can set the count to any positive integer. After a successful backup, remove the oldest archives until the count is within the limit. A failed run preserves all previous backups. A reduced limit takes effect at the next successful backup.

Compose mounts an operator-selected host directory at `/backups`. The operator can restore a selected archive into a fresh database while the Admin Center is offline. See the [backup and recovery instructions](backups.md) and [backup decision](adr/0013-back-up-the-reader-as-a-unit.md).

Restored learner accounts retain their passwords and progress. Invalidate all restored browser sessions and outstanding password setup links before serving requests. Learners sign in again, and the administrator can issue fresh setup links.

## Deferred work

Evaluate manual suggestions before adding a scheduler. A future nightly run would use the same ranking, refresh it after each publication, and stop when it reaches its configured maximum or no uncovered need remains. Account management and moving all AI work out of the reader are separate follow-ups.

See the [architecture decision](adr/0007-manage-the-catalog-from-a-private-admin-center.md) and [project glossary](../GLOSSARY.md).
