# Serve shared learning content read-only in the reader

The private admin service owns shared stories and their learning material, including one English translation for each paragraph. The public reader has read access to that content and saves each learner's own activity and attempts. This revises the two reader AI exceptions in [ADR 0007](0007-manage-the-catalog-from-a-private-admin-center.md) so reading and assessment can work while the AI provider is offline.

## Consequences

- Admin publication verifies that the final Chinese paragraphs have corresponding English translations. Backfill gaps in existing stories before removing on-demand translation, and include translations in the starter story for new installations.
- Catalog deletion belongs to Admin. Remove personal story hiding and include previously hidden stories wherever catalog visibility affects reading, practice, or coverage.
- The reader checks milestone availability against the catalog when a learner reaches a test or wants to retake one. It assembles an attempt from eligible Book, Article, and Dialogue chapters, their stored comprehension questions, and locally prepared word practice.
- Move shared-data initialization and legacy repairs out of reader startup, registration, and story reads. Use database permissions to enforce catalog ownership and give the admin service sole access to AI credentials and cover-generation jobs.
