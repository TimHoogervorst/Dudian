# Library guide, reading type icons and filters

## Story cards

Place the reading type icon at the bottom right of the text area beside the difficulty on Library cards and small Home cards. Keep reading status on the artwork. Include the same icon beside the metadata on the featured Home story. Use an open book for Book, overlapping speech bubbles for Dialogue and a document with text for Scenario. Match the app’s outline icons.

Give each icon an accessible reading type label and a desktop tooltip. Selecting the icon opens the story just like selecting the rest of the card.

## Library guide

Show the guide automatically on the first Library visit after release, including for existing learners. Show it once per signed-in account across devices and once per browser for guests. A learner can close it on any page.

Wait for any release announcement to close. Count the guide as seen when it first appears, even if the learner closes it immediately or refreshes. The circled question mark beside the story count reopens the guide on page one.

Keep the dialog size, title, explanation and pagination controls aligned across all pages. Give all three detail rows the same height as the tallest row across the guide. Center each icon and text block vertically. On short screens, scroll the content while keeping the controls in place.

1. **Choose your difficulty** shows three numbered examples. HSK indicates language level. Easy usually means shorter passages and fewer questions, Medium adds more practice, and Hard offers longer passages and more questions.
2. **Discover reading types** pairs the card icons with examples. Follow events in narrative prose in a Book, read a conversation or group chat in a Dialogue, or use a recipe, notice or shopping list to decide what to do in a Scenario.
3. **Find your next read** is for signed-in learners. Show the Recommended badge and explain that suggestions use HSK progress and characters that need practice. An easier story can help reinforce earlier learning.

Guests finish after reading types. Show two selectable dots for guests and three for signed-in learners. Indicate the current page. On mobile, learners can swipe in either direction or tap a dot. On desktop, also provide Back and Next controls and finish with Got it. Preserve existing visit records when adopting the [shared guide](dictionary-and-progression.md#shared-guides). A guest visit never counts as an account visit.

## Library toolbar

Start with the toolbar. Right-align the story count and guide button below it. On desktop, place search, the reading type switch and Filters in one row. On mobile, give search its own row above the switch and Filters. Keep search support for titles, Chinese, pinyin and English.

Use a single selection with four positions in order — All, Book, Dialogue and Scenario. Start on All. Reuse the three card icons with accessible names and tooltips. Slide the selection background between positions, respecting reduced motion preferences.

## Filters

Use toggleable pills for HSK levels 1 through 6 and for Easy, Medium and Hard. Signed-in learners also see Not started, In progress and Finished pills and a Recommended only toggle. Recommended only matches exactly the stories that carry the Recommended badge in the Library.

Match any selected value within a category and require a match across categories, reading type and search. An empty category includes all values. For example, selecting HSK 2, HSK 3 and Easy returns easy stories from either level.

Update the list and result count immediately on every change and return to page one. Highlight Filters and show a count of individual selections inside the panel, including Recommended only. The example above shows a badge of 3 regardless of search or reading type. Hide the badge at zero.

- On desktop, anchor a popover to Filters. Keep it open through changes. Close it on an outside click or Escape.
- On mobile, open a bottom sheet. Show the live result count in a button such as **Show 24 stories**. Tapping the button or swiping down closes the sheet and retains the selections.
- In both layouts, **Reset** clears only the selections inside the panel. Keep the search text and reading type.

## Empty results

Allow combinations that return no matches, including Finished alone with Recommended only. Finished stories no longer carry the Recommended badge. Keep the controls available and show the following message.

> **No stories found**
>
> Try changing your filters to discover more stories.

Offer **Clear all filters** below the message. Clear the search text and all panel selections, switch the reading type to All and show page one.

## Returning to the Library

Preserve search, selections and pagination in the Library URL. Refresh, browser Back and **Back to Library** after finishing a story opened from the Library restore that view. Apply the filters to current reading progress. If a completed story drops out of the results, keep the same page when possible and use the last available page otherwise.

For example, a learner who finishes a story from page two of HSK 3 Dialogues returns to page two of HSK 3 Dialogues if it still exists. Opening Library through the main navigation starts on page one with all stories. Keep the existing page size preference in both cases.
