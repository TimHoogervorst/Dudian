# Milestone tests

The reader assembles attempts from published catalog chapters. See [ADR 0009](adr/0009-serve-shared-learning-content-read-only.md).

The dashboard and Progression page show the same milestone test. Whole HSK levels 1 through 6 each have a test. Fractional thresholds continue to unlock reading formats during ordinary practice.

## Progress and eligibility

The progress bar stops at the earliest whole level reached that the learner still needs to pass. Existing learners start with their earliest unpassed level. Once a learner reaches a score threshold, a later drop preserves that achievement. Passing a test is permanent. After a pass, the bar shows the current underlying score up to the next unpassed level.

Reaching the next whole HSK score makes the learner eligible for that test, even if some characters are still unseen. Ordinary reading continues to favor unseen characters from the next unpassed level while preserving review slots.

The dashboard links to the reached milestone on Progression. Opening an eligible milestone or retake checks current catalog coverage. When coverage is short, show that the test is waiting for material. The learner keeps the reached milestone and can continue reading and practicing. Opening it again reflects newly available chapters. A saved attempt takes precedence over this check.

## Test content

Each attempt draws five distinct chapters at random from eligible catalog material. Use two Book chapters, two Dialogue chapters, and one Article chapter. Both Book chapters may come from one book, and both Dialogue chapters may come from one dialogue. This requires at least three distinct stories across the three formats. Each selected chapter must supply two distinct stored comprehension questions. Exclude word-review cards when counting and selecting questions.

Use stories with an assigned, verified story level in the final two tenths of the tested band. HSK 1 accepts 0.8 and 0.9, HSK 2 accepts 1.8 and 1.9, and the same rule continues through 5.8 and 5.9 for HSK 6. A story without a sublevel becomes eligible once Admin assigns a verified qualifying level.

Follow each chapter with five locally assembled vocabulary exercises sampled for the tested HSK level, mixing English-meaning choices with Chinese-to-English matching. This gives ten scored sections, ten comprehension questions, and 25 vocabulary exercises. Preserve the chapter’s paragraph order, dialogue speakers, and article structure. Learners can revisit every section. The test follows the reader’s pinyin preference. Each passage paragraph has a speaker button, and each question has one that reads the prompt and its choices. Dictionary lookup and translation controls are hidden throughout the test.

## Taking a test

The section sidebar includes a final Submit test entry. Draft selections and the current section survive navigation and refresh. Learners can change any answer until final submission. If answers are blank, the submission page gives their count, links to the first one, and lets the learner submit anyway.

Grade once at hand-in. A blank answer fails the test. With every item answered, up to three reading comprehension mistakes and up to three word-practice mistakes pass. Four mistakes in either category fail the attempt. Each incorrect matching pair counts as one word-practice mistake. The result summary lists incorrect and unanswered items with the learner’s choice and correct answer. Done discards the attempt. The earned level survives dismissal.

## Preparation and retakes

Starting a new attempt saves its selected passages, questions, answer keys, and word exercises with the learner’s attempt. Resume and grade from that saved material even after a source story changes or is deleted. Existing attempts remain resumable and saved results remain accessible. Progression offers an independent practice retake for each passed level. A new attempt draws from the catalog available at that time. All attempts leave reading strength, encounter dates, and review schedules unchanged.
