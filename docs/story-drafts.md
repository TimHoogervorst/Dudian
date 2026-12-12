# Story drafts and review

These design decisions describe the planned changes to the [admin center](admin-center.md). [ADR 0021](adr/0021-separate-story-generation-from-publication.md) defines version history and publication.

## Stories and versions

List each story once in Stories. Filter by All, Published or Unpublished. A live story with pending edits still counts as Published. Put the version selector in the editor and open the draft for a never-published story.

Each existing story starts as published version 1. Leave it available without running a migration-time review. To bring an existing story through the new checks, an administrator can use **Review as draft** on the selected version.

1. Copy version 1 into a version 2 draft under the same story identity. Keep the published content intact.
2. Reuse a complete story plan. If the plan is missing or incomplete, have the AI reconstruct the missing parts from the selected story before verification. Save the editable plan with the draft and preserve it across retries.
3. Run the current checks on that draft. Keep findings and repairs there, even if a reviewer fails. Rerunning checks on the draft keeps version 2.
4. Publish explicitly when all checks pass, or leave version 1 live indefinitely. Discarding the draft also leaves version 1 live.

Apply the same workflow to later versions using the next available number. When a draft already exists, offer to open it. Require confirmation before replacing it with a fresh copy. Republishing an unchanged historical version remains a separate action that needs no new review.

## Planning

For new stories, create the plan during generation before writing the chapters. For existing stories, defer reconstruction until an administrator selects **Review as draft**. Migration and opening the editor incur no AI work.

Include the subject, level, difficulty, eligible names, learning targets and chapter intentions. Make the plan available to the administrator and use it to guide writing, review and targeted repairs.

| Reading type | Additional planning and review |
| --- | --- |
| Book | Setting, motivations, narrative progression and resolution, with stage and cast rules |
| Dialogue | Participants, relationships, conversational goal, speaking roles and topic progression |
| Scenario | Practical goal, documents, authors, facts and decisions that depend on reading the Chinese |

## Generation and review

Keep usable text in an editable draft even if some chapters, translations or questions are missing. If no usable text exists, report the failure in Jobs. When a check exhausts its repair attempts, retain successful work, leave a finding for the administrator and continue independent checks.

| Check | Initial generation | After an admin edit |
| --- | --- | --- |
| Structure | Repair automatically | Identify the problem |
| Vocabulary, dictionary senses, focus coverage, names and cast | Repair automatically | Suggest a correction |
| Coherence and subject adherence | Repair automatically | Suggest a correction |
| Paragraph translations | Repair automatically | Refresh translations invalidated by changed Chinese, preserving manual corrections |
| Question structure | Repair automatically | Repair automatically unless manually edited |
| Answer correctness, ambiguity and word practice | Repair automatically | Suggest a correction |
| Natural language quality | Suggest a correction | Suggest a correction |
| Artwork when enabled | Repair automatically | Flag affected artwork for review |

Allow three automatic repairs per affected item by default, with limits specific to individual checks where needed. After exhaustion, offer an explicit retry. Distinguish a reviewer outage from a content finding so the administrator knows whether to retry or edit.

## Editor

Keep Save separate from a single primary action in the editor header. Show a compact breakdown of check results on hover, keyboard focus or tap. Link to the same results in Checks so every problem is reachable without hovering.

| Draft state | Primary action | Result |
| --- | --- | --- |
| Checks outstanding or outdated | Review | Save pending edits first, then run outstanding checks together, reusing current passes |
| Review in progress | Reviewing… | Show progress and prevent duplicate runs |
| Content problems remain | View findings (3) | Open the unresolved findings and link to each affected location |
| Reviewer unavailable | Retry review | Retry incomplete checks |
| All applicable checks passed on the saved draft | Publish | Release this version only after an explicit click |

Saving runs inexpensive checks. Editing, saving and accepting suggestions never start a full AI review. After several edits, one Review action covers the changes. A successful review changes the action to Publish and stops there.

If Save fails, preserve the edits and stop before starting review. Once an editor changes the material behind a finding, offer Review again and keep the finding visible until verified.

Allow direct edits to question text, answer options, the answer key and supporting evidence. Support regenerating a single question. Regenerating questions, word practice or artwork from a published version first opens or creates a draft. Apply replacements there and invalidate affected checks.

Show all independent findings together in Checks and inline at the narrowest applicable location, including questions and passages. Include the reason, evidence and suggested replacement where possible. Let the administrator accept a suggestion, request another or edit directly. A correction awaits verification until the relevant check passes. Allow a single check to be rerun from Checks.

Expose the editable plan in a Plan tab. Plan changes invalidate affected checks without rewriting the story. A sentence edit can affect its vocabulary, paragraph translation, chapter questions, focus coverage, linked exercises and whole-story coherence. Keep unrelated passes. Ignore late results for changed inputs and prevent publication of unreviewed changes.

## Publication

Run checks automatically during generation. Every applicable verification check must pass before an administrator can publish a draft. A suggestion describes how to fix a problem and carries no permission to dismiss it. An unavailable reviewer leaves its check incomplete. Saving remains available throughout review.

Require artwork when generation is enabled. When disabled, omit that check. Keep cover changes in the draft until publication.

## Jobs, Checks and Activity

- Jobs tracks running work, failures and retries. Link each job to its draft when available.
- Checks explains publication readiness. Expand a check to inspect its instructions, attempts and failure reasons. Generation and review instructions are read-only.
- Activity shows feedback across versions with version labels and a filter. Open a reported passage in the version the learner saw, even when the current version has changed.

## Removing material

Discard draft removes unpublished work. Archive withdraws a published story from new selections and preserves its history, artwork and existing sessions. Restore returns it to availability. Only a story that has never been published can be permanently deleted.

Block archiving the last available published story at any exact half-level from 0.5 through 6.0 required by [catalog readiness](adr/0011-require-a-ready-story-catalog-to-open-the-reader.md). The archive dialog names the level and explains how to proceed. For example, “Publish another story at level 2.5 before archiving this one.” A draft does not qualify.
