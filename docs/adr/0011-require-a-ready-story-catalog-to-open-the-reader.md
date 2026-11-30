# Require a ready story catalog to open the reader

Learning features need shared reading material across the story level scale. The reader opens when the catalog contains a published Book, Article, or Dialogue at every exact half-level from 0.5 through 6.0. Readiness follows the current catalog throughout the installation's lifetime, so deleting the last qualifying story at a required level closes the reader again.

The readiness check uses the recorded decimal story level and skips stories whose level is null or missing. An older story with a recorded level qualifies under the same exact-match rule.

Learners see the setup message before login. A learner already reading can finish the chapter on screen and sees the message on their next navigation. When the last gap closes, the waiting screen automatically opens login for a signed-out visitor or resumes the requested page for a signed-in learner. The private admin center stays available throughout setup and recovery.

In Admin → Generate, a banner shows how many of the twelve levels have a published story. An admin can queue a two-chapter Medium Book for each missing level, with two or three randomly selected main focus characters that fit the usual focus budget with their required companions. An existing queued or running job at the level prevents duplicate work. Failed levels can be retried, and publication advances readiness even while artwork is pending.

This first release establishes readiness from published stories alone. Sentence preparation and test generation are future work.
