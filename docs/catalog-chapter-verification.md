# Chapter verification for generated catalog stories

Applies to new admin-generated stories with a decimal story level.

## Resolve meanings per occurrence

Keep natural dictionary words as reader tokens. Keep the first writing prompt compact. When a token needs disambiguation, give the resolver the full entry, including pronunciation and stable sense IDs, the marked sentence and the paragraph translation when available. Accept a unique matching gloss or a valid selection for that occurrence. Support an explicit “no fitting sense” response. Retry incomplete or malformed answers for pending occurrences up to three times after the initial attempt. A failed provider request remains a generation error.

Allow one eligible dictionary word occurrence per chapter to carry a general meaning after disambiguation. Count repeated uses individually. For a second unresolved occurrence, repair its sentence and recheck the revised chapter. An unknown form or an ineligible character always requires repair. The teaser has its own repair path and must resolve its meanings.

Store an explicit general-meaning marker and the dictionary entry on the token. Reserve the contextual sense ID for resolved occurrences. On tap, show **General meaning** using the existing study sense, falling back to the first dictionary sense. Display pronunciation for a general occurrence only when the reading is unambiguous. Preserve normal lookup and difficulty tracking. Exclude general occurrences as answer evidence in comprehension checks, word reviews and practice examples. Other resolved occurrences of the same word remain eligible. Record fallback forms and locations on the job.

## Assign people and character focus before writing

Maintain five ordinary names in a backend roster with stable IDs, Hanzi and pinyin. Assign only the people needed for the story, including the learner’s dialogue role when applicable. Give the writer those assignments and accept explicitly identified names in speaker labels, chapter text and teasers. A tap shows the person’s name and reading. Ordinary dictionary uses of the same spelling still resolve normally. Names earn no vocabulary or focus credit. Keep Bāobāo’s existing portrait, link and book rules specific to Bāobāo.

Distribute every selected focus character across the chapters before writing. Give each chapter its required characters, familiar characters and previously introduced characters it may reuse. Verify a focus character by looking inside eligible word tokens in the assigned chapter. For example, tapping 欢迎 opens one word, and 迎 earns chapter credit even when the eligible word carries a general gloss. Names, speaker labels and the teaser supply no evidence. Publish only when all requested characters have chapter evidence. See [story levels](story-levels.md) for the audience boundaries.

At story level 1.1, 咖 and 啡 both enter at 1.4. Selecting 啡 shows 咖啡 as its example and counts 咖 and 啡 as two focus slots. Count distinct companions once and assign connected characters together. The picker asks the administrator to remove or replace a card when the total exceeds the limit. The server checks the same budget on submission.

## Repair and resume

Save the resolved format, cast, chapter assignments and accepted chapter drafts on the catalog job. Repair a single sentence and its paragraph translation for a local error. If that repair budget is exhausted or chapter focus is missing, retry the affected chapter with its constraints and surrounding plot context. Bound chapter retries and retain accepted chapters when the job stops. Resuming the same job uses its saved plan and chapters. Existing failed jobs without drafts can only restart. Validate the assembled story and teaser, build quizzes from verified evidence, then publish atomically. Partial drafts earn no catalog coverage.

## Acceptance examples

- 一本书 resolves 本 to the book classifier beyond the current eight-sense limit. A general gloss on 得 in 跑得慢 can be opened without a guessed contextual pronunciation or a meaning quiz based on that occurrence.
- One general occurrence in each of two chapters passes. Two in the same chapter trigger local repair. An invalid word still fails even when the chapter allowance is unused.
- An assigned 小白 is tappable in dialogue and teaser text as a person. Its appearance supplies no credit for 白. A lexical use of 小白 can retain a dictionary sense.
- Requested 迎 is verified inside 欢迎. A draft missing 迎 requires repair even if another unfamiliar character appears.
- If chapter five fails, retrying the job preserves the first four accepted chapters and the cast. Publishing a resumed job creates one story.

Implementation touches the [sense resolver](../src/story-senses.ts), [generator](../src/story-generation.ts), [catalog worker](../src/admin/jobs.ts), [lookup handler](../src/word-actions.ts), [quiz validator](../src/quiz-generation.ts) and [word reviews](../src/word-review.ts). Existing stored stories continue to use their saved tokens and sense IDs.
