# My First Story and the beginner tutorial

The [five core stories](beginner-tutorial/core.md), [early extra stories](beginner-tutorial/early.md) and [18 extra stories for 0.2–0.4](beginner-tutorial/extra.md) are editorial copies. The [bundled JSON files](../data/tutorial/) supply the reader. Review changes in both places.

The existing `npm run db:migrate` provisioning step installs the stories and schema migration 0038. Run provisioning again after edits to the bundled collection. [Tutorial content](../src/tutorial-content.ts) links the Chinese text to dictionary senses. [Tutorial art](../public/tutorial-art.js) composes the chapter scenes and reusable picture choices.

## Learner outcome

The tutorial introduces absolute beginners to Chinese. Learners read their first illustrated story immediately, then practise the characters they encountered. By graduation they can choose a simple story to read independently.

## Entry and skipping

Only signed-in accounts participate. Guests keep their existing reading experience and have no tutorial state. Start automatically when a new learner confirms a [starting level](reading-placement.md) from 0.0 through 0.4 inclusive, regardless of placement method. Both “I’m a complete beginner” and “I’m starting from zero” enter immediately at 0.0. At 0.5 or higher, open the regular platform.

> **Read your first Chinese story**
>
> Meet Bāobāo in five short stories. Each day, you’ll read a story and practise the characters you met. Try to finish within two weeks to keep them fresh in your memory. Take the time you need. We’ll save your place.
>
> **Start My First Story** · **Skip tutorial**

Everyone who enters follows the same sequence from Day 1. Existing accounts bypass the tutorial at rollout and retain their scores. Eligibility is checked on entry, so an ordinary change in Progression cannot restart the tutorial.

In Settings → Reset progress, **All levels → Both** starts a fresh tutorial at Day 1, including for existing accounts. This is a new effect of a full reset. Partial resets, including HSK 1 → Both and All levels → Dictionary, do not trigger enrolment. No separate restart control is planned.

Offer **Skip tutorial** in the opening message and in Settings while the tutorial is active. Both routes require confirmation. Explain what the learner would miss and disclose any effect on scores before they confirm. Cancelling leaves their place unchanged.

> **Skip your introduction to Chinese?**
>
> These five short lessons help you read your first Chinese stories and practise the characters in them. If you’re new to Chinese, we recommend starting here.
>
> Skipping tells Dudian you already know basic Chinese. We’ll adjust your reading scores to bring you to HSK 0.5 if you’re below it.
>
> **Continue tutorial** · **Skip tutorial**

## Tutorial days and Progression

Complete the required activities in order. Each practice column represents one set. The counts below follow the draft manuscripts. Use the actual distinct characters introduced by the corresponding core stories, with each matching pair counting as one target.

| Day | Opening review | Core story | After reading |
| --- | --- | --- | --- |
| 1 | None | Hello, Bāobāo! | 5 new characters |
| 2 | All 5 from Day 1 | A new friend | 7 new characters |
| 3 | All 7 from Day 2 | Bāobāo is hungry | 8 new characters |
| 4 | All 8 from Day 3 | Where’s the cat? | 10 new characters |
| 5 | All 10 from Day 4 | A day out together | One final review of all 40 |

A day is complete when the learner finishes its core story and every assigned set. Accuracy affects reading strength. No minimum accuracy is required for completion.

Stories introduce every new character. Assigned practice reinforces characters already encountered in the current or earlier tutorial stories. For example, if the learner has seen 猫 and 狗 but has yet to read 大, introduce 大 in a later story before asking them to practise it. This restriction applies to tutorial assignments. Learners can still explore ordinary Practice independently.

During the tutorial, use the existing Progression view to show Days 1–5. Selecting a day reveals its steps and their completion status. Link each available step directly to the relevant story or practice set. Resume at the first unfinished step when the learner returns. Keep Library, Dictionary, Practice, Settings and other ordinary activities available throughout.

