# Separate story generation from publication

Generation creates a draft and starts its checks automatically so an administrator can publish a successful result immediately. Only an explicit Publish action changes which version the reader serves, even when every check passes. Retaining versions under one story identity lets an administrator republish an earlier version without creating a duplicate catalog entry.

## Consequences

- Admin Stories lists each story once, including stories that have never been published. A publication filter distinguishes stories with a live version from those without one.
- The editor holds the version selector. A story with no published version opens on its draft.
- Saving a draft leaves the live version unchanged. Only published material contributes to catalog readiness and learner practice.

## Version history

Each story has at most one editable draft. A new story starts at version 1. Saving edits to a previously published version creates the next numbered draft, counting from the highest version number in the story's history. Further saves update that draft. Replacing an existing draft with work based on another version requires explicit confirmation.

First publication fixes the content of that version. Publishing version 1 again after version 2 went live makes version 1 current without renumbering either version or losing a pending draft. This keeps rollback simple and preserves the exact material a learner reported.

Include artwork, questions, answer keys and practice material in each version. A previously published version retains its original approval so an administrator can restore it immediately even when new checks have been introduced.

## Reading history

Keep each reading session on the version the learner started. This prevents a publication or rollback from changing a question or its answer key halfway through a reading. Completed sessions retain that version too. Starting again uses the current publication. Count distinct stories for completion and achievements by story identity across versions.

## Existing catalog

Keep every existing catalog story published as version 1 under its original identity. Preserve its content, artwork and learner records. Its prior publication is sufficient for continued availability without claiming it passed checks introduced later.

Selecting **Review as draft** creates a draft and reconstructs any missing plan details before the new checks run. This lets administrators upgrade the catalog one story at a time without making reader availability depend on a bulk review.

Preserve [catalog readiness](0011-require-a-ready-story-catalog-to-open-the-reader.md) by blocking archival of the last available published story at a required level until a replacement is published.
