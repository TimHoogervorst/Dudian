# Keep placement and Progression aligned across all placement methods

The quick test and imports provide evidence about individual dictionary entries that the chapter assessment lacks. As in [ADR 0012](0012-recognize-prior-reading-ability-at-placement.md), the confirmed starting level must match Progression calculated from character and word reading strengths. Keeping a separate starting level would let the first reading recommendation disagree with the learner’s dictionary from the outset.

## Consequences

Direct scores set the minimum selectable level. A learner can reduce estimated knowledge by moving the slider down to that minimum. Recognizing an HSK 4 word still earns credit when HSK 3 knowledge is patchy. Such gaps reduce confidence in the recommendation without reducing credit for individual entries.
