# Version and publish Dudian as one release

The reader, backend, and admin are tested together and share one release version. Each promotion from dev to main requires a new version and release notes, including promotions containing only internal changes. Use 0.1.0 as the baseline, increment the patch number for fixes, and increment the minor number for features during the 0.x series.

Keep one Markdown file per release in `releases/`. Its filename supplies the version and its body supplies the notes. Retain the files so the Beta dialog can show the installed reader’s notes and earlier releases, even when a self-hosted installation is offline or several releases behind.

After the images pass the production smoke test, publish all three with their numbered and SHA tags. Advance `latest` only after all three numbered images are available. Create the corresponding Git tag and GitHub Release from the tested commit and the same release notes.

The first release PR adds `releases/0.1.0.md` to describe the existing app and `releases/0.2.0.md` to describe the changes being promoted. Numbered Docker image tags begin at `0.2.0`. Subsequent release PRs add one file each. A required PR check verifies that the new release version is greater than the previous one and its notes contain text.

Write the notes for readers. Include an **Upgrading** section when a self-hosted operator needs to take action. An internal-only release can use one plain sentence. Keep the Beta dialog’s logo, thank-you message, and **Contribute on GitHub** link. Open on the installed version and offer **Previous release** when an older entry exists.

Production Compose continues to require an explicit `DUDIAN_RELEASE`. An operator can pin a numbered version or set the value to `latest` once and pull and redeploy whenever they choose to upgrade.
