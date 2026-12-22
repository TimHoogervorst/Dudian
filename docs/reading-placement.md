# Reading placement design

## Welcome to Dudian

Match the underline under Dudian to the logo red. Place four equally prominent square cards in a 2 × 2 grid directly below the heading, using the pinyin sound picker as a shape reference and the usual button colours.

| Left | Right |
| --- | --- |
| **I’m a complete beginner** · Start from zero | **Take a quick test** · About 5 minutes |
| **Take a placement test** · 25–30 minutes | **Import your progress** · From another learning app |

Remove the direct level picker from Welcome. The beginner card starts the learner at 0.0 immediately. Let learners go back to change methods before confirmation. Resume unfinished tests after reopening the app, including the current grid, selections and completed rounds.

## Assessment and confirmation

Keep the existing placement test’s experience question, reading passages, questions and grading. Both tests offer “I’m starting from zero” on the experience question. Choosing it starts the learner at 0.0 immediately, skipping the results screen.

After an assessment or import, show the recommended level and let the learner choose their starting level on the shared results screen. Keep the recommendation visible as the learner adjusts the slider. The confirmed level must agree with [dictionary-based Progression](adr/0023-keep-placement-and-progression-aligned.md). Direct scores set the minimum for imports and quick tests. Allow learners to adjust the estimated portion. Save progress only on confirmation. Returning to Welcome discards the abandoned assessment or import without changing the dictionary.

Explain the recommendation in terms of the reading assessment, the characters and words recognized, or the imported progress. For imports, show the minimum supported level and explain that going lower would discard imported knowledge. Omit the confidence range for imports.

## Import your progress

Ask for a file and proceed straight to the shared results screen. Omit the Settings summary and review tables. Reuse the existing import processing and default word estimates for Dudian CSV, Hanly JSON and Anki decks. Leave Settings unchanged.

Use automatically identified Anki recognition cards when possible. Ask which cards test reading only when the choice is ambiguous. Include estimated word scores automatically. For an unsupported file, an Anki deck without graded review history or a file without usable scores, explain the problem and allow another file or a return to Welcome.

Check parity on fresh accounts. Accepting the recommendation must preserve the exact scores and Progression obtained by starting at zero and importing the same file with the same choices in Settings, even when the displayed level is rounded. If the learner chooses a higher level, fill unknown entries first. Increase weaker imported scores only if necessary to reach that choice. Never decrease direct scores.

## Quick test

Ask “How much Chinese can you already read?” Use the answer only to choose the first sample for learners taking the test.

| Reading experience | Opening target | Opening HSK levels |
| --- | --- | --- |
| Simple sentences | 1 | 1–2 |
| Everyday stories and conversations | 2 | 1–3 |
| Comfortable across a range of topics | 4 | 3–5 |
| Complex arguments and subtle meanings | 5 | 4–6 |

Show up to three 4 × 4 grids. Mix eight characters and eight words in random order without pinyin or translations. Never repeat an entry. Show the round number, Select all and Continue. Tapping an entry toggles it. Allow an empty selection.

Adapt character and word difficulty independently. After an empty beginner round, give the learner a fresh sample. After two empty rounds drawn entirely from HSK 1–2 with no earlier selections, show the shared results screen with an adjustable 0.0 recommendation.

### Choosing the next grid

For each entry type, draw eight distinct entries around its current target. At HSK 1 or 6, move the two unavailable slots to the target itself. This gives six at the target and two at the adjacent level.

| Relative HSK level | Entries | Weight per entry |
| --- | --- | --- |
| One below | 2 | 0.75 |
| At target | 4 | 1.00 |
| One above | 2 | 1.25 |

For each entry type, divide the weight selected by the weight shown in the current round. Compare the unrounded percentage with the thresholds below. Add the adjustment to that type’s target and clamp the result to HSK 1–6.

| Weighted recognition | Next target |
| --- | --- |
| 0% through 25% | −2 |
| Above 25% and below 50% | −1 |
| 50% to below 75% | No change |
| 75% to below 90% | +1 |
| 90% through 100% | +2 |

For example, at target 2, selecting both HSK 1 characters and two HSK 2 characters earns 3.5 of 8 weighted points (43.75%). The next character target is 1. Selecting both HSK 3 words and two HSK 2 words earns 4.5 of 8 (56.25%). The word target stays at 2.

### Recommending a level

Pool selections across completed rounds by actual HSK level and entry type. For each sampled group use the number recognized divided by the number shown. Apply that fraction to the size of the corresponding dictionary group. Combine the resulting coverage using the existing Progression calculation, which gives each HSK level up to one point. Use difficulty weights only to choose the next grid.

Give each selected entry Strong (6), including entries above the recommended level. Count these scores once toward the chosen level. Leave unselected entries Unseen wherever possible. Prefer familiar lower-level entries when filling in estimated knowledge. Use the existing confidence and range display. Uneven recognition across levels or limited evidence reduces confidence and widens the range.

### Proposed defaults for calibration

These are starting assumptions to verify with sample learner histories.

- Within each entry type, interpolate missing levels between sampled levels. Below the lowest sampled level, use its recognition rate. Above the highest sampled level, assume no additional coverage.
- Start the range half a level either side of the estimate. Widen it by another half level and show low confidence if a higher level leads a lower one by at least 25 percentage points within an entry type, or if either type has fewer than four observations near the recommendation. Keep the interval within the direct minimum and 6.0. Two empty beginner rounds take precedence over extrapolation.

## Acceptance checks

- Start at target 2 and select all in each round. Targets advance through 2, 4 and 6. At target 6 the total weight per type is 7.5 and selecting all still yields 100%.
- At target 1 an empty grid leads to another beginner grid with fresh entries. Two empty beginner grids show an adjustable 0.0. Explicitly choosing beginner bypasses this screen.
- Reload halfway through a grid and verify its order and selections survive. Switch methods and verify abandoned selections contribute no scores.
- Recognize more HSK 4 than HSK 3 material. Check that the range widens and all selected entries retain Strong, even at the minimum.
- Compare each supported import format against Settings on a fresh account. Check individual scores and exact Progression, including a result between slider ticks. Moving away from the recommendation and back must restore the original projection.
