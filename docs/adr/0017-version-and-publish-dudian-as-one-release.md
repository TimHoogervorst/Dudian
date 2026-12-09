# Version and publish Dudian as one release

The reader, backend, and admin are tested together and share one release version. Each promotion from dev to main requires a new version and release notes, including promotions containing only internal changes. Use 0.1.0 as the baseline, increment the patch number for fixes, and increment the minor number for features during the 0.x series.

Keep one Markdown file per release in `releases/`. Its filename supplies the version and its body supplies the notes. Retain the files so the release dialog can show the installed reader’s notes and earlier releases, even when a self-hosted installation is offline or several releases behind.

After the images pass the production smoke test, publish all three with their numbered and SHA tags. Advance `latest` only after all three numbered images are available. Create the corresponding Git tag and GitHub Release from the tested commit and the same release notes.

The first release PR seeds the history with `0.1.0` and `0.2.0` and may include newer release notes prepared before the first promotion. Publish the images with the newest version in that history. Subsequent release PRs add one file each. A required PR check verifies that the new release version is greater than the previous one and its notes contain text.

Open each release file with a short introduction for readers and group the changes under audience headings. The release dialog displays the introduction and the **Reader** section. GitHub publishes all sections, including **Admin center**, **Backend API**, and **Upgrading**. The dialog opens on the installed version, with a version selector beside the Dudian logo. On entry, the reader opens the notes until that account or guest IP address dismisses the installed version. The version button can always reopen the notes.

Production Compose continues to require an explicit `DUDIAN_RELEASE`. An operator can pin a numbered version or set the value to `latest` once and pull and redeploy whenever they choose to upgrade.
