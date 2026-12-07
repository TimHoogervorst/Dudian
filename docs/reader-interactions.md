# Reader interaction standard

## Homepage

Use Dudian’s existing logo, story artwork, and light and dark palettes. Give the featured story a full-width banner. Fade the illustration into the page background behind the title, HSK level, difficulty, and reading action. Keep the text legible across covers.

Feature the eligible unfinished story with the most recent reading activity. **Continue reading** resumes that story. When there is nothing to resume, feature the first recommendation with **Start reading**. When neither is available, keep the existing **Browse stories** action.

Place the seven days of **This week** and the HSK progress bar in one strip below the banner. Each day exposes its activity state on hover or focus. Label the bar with its goal, such as **HSK 2 progress**. When a milestone is ready, show the full bar with **Take the test** linking to that level in Progression.

Show **More stories** below the strip as vertical Library cards. On hover or keyboard focus, the card grows slightly and the text panel rises to reveal up to three strong focus characters with pinyin and a count of additional characters. The banner retains its artwork zoom and reveals the same focus information. Feather the illustration around its edges with an asymmetric fade into the title area.

On phones, place the artwork above the banner text. Keep strong focus characters visible on touchscreens. Lay out the seven days in one row, then the HSK bar, then a two-column story grid where space permits. A single tap on a recommendation with a cover opens its introduction. Recommendations without an introduction open directly in the reader.

## Phone story reader

Use the phone reader at viewport widths up to 640 CSS pixels and on short, touch-first landscape screens. Apply the layout to story reading across phone models. Wider desktop windows use the existing desktop reader. Placement and milestone tests use their assessment controls.

Start the story just below the top safe area. Replace the Dudian masthead, profile button, and chapter list with a single row of tappable symbols above the compact chapter title. Use an open book for the Introduction, a book for prose, speech bubbles for dialogue, and the word-practice icon for a word review. Give each symbol an accessible name that identifies its destination and underline the current stop. The row and title scroll away with the story.

Keep pinyin, paragraph audio, translation, and tap-to-open dictionary available while reading. Baby books keep their page controls within each chapter.

Replace the global bottom navigation with three fixed controls above the bottom safe area. The left and right chevrons move to the previous and next stops in the same order as the symbol row. Begin with the Introduction when available, include each word review after its assigned chapter, and end at the Summary. The center circle returns directly to the Reading desk.

Moving between stops leaves unfinished questions and reviews available to revisit. The Summary reflects the work the learner completed.

## Shared feedback

Primary buttons have a visible lower edge and depress on press. Quiet links such as **See all** gain a theme-colored pill around the label and arrow on hover or focus. Reserve the pill’s space at rest. Selectors keep their selected state after release. Informational elements can reveal details without taking on button styling.

Keep focus visible, offer the same preview on keyboard focus as on hover, and open stories with one tap. Honor reduced-motion preferences with immediate changes in color, outline, or selection. Keep hit areas and surrounding text steady as controls move.

| Surface | Treatment |
| --- | --- |
| Story library | Keep the existing story-card focus preview, locked state, and selected filters. Give pagination links quiet pill feedback. |
| Story introduction and reader | Give reading and chapter navigation actions a press. Keep the current chapter visibly selected. Audio, translation, word marking, and library actions respond in place. |
| Questions, practice, and completion | Answer choices depress and retain selection. Show correctness when the exercise evaluates the answer. Apply press feedback to checking, continuing, flashcard actions, and rating a story. |
| Dictionary | Slide the selected indicator between Characters and Words. Give status filters a quieter selection transition. Lift entries that open details and give Practice a primary button press. |
| Progression | Move the active highlight between HSK levels while labels and figures stay steady. Use the primary button treatment for milestone tests. |
| Navigation, account, and profile | Use pills for navigation links, a press for the user icon, and a short fade and slide for its menu. Highlight each menu item independently and retain selection on profile choices. |
| Sign-in and account setup | Apply the same primary buttons, quiet links, and selected states from the learner’s first interaction. |
