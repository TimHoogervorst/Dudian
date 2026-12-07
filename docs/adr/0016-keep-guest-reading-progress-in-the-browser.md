# Keep guest reading progress in the browser

Guests can read the published catalog and resume their last story, chapter, and position using data held in their browser. The reader reserves server-side learning history and personalized recommendations for learner accounts.

Creating an account starts the usual new-learner onboarding, including the existing placement choices. Guest reading contributes no position, credit, or story-access exceptions to the new account. Signing in to an existing account restores that account’s own progress.

To understand what happens after someone reaches the welcome screen, the admin center groups a small set of visit milestones under a short-lived random identifier. Guest exploration and subsequent account activity have separate history rows, even when they share a browser and IP address. Guest learning history stays in the browser.

A visit begins on the first reader app screen and expires after 30 minutes of inactivity. The admin view shows first and last seen and whether the visitor chose Explore, opened any story, signed in, or created an account. Story titles and chapters stay out of these records. History retains every recorded visit and displays 50 rows per page, newest first. The separate GitHub Pages site is outside this count.

Store browser family and a coarse screen category, such as Safari on a phone, to compare how visitors use the welcome screen. Omit the full browser identification string and exact screen dimensions.

In the admin Visits tab, show current reader visits in a short list ordered by last seen. Show visit history directly beneath it, with one row per visit and pagination for older records. Visible reader tabs check in every 30 seconds. A visit stays current for 90 seconds after its most recent check-in, so someone can leave the list and return within the same visit.

For each current visit, display **Guest** while signed out or the account username while signed in. Show the most recently observed client IP address for both. Use the reader proxy’s client address and the backend’s authenticated account identity. When the identity changes, preserve the previous history row and start a new one. History includes the observed username and IP address, timestamps, browser, screen category, and milestones.
