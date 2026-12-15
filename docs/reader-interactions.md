# Reader interaction standard

## Homepage

### Guest entry and homepage

On the welcome screen, show the large Dudian logo and the brush landscape with the light and dark treatments from the GitHub Pages hero. Offer **Explore Dudian** and **Create an account or sign in**. The account action shrinks the logo and opens the login form. Below **Log in**, place **Create an account** and **Explore Dudian** side by side. When registration is closed, label the welcome action **Sign in** and hide the registration option. Signed-in learners go straight to their reader.

**Explore Dudian** opens the guest homepage. A shared story link opens its story directly. Use a dismissible inline note to explain that an account saves learning progress and enables personal recommendations.

Remember the choice to explore in this browser so a returning guest lands on Home. Explicit sign-out returns to the welcome screen.

Use Dark as the default reader appearance on a fresh browser and for a newly created account. Honor an existing saved appearance. Guest Settings offers Appearance and Show pinyin above words. Store these choices locally in the browser. Account settings apply after sign-in.

The pinyin switch enables four preview cards showing 我想读书. Start with **All words** selected. It dims and disables the **New words**, **Struggling words**, and **Learning words** cards. Deselecting **All words** restores the last combination of those three filters. Remember the selections when the pinyin switch is off. For signed-in readers, the filters use unseen items, red reading strength, and yellow reading strength respectively. Learning status affects pronunciation only. For guests, **New words** uses the first appearance in the story because guests have no saved strength history.

Feature a stable HSK 2 story. Under **More stories**, show one available catalog title per HSK band from 1 through 6 in ascending order, labeled by level. Skip the featured title and omit a band if it has no other title. When this browser has an unfinished guest story, show a separate **Continue reading** link above the shelf. Reserve weekly activity and the HSK progress meter for signed-in learners.

### Guest navigation

Use a single guest dashboard invitation. Link **Create an account** in the banner to Progression. Its dismiss icon hides the banner on future visits in the same browser and lets the story shelf move up.

Keep Library, Dictionary, and Progression visible. Guest Library opens on the full published story catalog across HSK levels. Keep the existing search, HSK level selector, and difficulty selector. Omit the personalized recommendations section, the Not started, In progress, and Finished filters, and their matching card badges. The fixed HSK story selections belong on Home.

Use the existing Dictionary layout for guests, including the Characters and Words tabs, HSK 1–6 selector, search field, result cards, and entry pages. Search Chinese, pinyin, or English within the selected tab and level. Keep HSK labels, pronunciations, meanings, and links between words and characters. Omit reading-status filters, status colors and badges, strength meters, and last-seen dates throughout the list and entry views. In-story word lookup remains available while reading.

On Progression, explain that a learner account tracks which characters the reader knows, recommends stories and practice, and lets the reader take HSK milestone tests. Offer one **Sign in or create an account** button that opens the account prompt. Use **Sign in** when registration is closed. The guest profile control also leads to that prompt.

### Guest story introductions and word lookup

Keep hover and tap definitions available. Omit the New and Struggling annotations in the guest reader.

Keep the existing **Character focus** cards on each introduction. Show the Chinese text, pinyin, meaning, and example word when available. Omit the learner-status tag and its color on every card.

Tapping a word in the introduction or a chapter shows its stored pronunciation and meaning for that occurrence. Keep the **General meaning** label when the story supplies a general gloss. Provide a Dictionary button for the corresponding word or character, opening the selected sense when available. Guest lookups use the story and dictionary data already served by the backend and record no learning event. Omit the difficulty button, double-tap difficulty gesture, and personal status labels in the reading text.

### Signed-in homepage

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

## Reader feedback (agreed design)

Guests and signed-in learners can send written feedback privately to the team without supplying an email address. Offer **Give feedback** in a shared footer on Home, Library, Dictionary, Progression, Profile, and the desktop reader. Preserve the dictionary's data credits and place the footer at the bottom of short pages. In the phone story reader, keep general feedback accessible through a reader control and omit the footer.

Readers can select and copy Chinese text while pinyin is visible. Copy only the selected Chinese text. Preserve tap-to-open word lookup. Allow feedback on a selection as short as one character and include the selected text, its surrounding sentence, and the pronunciation shown to the reader.

Support direct text selection in introductions and chapters. On phones, offer **Give feedback** below the story content and **Select passage** when there is chapter text. Tap a character to select it and an end character to extend the range. Show a muted highlight and compact pencil, copy, and close controls beside the selection.

The pencil opens **Story feedback** beside the passage. Show the story title and chapter above the comment field. Preserve the selected text, surrounding sentence, and displayed pronunciation with the submission. The completion screen also offers a whole-story comment.

The footer opens a centered **Give feedback** modal with **App feedback** and **Feature request**. Slide the underline when the reader switches between them and preserve the draft and source context. Story feedback originates in the reader, and only story submissions count toward the story's feedback total.

At story completion, place subtle thumbs-up and thumbs-down controls beside the title’s difficulty and accuracy pills, above the reading statistics. Selecting either thumb saves the rating and opens an optional story comment beside it. Dismissing the comment keeps the rating. Deliver written submissions to the private admin Inbox alongside story requests. Opening a feedback item reveals the comment and its story or passage context when applicable. Feedback stays open until an administrator marks it resolved. Show the number of open items across both kinds in parentheses beside Inbox in the admin navigation.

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
