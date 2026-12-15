# Dictionary and Progression design

## Dictionary

Open the Dictionary with characters and words from HSK 1 through 6. Search Chinese, pinyin and English across the selection. Show exact matches first, then order by ascending HSK level. Interleave characters and words within a level while preserving each collection’s curriculum order. Keep the existing page sizes and avoid extra entry type badges on tiles.

Use the Library toolbar layout. Start with search on the left, followed by a single-select reading strength switch, Filters and Practice. Start on All. Selecting one strength moves the highlight to that symbol. Selecting All clears the strength filter. Right-align the count and circled help button below the toolbar. Count entries when both kinds are included, characters or words when only one kind is selected.

On phones, keep search, Filters and Practice in a single row. Put the reading strength switch, help, due count and live result count inside the filter sheet. The Library uses the same layout with reading type in the sheet.

Put HSK levels, entry type (字 Characters and 词 Words) and Due for review in Filters. Use the Library popover and mobile sheet conventions, including live results and an active selection count. Empty categories include all choices.

## Reading strength symbols

![Five growth symbols, the single-select filter and entry meters in both themes](dictionary-growth.png)

The [editable SVG example](dictionary-growth.svg) uses the same shapes on desktop and mobile. Keep the existing tile colours, dots and special Perfect treatment. Show the growth symbols in the switch, guide and above the corresponding colour boundaries on the character and word detail meter. Preserve the moving score marker. Give each symbol a text equivalent and show the name on hover or keyboard focus.

| Strength | Symbol | Guide explanation |
| --- | --- | --- |
| Unseen | Grey bare branch | You have no score for this entry yet. |
| Struggling | Red drooping bud | This entry needs extra attention. |
| Learning | Amber upright bud | You’re building familiarity with this entry. |
| Strong | Green opening flower | You recognise this entry reliably. |
| Perfect | Gold plum blossom | You’ve reached the highest strength for this entry. |

On hover or keyboard focus, transition the tile’s coloured dot into its matching SVG beside the existing strength label. Reverse the transition when focus or hover leaves. Swap instantly for reduced motion. Keep the resting tile unchanged on touch devices.

On the detail meter, enlarge the active growth symbol slightly and give it a soft circular background tinted to match its band. Leave enough room between the Unseen and Struggling symbols on narrow screens. The symbols explain the scale and the marker shows the precise score.

Guests can search and filter by HSK and entry type. Hide personal strength controls, tile status, the detail meter, Due for review and Practice. Omit the strength legend from the guest guide.

## Practice

Apply search, strength, HSK, entry type and review filters across all pages when choosing practice targets. Exclude Unseen and Perfect. Prioritise overdue reviews and fill remaining places with eligible weaker entries. Show the overdue count in parentheses next to Practice. Hide the number at zero and keep voluntary practice available. Use the existing animated message when the selection has no eligible targets.

Count only overdue entries available now. Apply the same rule to Due for review. Exclude entries resting after two showings on the learner’s local day. Each round covers up to ten targets. Practice more keeps the original filters and selects remaining overdue targets, skipping those already reviewed in this chain. Returning to the Dictionary restores the search, filters and page with refreshed strengths and counts.

### Answer choices

Use only familiar entries for incorrect answers. Always respect the selected HSK levels and entry types. Exclude Unseen even when all levels are selected. For example, a learner who has only encountered HSK 1 entries sees only familiar HSK 1 choices when browsing all levels.

1. Prefer familiar alternatives matching every active filter.
2. If necessary, draw other familiar alternatives from the selected levels and entry types, including Perfect entries. This fallback applies only to incorrect options. They receive no reading strength updates.
3. Offer fewer choices when the pool is small. A question needs at least two distinct meanings, including the correct answer. Every pair in a matching exercise is assessed and must meet all target filters.

If a target has no valid alternative, exclude it from the actionable overdue count and Due for review results. Keep its review pending. If no exercise can be formed because the learner has too few familiar meanings, use the existing animation to show **Keep reading to unlock more practice.** For example, a learner who knows only 我 should never get a one-answer question.

### Example sentences

Show an example only when its Chinese characters are familiar to the learner and it fits the applicable HSK scope. If no suitable sentence is available, omit the example and keep the exercise.

## Shared guides

Reuse the Library guide’s navigation, layout and manual help control. Remember first visits independently for each guide. Open the Dictionary guide on the overview and the Progression guide on a normal visit. Opening an individual entry or following a direct milestone link should leave the respective first visit pending.

Use one configurable guide for all three pages. Preserve existing Library visit records. Track each guide independently by account across devices and by browser for guests. Seeing a guest guide leaves the full signed-in guide available for automatic display on the account’s first visit. Use one pagination dot per page.

| Guide | Guest | Signed in |
| --- | --- | --- |
| Library | 2 pages covering difficulty and reading types | 3 pages including recommendations |
| Dictionary | 2 pages covering lookup and the benefits of an account | 4 pages including personal strength and practice |
| Progression | Account prompt only | 3 pages |

The guest Dictionary guide starts with **Explore your dictionary** and ends with **Make it personal**, explaining that an account saves progress and enables practice.

The signed-in Dictionary guide has four pages.

1. **Explore your dictionary** introduces characters, words, search and HSK filters.
2. **Watch your knowledge grow** shows the five SVG symbols alongside their colours, names and explanations.
3. **Track your progress** explains how reading, answering questions and reviewing affect strength.
4. **Keep practising** explains overdue reviews, the count and practising a filtered selection.

Keep the Progression heading and place help beside it. The Progression guide has three pages.

1. **Your reading journey** explains the estimated HSK reading level and how to explore the roadmap.
2. **Reach your milestones** shows how reaching HSK 3 opens its milestone and passing advances the bar towards HSK 4. Reading and practice remain available while the milestone is pending.
3. **Prove what you’ve learned** covers comprehension, vocabulary, resuming a saved attempt, reviewing mistakes and trying again. Reassure learners that an unsuccessful attempt preserves reading strength and earned passes.