Show a completion modal after each day. Use the final one for graduation. Restore the regular HSK view when guidance ends. The tutorial has no dedicated achievement or badge.

### Local dates and resuming

Record the learner’s local calendar date when they start Day 1. For each later day, record its own start date when it becomes active for the learner. Keep this date unchanged across sessions and devices. Use the learner’s local calendar date, without a 24-hour timer.

For Days 1–4, advance when **both** the required activities are complete **and** the current local date is later than that day’s start date. Recheck on completion, on opening or resuming the tutorial and when the local date changes while it is open.

- If the learner finishes on the start date, show the celebration and extra reading. Keep the completed day visible until the next local date.
- If the date changes before completion, keep the same unfinished step. As soon as the last requirement is met, offer the next day immediately.
- Move forward one day at a time. A gap of several days never skips a story. Two weeks is a suggestion with no deadline, penalty or reset.
- Graduate immediately on completing the Day 5 review. There is no Day 6 wait.

Save progress against the account. Persist the tutorial status, current day and start date, completed steps, reading position, active practice session, submitted answers and final review result. A second device resumes at the next unfinished step or exercise. Reopening, retrying or submitting from two devices must not duplicate credit, advance twice or revive a completed or skipped tutorial.

## Home during the tutorial

Reuse the ordinary Home dashboard, including weekly activity, HSK progress and the More stories shelf. Give the current day’s core story the banner and the matching entry in Progression. The header shows the same story throughout that day. Its action takes the learner to the next required step, including opening review, reading, post-story practice or final review. Mark the story as read once finished, even when practice remains. Opening an extra story must never displace the core story from the header.

Offer extra stories below the daily banner from the start of the day. A learner can stop, continue practising or read more. Extra stories are optional. They earn ordinary reading credit and cannot replace a required step, advance the day, change assigned vocabulary or add characters to the final review. On entering the next tutorial day, update the header and Progression together. Keep suitable extra stories available below.

Assign each extra story an earliest tutorial day. Show unfinished extras for that day first, followed by unfinished extras from earlier days, most recent day first. Keep earlier unlocked extras available while the next core story is pending. Exclude completed extras from this shelf and retain them in reading history. Use the standard shelf’s request control when recommendations run low.

The day assignment determines priority. Within a group, prefer material that fits the learner’s vocabulary. The draft pairs Days 1–3 with the corresponding early extras, Day 4 with **The little one** and Day 5 with the other 0.2 readings. Reserve 0.3–0.4 material for learners ready for it under ordinary recommendations. Keep ordinary Library access.

## Five connected stories

Follow Bāobāo and friends through one continuous adventure. The titles below are working titles. The new character counts are authoring targets. Count a character only on its first appearance in the series.

| Day | Story | Chapters | Sentences per chapter | New characters | Running total |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Hello, Bāobāo! | 2 | 3–4 | 5 | 5 |
| 2 | A new friend | 2 | 4–5 | 7 | 12 |
| 3 | Bāobāo is hungry | 3 | 5–6 | 8 | 20 |
| 4 | Where’s the cat? | 4 | 6–7 | 10 | 30 |
| 5 | A day out together | 4 | 7–8 | 10 | 40 |

### Authoring vocabulary

Start with these 40 distinct HSK 1 characters. Refine the groups while writing the stories so the final introduction order follows natural Chinese usage.

| Day | New characters |
| --- | --- |
| 1 | 我 是 你 好 吗 |
| 2 | 这 那 猫 狗 不 叫 谁 |
| 3 | 想 吃 喝 水 饭 茶 米 呢 |
| 4 | 在 哪 儿 家 看 大 小 的 有 个 |
| 5 | 今 天 去 和 爸 妈 来 一 二 三 |

Make the identity and pronunciation of approved cast names such as 包包 and 汤圆 available whenever they appear. Occurrences within a cast name do not count toward the curriculum, assigned practice or graduation statistics. A character introduced separately as ordinary vocabulary counts in that context.

### Reading experience

