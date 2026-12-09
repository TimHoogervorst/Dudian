# How Dudian measures reading strength

## Practice scoring

By default, Library Practice changes reading strength by +0.5 for a correct answer and −0.5 for a miss, within the existing score limits. Each matching pair is scored separately. The same rates apply when the item is overdue, and either answer settles its review.

Signed-in learners can change answer gains and losses independently for stories and Library Practice under **Settings → Scoring preferences**. Each story or practice session keeps the settings it started with. [Modifier table and story activity settings](adr/0020-fix-scoring-preferences-at-session-start.md)

For short stories the planner selects up to two focus cards on Easy, three on Medium and six on Hard. Longer stories add up to two focus slots per additional chapter, up to twelve. The story cover presents the combined Character focus list. Within each chapter, assigned focus words and their target characters receive the strong focus tier.

| Story tier | Easy | Medium | Hard |
|---|---:|---:|---:|
| Strong — eligible selected target | +1.5 | +2 | +2.5 |
| Medium — unaided correct Word Review | +0.75 | +1 | +1.25 |
| Soft — character in the prompt or correct answer of an unaided correct comprehension question, or its tested vocabulary | +0.5 | +0.5 | +0.5 |
| Other — eligible unaided passage appearance | +0.25 | +0.25 | +0.25 |

Each item can earn one positive award per chapter. Incorrect direct tests of strong and medium items cost 1 point. An incorrect soft question earns zero, including when the item appeared in the passage. An explicit difficulty mark costs 3 points. Lookups suppress appearance credit for the affected vocabulary.

Answers and difficulty marks are saved immediately. Chapter completion records eligible passage credit. The final chapter settles all pending points together, including cover difficulty marks. First answers from comprehension checks and Word Review determine the multiplier.

| First-answer accuracy | Multiplier on gains |
|---|---:|
| 100% | 1.2× |
| 90% to below 100%, or no graded answers | 1× |
| 75% to below 90% | 0.7× |
| 50% to below 75% | 0.4× |
| 30% to below 50% | 0.2× |
| Below 30% | −0.5×, or 0× with **No loss** |

For each item, multiply total gains, subtract its full penalties, and apply the result within the Library score limits. The summary records the actual net points awarded. Completing or reopening a story again preserves the original award. For stories in progress during an upgrade, earlier posted points remain in the Library and only pending points receive the final multiplier.

Characters and whole words earn Perfect independently. Existing scores above 20 become 20. Historical activity keeps its recorded values. The HSK bar continues to award full credit at 6 and the activity charts include future gains above 12. [Decision on HSK credit](adr/0001-extend-reading-strength-beyond-hsk-credit.md)

Strong starts at 6 and reaches Perfect at 20. Each item has its own last-seen time. Reading 东西 in a completed chapter updates that time for 东西, 东, and 西. A Word Review for 东西 tests recall of the whole word. A character needs its own recall check to settle an overdue review.

After seven days away, an item becomes due. Further incidental encounters update last seen and earn zero points until the review is settled. When eligible items are overdue, reserve one existing review slot in Character Focus, Library practice, or Word Review for the longest-overdue eligible item. Perfect items leave the automatic review rotation and remain available for explicitly selected practice.

| Overdue outcome | Score change | Review state |
|---|---|---|
| Library Practice choice or matching pair | +0.5 correct, −0.5 incorrect, within score limits | Settled |
| Other unaided correct answer | 0 | Settled |
| Incorrect Library flashcard or explicit difficulty mark | −6, bounded by the score floor | Settled |
| Incorrect direct test of a strong or medium item | −2, bounded by the score floor | Settled |
| Almost, correct after revealing English, or skipped | 0 | Still due |

For example, if a Hard question asks who bought water, an eligible background 水 appearing in its prompt earns +0.5 on an unaided correct response. An overdue 水 earns zero and stays due when the question tests only the buyer's identity. If the question explicitly tests 水, an unaided correct answer settles its overdue review. An incorrect soft-focus answer earns zero.

On upgrade, use the latest reliable encounter from completed chapters, recorded word actions, and graded practice. A scored item without dated evidence gets seven days from the upgrade. An unseen item starts its clock on its first encounter.

## Library bands

| Status | Reading strength |
|---|---|
| Unseen | No score |
| Struggling | −6 up to 0, exclusive |
| Learning | 0 up to 6, exclusive |
| Strong | 6 up to 20, exclusive |
| Perfect | 20 |

The Library keeps the same band widths as scores extend into Strong. The marker reaches the right edge at Perfect. Manual status changes can clear a score or set Struggling (−3), Learning (1), Strong (6), or Perfect (20).

An ordinary correct flashcard earns 3 points on the first review, 4 on a later local date, and 2 for another review on the same date. An incorrect flashcard costs 3 points. A correct answer after showing English earns zero points.
