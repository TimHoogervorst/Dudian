# Story drafts and review

These design decisions describe the [admin center](admin-center.md). [ADR 0021](adr/0021-separate-story-generation-from-publication.md) defines version history and publication.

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
| Paragraph translations | Repair automatically | Flag stale translations for an explicit fix |
| Question structure | Repair automatically | Identify the affected question |
| Answer correctness, ambiguity and word practice | Repair automatically | Suggest a correction |
| Natural language quality | Suggest a correction | Suggest a correction |
| Artwork when enabled | Repair automatically | Flag affected artwork for review |

Distinguish a reviewer outage from a content finding so the administrator knows whether to retry or edit. During generation, combine editorial repairs for each chapter. If no comprehension questions were generated, use **Regenerate questions** in that chapter.

## Editor

Keep Save separate from a single primary action in the editor header. Show a compact breakdown of check results on hover, keyboard focus or tap. Link to the same results in Checks so every problem is reachable without hovering.

| Draft state | Primary action | Result |
| --- | --- | --- |
| Checks outstanding or outdated | Review | Save pending edits first, then run changed or incomplete checks, reusing current results |
| Review in progress | Reviewing… | Show progress and prevent duplicate runs |
| Structural problems remain | 3 critical | Open the critical findings and link to each affected location |
| Failed AI check or reviewer unavailable | Retry review | Run all outstanding AI checks and reuse passes |
| All checks current and passed, with optional warnings | Publish | Release this version only after an explicit click |

Saving runs inexpensive checks. Editing, saving and accepting suggestions never start a full AI review. After several edits, one Review action covers the changes. A successful review changes the action to Publish and stops there.

**Review** and **Verify chapter** reuse completed AI checks when their inputs and instructions are unchanged. This includes passes with warnings and unresolved failures. Unchanged failures still block publication. Run checks with changed inputs, missing results or unavailable reviewers. When two checks reported the same critical issue, recheck both if the issue was affected. Show the finding once and label the other check with its source.

**Retry review** explicitly includes unresolved AI failures even when the input is unchanged. Review and Retry create one job with a child job for each selected AI check. The children share the configured concurrency limit. A clean check saves its result immediately. Reports wait for the shared editorial decision. A technical failure leaves completed results available for the next retry. Expand the review in Jobs to inspect individual checks.

Contents marks a draft chapter green with a check mark when its language and answer checks have passed and it has no outstanding chapter blockers. Warnings are optional. A relevant unsaved edit removes the mark. Word practice and story-wide readiness remain separate.

An English translation edit normally affects just the chapter language check. A Chinese passage edit can also affect answers, continuity and practice cards that cite the passage. Show how many AI checks ran and how many were reused. Use **Run again** on an individual check for a fresh opinion even when nothing changed.

If Save fails, preserve the edits and stop before starting review. Once an editor changes the material behind a finding, offer Review again and keep the finding visible until verified.

Allow direct edits to question text, answer options, the answer key and supporting evidence. Support regenerating a single question. Regenerating questions, word practice or artwork from a published version first opens or creates a draft. Apply replacements there and invalidate affected checks.

Show critical findings together in Checks and inline at the narrowest applicable location, including questions and passages. Include the reason, evidence and suggested replacement where possible. Let the administrator accept a suggestion, request another or edit directly. A correction awaits verification until the relevant check passes. Allow a single check to be rerun from Checks.

**Request changes** groups current findings and unresolved reader comments for the selected paragraphs. Expand the comment count to see what the reviewer will receive. When comments are present, extra instructions are optional. The reviewer reconciles overlapping feedback in one proposal and limits changes to the selection. For a wrong dictionary meaning, it can propose a different sense for that occurrence while preserving the Chinese. Accept stages the proposal for Save. Included AI findings on changed paragraphs immediately move to **Resolved** with **Awaiting verification**, even for a dictionary correction that leaves the Chinese intact. Save persists these decisions alongside the edit. Review must confirm the fix before publication and reopens any remaining issue. Reader feedback still requires an explicit resolution.

Expose the editable plan in a Plan tab. Plan changes invalidate affected checks without rewriting the story. A sentence edit can affect its vocabulary, paragraph translation, chapter questions, focus coverage, linked exercises and whole-story coherence. Keep unrelated passes. Ignore late results for changed inputs and prevent publication of unreviewed changes.

## Chapter checks and word practice

**Verify chapter** saves edits and checks the selected chapter’s vocabulary, dictionary meanings, translations, language, local coherence, focus and comprehension questions. Show the questions at the end of the chapter with findings beside each question. Allow verification and regeneration of one question or the set. Reuse current results during full review. Cross-chapter continuity, subject adherence and overall learning targets still require story-wide review.