Each of the 15 chapters presents one scene. Start with three or four short sentences per chapter and increase the amount of text gradually. Keep each illustrated chapter together with one picture that depicts the scene. The tutorial uses a dedicated layout within the familiar reader. Ordinary Baby books retain their one-sentence pages.

Days 1–4 use one scene illustration per chapter, 11 in total. Use pictures throughout those days wherever the meaning is clear, without percentage quotas. Day 5 switches to text throughout, starting with the opening review. Omit scene illustrations, pictures in questions and answer options, and picture exercises in every assigned set, including the final review.

Keep the [reader controls](reader-interactions.md) available on every day, including tap-to-reveal English translation, word lookup, pinyin and manual audio playback. Never start audio automatically. Respect explicit learner preferences.

## Guided experience

1. Open with **My First Story**, the first hand-authored illustrated story. Use illustrations to help the learner follow the action. Ask questions that let them connect Chinese with pictures.
2. After reading, use a short modal to invite the learner to practise the vocabulary they just encountered. Take them directly to those exercises in Library practice. Reuse vocabulary illustrations where the meaning is clear, such as 水 and 猫.
3. Celebrate the session and preview the next story. Offer extra reading or the next required step according to the local-date rule.
4. On Days 2–5, revisit earlier vocabulary in new scenes. Each story leads into its own practice.
5. End Day 5 with a final review. Show what the learner accomplished using their own results. Offer a concrete next reading on the main platform and end the guided prompts.

## Chapter questions and Practice

Hand-author two questions per chapter, 30 in total. Aim for one vocabulary check and one comprehension question. On Days 1–4, support choosing a picture for a character, choosing a character for a picture, choosing a scene for a sentence and answering a comprehension question with a picture. Use text where a picture would be ambiguous, especially for grammatical characters. Ensure the chapter illustration alone cannot answer a comprehension question.

Use ordinary [reading strength](reading-strength.md) rules for direct Chinese recognition. Comprehension answers contribute to chapter results. Award individual credit only for entries whose recognition the question tests.

Reuse vocabulary illustrations across tutorial questions, picture selection and matching exercises. Extra stories never have chapter illustrations. Their questions may reuse existing vocabulary artwork during illustrated tutorial days. Keep Day 5 and ordinary post-tutorial reading and Practice free of tutorial illustrations. Preserve ordinary cover artwork and the existing question language rules for catalog stories.

## Content and reading history

Give every core and optional story the ordinary introduction with a tappable Chinese teaser, character focus cards and light and dark cover artwork. The cover remains on Day 5. The illustration cutoff applies to chapters, questions and Practice.

Bundle the core and extra stories in a version-controlled content folder. Include translations, questions, answer keys, illustration references where applicable, sequence and eligibility. Dudian loads this required collection directly with the application. No live generation, admin publishing step, new catalog readiness condition or coverage warning is required. Use the existing reader to present them. A separate automated validator for tutorial content is out of scope.

The 0.2–0.4 collection contains four Books and two Dialogues at each level. Three short readings accompany Days 1–3. The level labels are editorial targets pending the curriculum review. After graduation, include all bundled extras in the HSK 1 Library filter and normal recommendation pool, including unread stories. Respect the ordinary ranking and history rules.

Maintain reusable illustrations linked to character and word entries in the Dictionary. Use Dudian’s existing visual style. Link each picture to the meaning it actually depicts. For example, a bowl of cooked rice can illustrate 米饭. Entries without suitable pictures use text.

Count tutorial reading and practice toward ordinary reading strength, reading time, completions, streaks and existing achievements under their usual rules. Placement adjustments contribute no additional learning activity. Keep completed tutorial stories in the Library and reading history. Rereading uses the ordinary reader without restarting guidance or repeating completion rewards or graduation credit.

## Final review

After the last story, invite the learner to review every distinct character introduced across all five stories in one resumable, text-based Library practice session. Include Day 5 characters. Exclude unrelated entries from placement, imports or independent reading. Repeated appearances count once.

