# Dudian public landing page discovery

## Goal

Help English-speaking learners who know some Chinese characters find Dudian when they search for a Chinese reading app or ask a chatbot for one. The existing public landing page introduces the app and links to the [hosted reader](https://dudian.afluffysheep.nl/).

## Learner journey and success

A learner finds the public page, follows the hosted reader link, and either selects **Explore** or creates an account. Either action counts as a win, even if the learner leaves before opening a story.

## Proposed landing page changes

- Use the existing page title and introductory copy to identify Dudian as a free Chinese reading app. Describe one concrete benefit in the first screen, such as tapping a word in a story for its pinyin and English meaning.
- Keep the existing Get started path. The hosted option says **Join for free** and its **Start reading** link opens the hosted reader.

## Acceptance criteria

- The public page's HTML title names Dudian and describes it as a Chinese reading app. The introductory text is readable without interacting with the page.
- A visitor following **Get started** can reach the hosted reader using **Start reading**.
- Review Explore and account creation using the existing admin center's reader visit milestones. Those counts cover visits from all sources. See [the guest reading decision](adr/0016-keep-guest-reading-progress-in-the-browser.md).
- Early readers can use the existing **Give feedback** link to GitHub Issues.

## Search indexing and chatbot discovery

The [public landing page](https://timhoogervorst.github.io/Dudian/) is the URL learners should find in search. The hosted reader is the destination of its signup link.

### Public checks on 7 December 2026

- The landing page returned HTTP 200 to ordinary requests and to requests using the Googlebot, bingbot, and OAI-SearchBot user-agent names. Each crawler check received the Dudian title and the pinyin lookup description in the HTML. These checks used our own network connection. Actual crawler visits remain unverified.
- The response exposed no `noindex` or `nosnippet` directive. The [host-level robots.txt](https://timhoogervorst.github.io/robots.txt) returned 404, so it supplies no crawl restrictions for the project page.
- The live page still advertised “Beta coming soon.” Repeat the public checks after deploying the launch copy and confirm that the hosted reader link appears in the returned HTML.

### Launch verification and follow-up

1. Verify the exact landing page as a URL-prefix property in Google Search Console. Inspect the URL, run the live test, and record the indexed status and Google's selected canonical URL when available. Request indexing after deployment. If Google reports an exclusion, record the reason and recheck after resolving it. [Google Search Console guide](https://developers.google.com/search/docs/monitor-debug/search-console-start)
2. Keep the public description accessible to OAI-SearchBot for ChatGPT search. Google’s AI search features use its existing search index and SEO practices. Crawler access establishes eligibility. Each service decides when to surface the page for a query. [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots) · [Google AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
3. Once search data appears, check impressions, clicks, and the queries that surfaced the page. As a qualitative check, ask a web-enabled chatbot “What is Dudian?” and record whether it cites the correct landing page. Separately try “What free Chinese reading app lets me tap words for pinyin?” to observe broader discovery. Keep the date, prompt, and cited URL so the result can be checked again. The existing admin center remains the measure of Explore and account creation across all sources.