Show word practice rounds as separate entries between chapters in Contents. Give each round its own checks, findings and regeneration controls. Keep the link from each card to its source passage, which may be in an earlier chapter. Select eligible words deterministically from the text encountered so far, taking current focus into account. Allow manual replacement or automatic reselection of a single word. Reserve AI review for contextual meaning and ambiguity.

### Findings and exceptions

Specialists assess publication readiness. An editorial reviewer receives the reports together with relevant story context, merges duplicate evidence, dismisses false positives and classifies the remaining findings. Skip this call when there are no reports to assess. An incomplete decision leaves the review unavailable and blocks publication. Local structural checks keep their own authority.

| Severity | Standard | Effect |
| --- | --- | --- |
| Critical | Demonstrable learner harm, serious comprehension problems or an unfair exercise. Examples include teaching a wrong meaning or offering two correct answers. | Blocks publication and goes to Fix. The editor shows the impact and smallest correction. |
| Warning | A valid but less precise meaning, awkward wording or a slight level mismatch. Use this level when uncertain. | Collapsed by default. Publication can proceed. |

Omit pure style preferences during verification. **Improve writing** requests one optional editing pass for the chapter, including relevant warnings, and rechecks the affected material. It can run on a clean chapter. **Undo fix** also covers this action.

Existing drafts use the new policy on their next review. Published versions and story exceptions remain intact.

**Ignore** immediately records one story-wide editorial exception without a scope picker. Apply it to matching findings in all chapters and future versions until revoked. Include applicable exceptions in reviewer and correction instructions. For example, allowing 船 above the intended vocabulary level still permits a finding about its meaning. Other stories remain unaffected.

Show critical findings by default. During a fix, show progress through Fixing and Rechecking. Resolve a finding only when successful verification confirms the problem is gone. Reopen recurring issues with their correction history intact. The Critical, Warnings, Resolved and Ignored filters in Checks reveal finding history and let an administrator revoke an exception.

### Coordinated corrections

**Verify** checks the saved material without rewriting it. **Fix** authorizes changes directly to the draft with **Undo fix** for the most recent correction while the text and plan remain unchanged. **Request changes** remains available for a proposal the administrator can inspect before accepting.

1. Finish all applicable chapter checks against the same draft before correcting anything. Refresh outdated results first. If a required reviewer is unavailable, preserve the draft and retry verification before attempting a fix.
2. Send one editor the combined critical findings, evidence, current chapter, story plan, relevant surrounding context, vocabulary constraints and exceptions. Coordinate changes to the Chinese, translations, meanings and comprehension questions in one pass. For **Fix paragraph**, restrict changes to that paragraph.
3. Give each previous finding an identifier. Collect the editor's change summary and ask the reviewer to explicitly identify resolved issues while checking for new problems. A missing response leaves the old issue open.
4. Keep the previous verified content if a correction introduces a new critical issue. Extra warnings never count as a regression.
5. During generation and each manual Fix, allow up to three coordinated passes per chapter. Stop when clear, when the critical count stops falling or when a regression occurs.

**Fix all critical** addresses story-wide coherence first. Use the updated story for chapter corrections, refresh affected practice material and finish with a full review. Publication remains an explicit administrator action.

## Publication

Run checks automatically during generation. Publication requires all applicable checks to finish with no outstanding blocking findings. An administrator may accept an editorial judgment, including a disputed interpretation of an answer. Missing translations, missing answer keys, invalid question structure, broken dictionary references and unavailable reviewers always block publication. Saving remains available throughout review.

Require artwork when generation is enabled. When disabled, omit that check. Keep cover changes in the draft until publication.

## Jobs, Checks and Activity

- Jobs tracks running work, failures and retries. Link each job to its draft when available.
- Checks explains publication readiness. Expand a check to inspect its instructions, attempts and failure reasons. Generation and review instructions are read-only.
- Activity shows feedback across versions with version labels and a filter. Open a reported passage in the version the learner saw, even when the current version has changed.

## Removing material

Discard draft removes unpublished work. Archive withdraws a published story from new selections and preserves its history, artwork and existing sessions. Restore returns it to availability. Only a story that has never been published can be permanently deleted.

Block archiving the last available published story at any exact half-level from 0.5 through 6.0 required by [catalog readiness](adr/0011-require-a-ready-story-catalog-to-open-the-reader.md). The archive dialog names the level and explains how to proceed. For example, “Publish another story at level 2.5 before archiving this one.” A draft does not qualify.