Mix multiple choice and matching. Show progress in characters, counting each submitted pair separately. Resume at the next unanswered exercise. Count the first submitted answer for each character once, even after reopening or retrying a submission.

Completing the review leads to graduation regardless of accuracy. Save the original results before applying placement credit. Show stories completed, chapters read, distinct characters introduced and characters answered correctly out of the total reviewed. Adapt the celebration to the results and offer further practice on missed characters. No repeat is required.

## After the tutorial

Graduation sets a minimum [Progression](dictionary-and-progression.md) of 0.2 using placement-style credit. Confirmed skipping sets a minimum of 0.5. If the learner already meets or exceeds the applicable minimum, leave their scores untouched.

At graduation, preserve existing earned and imported credit. Apply the shortfall first to tutorial characters answered correctly in the final review, then follow early curriculum placement order. Avoid raising explicitly struggling entries wherever possible. Never lower a score. Stop when dictionary-based Progression reaches the minimum, following the [placement alignment decision](adr/0023-keep-placement-and-progression-aligned.md).

On confirmed skip, preserve all earned and imported scores and use ordinary placement order to fill only the gap to 0.5. Never lower a score. Skip the final review and graduation celebration. Record the skip once and return to the regular platform. Only a full reset can start the tutorial again.

Show the learner’s actual resulting level. After graduation, briefly introduce the regular Progression screen with the existing guide. Explain their current level, how reading helps and the next milestone. Return to ordinary Home, recommendations, Practice and navigation. End the tutorial header, assigned activities and picture support. No new reminders or post-story prompts are part of this feature.

### Planning comparison

The curriculum target is approximately 40 distinct characters across five stories, averaging eight introductions per story. Repeated appearances count once. A character appearing in a story does not establish independent recognition. Under [reading strength](reading-strength.md) rules, Strong starts at six points.

| Fresh placement | Characters scored | Words scored | Total points |
| --- | ---: | ---: | ---: |
| 0.1 | 24 | 1 | 147 |
| 0.2 | 44 | 5 | 294 |
| 0.5 | 99 | 24 | 735 |

These figures come from [placementScores](../src/placement.ts). They describe initial placement. Graduates already have scores, so any adjustment must account for prior credit.

The [current character order](proposed-story-sublevels.md) covers 33 of the 40 tutorial characters through 0.2. The tutorial introduces seven earlier than the ordinary curriculum. It uses 饭 and 今天 from 0.3, 茶 from 0.4 and 米, 哪 and 儿 from 0.7. The authored sequence supplies these in context for 米饭, 茶, 哪儿 and 今天. Keep shared placement and generation order unchanged pending a separate curriculum decision.

## Acceptance scenarios

| Situation | Expected result |
| --- | --- |
| A guest reads a story | No tutorial enrolment or tracking |
| A new account confirms 0.4, another confirms 0.5 | The first sees the introduction. The second sees regular Home. |
| Day 1 starts and finishes Monday | Monday shows completion and optional reading. Tuesday opens Day 2. |
| The learner reads Monday and finishes practice Tuesday on another device | Resume the saved set. Day 2 opens immediately after practice. Tuesday is Day 2’s start date. |
| The learner starts Monday and returns Wednesday with the story unfinished | Resume Day 1. Completing it on Wednesday opens Day 2, without skipping ahead to Day 3. |
| More than two weeks pass during Day 3 | Resume Day 3 with all saved work intact. |
| Day 3’s story is read and Day 2 has an unfinished extra | Show Day 3 extras first. The Day 2 extra remains available after those are finished. |
| A learner already at 0.4 completes the final review | Show the original results, keep 0.4 or higher and restore regular Home immediately. |
| A learner skips from 0.1, then resets HSK 1 only | Apply the 0.5 minimum once. The partial reset does not reopen the tutorial. |
| A learner chooses All levels and Both | Start a fresh Day 1 with a new start date. |
