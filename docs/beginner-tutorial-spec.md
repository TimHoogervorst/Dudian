# My First Story and the beginner tutorial

Working draft. The sections below capture the agreed direction. Open decisions remain under review.

## Learner outcome

The tutorial introduces absolute beginners to Chinese. Learners read their first illustrated story immediately, then practise the characters they encountered. By graduation they can choose a simple story to read independently.

## Entry and skipping

Start automatically when a new learner confirms a [starting level](reading-placement.md) from 0.0 through 0.4 inclusive, regardless of placement method. Both “I’m a complete beginner” and “I’m starting from zero” enter immediately at 0.0. At 0.5 or higher, open the regular platform.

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

The tutorial has five ordered days. Day 1 opens directly with the first story. Days 2–5 open with a short Library practice review of characters from the preceding tutorial day, even when both days happen in one sitting. Each story leads into practice on the characters just encountered. A day is complete when the learner finishes the story and every assigned set, including the opening review where applicable. Accuracy affects reading strength. No minimum accuracy is required for completion.

Stories introduce every new character. Assigned practice reinforces characters already encountered in the current or earlier tutorial stories. For example, if the learner has seen 猫 and 狗 but has yet to read 大, introduce 大 in a later story before asking them to practise it. This restriction applies to tutorial assignments. Learners can still explore ordinary Practice independently.

During the tutorial, use the existing Progression view to show Days 1–5. Selecting a day reveals its steps and their completion status. Link each available step directly to the relevant story or practice set. Resume at the first unfinished step when the learner returns. Keep Library, Dictionary, Practice, Settings and other ordinary activities available throughout.

Show a completion modal after each day. Use the final one for graduation. Restore the regular HSK view when guidance ends.

## Five connected stories

Follow Bāobāo and friends through one continuous adventure. The titles below are working titles. The new character counts are authoring targets. Count a character only on its first appearance in the series.

| Day | Story | Chapters | Sentences per chapter | New characters | Running total |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Hello, Bāobāo! | 2 | 3–4 | 5 | 5 |
| 2 | A new friend | 2 | 4–5 | 7 | 12 |
| 3 | Bāobāo is hungry | 3 | 5–6 | 8 | 20 |
| 4 | Where’s the cat? | 4 | 6–7 | 10 | 30 |
| 5 | A day out together | 4 | 7–8 | 10 | 40 |

Each of the 15 chapters presents one scene. Start with three or four short sentences per chapter and increase the amount of text gradually. Keep each illustrated chapter together with one picture that depicts the scene. The tutorial uses a dedicated layout within the familiar reader. Ordinary Baby books retain their one-sentence pages.

Days 1–4 use one scene illustration per chapter, 11 in total. Use pictures throughout those days wherever the meaning is clear, without percentage quotas. Day 5 switches to text throughout, starting with the opening review. Omit scene illustrations, pictures in questions and answer options, and picture exercises in every assigned set, including the final review.

Keep the [reader controls](reader-interactions.md) available on every day, including tap-to-reveal English translation, word lookup, pinyin and manual audio playback. Never start audio automatically. Respect explicit learner preferences.

## Guided experience

1. Open with **My First Story**, the first hand-authored illustrated story. Use illustrations to help the learner follow the action. Ask questions that let them connect Chinese with pictures.
2. After reading, use a short modal to invite the learner to practise the vocabulary they just encountered. Take them directly to those exercises in Library practice. Reuse vocabulary illustrations where the meaning is clear, such as 水 and 猫.
3. Celebrate the session and preview the next story. Present the five sessions as a suggested five-day routine. Let learners continue immediately.
4. On Days 2–5, revisit earlier vocabulary in new scenes. Each story leads into its own practice.
5. End Day 5 with a final review. Show what the learner accomplished using their own results. Offer a concrete next reading on the main platform and end the guided prompts.

## Chapter questions and Practice

Hand-author two questions per chapter, 30 in total. Aim for one vocabulary check and one comprehension question. On Days 1–4, support choosing a picture for a character, choosing a character for a picture, choosing a scene for a sentence and answering a comprehension question with a picture. Use text where a picture would be ambiguous, especially for grammatical characters. Ensure the chapter illustration alone cannot answer a comprehension question.

Use ordinary [reading strength](reading-strength.md) rules for direct Chinese recognition. Comprehension answers contribute to chapter results. Award individual credit only for entries whose recognition the question tests.

Reuse vocabulary illustrations across questions, picture selection and matching exercises. Make both illustrated exercise types available in ordinary Library practice below 0.5 where artwork exists. The Day 5 cutoff overrides that level rule for assigned tutorial activities.

## Final review

Invite the learner to review every distinct character introduced across the five stories using text-based Library practice. Build the review from the actual tutorial vocabulary, excluding unrelated entries from placement, imports or independent reading. Repeated appearances count once. Include Day 5 characters even if the learner just practised them.

Completing the review leads to graduation regardless of accuracy. Summarise actual results before applying placement credit. A learner who struggles still finishes the tutorial.

## After the tutorial

Graduation sets a minimum [Progression](dictionary-and-progression.md) of 0.2 using placement-style credit. Confirmed skipping sets a minimum of 0.5. If the learner already meets or exceeds the applicable minimum, leave their scores untouched. Determine tutorial accomplishments before applying any adjustment. The distribution of credit remains open.

Prepare, illustrate, review and publish a collection of follow-up stories in advance. Offer a choice immediately on graduation. Check each story against the vocabulary actually taught, since placement credit can cover unseen material.

### Planning comparison

The curriculum target is approximately 40 distinct characters across five stories, averaging eight introductions per story. Repeated appearances count once. A character appearing in a story does not establish independent recognition. Under [reading strength](reading-strength.md) rules, Strong starts at six points.

| Fresh placement | Characters scored | Words scored | Total points |
| --- | ---: | ---: | ---: |
| 0.1 | 24 | 1 | 147 |
| 0.2 | 44 | 5 | 294 |
| 0.5 | 99 | 24 | 735 |

These figures come from [placementScores](../src/placement.ts). They describe initial placement. Graduates already have scores, so any adjustment must account for prior credit.

Review the [early character order](proposed-story-sublevels.md) through 0.2 against the authored stories. Identify which words the learner needs to understand each scene and which grammatical characters make those sentences possible. Review affected groups up to 0.5 and preserve the HSK 1 inventory. Record any proposed moves separately before changing the curriculum.

## Decisions still open

- Distribution of placement credit at graduation and on skipping.
- Practice length, number of sets and what counts toward the graduation summary.
- Final review grouping, resuming and reporting.
- Transition to generated reading, language of questions and support for learners who still need help.
- Content authoring, validation and availability.
