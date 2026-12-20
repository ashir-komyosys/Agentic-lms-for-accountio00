# Course ownership and academic access

The local design in 018 treats a course as the master record. A batch delivers it. Batch allocation never changes its owner.

| Case | Read and write boundary |
| --- | --- |
| Existing or new platform master | A null owner means platform controlled. Only authorized global management can originate a platform master. Review every legacy null before approving tenant use. |
| Institution-owned course | owner_organization_id references one active institution. Managers require permission there and across existing deliveries for master changes. |
| Independent copy | source_course_id records provenance. Copying creates a separate draft with its own modules and published lesson content. Prerequisites point to new lecture IDs. No automatic synchronization, enrollments, grades, uploads or quiz keys transfer. |
| Super Admin | Active verified platform authority across institutions. Existing permission checks and publication invariants still apply. |
| Accountio Admin | Global or scoped. Scoped staff require an active STAFF membership, valid role grant and permission. A scoped manager cannot manage a mixed batch outside that scope. |
| Teacher | Course master changes require permission and active assignment across affected deliveries. A teacher assigned to just one part of a shared delivery cannot edit the shared master. Authoring coursework is batch scoped. Reviewing a student also checks the student's institution. |
| Coordinator | Review student applications within the assigned institution. No platform master or mixed-batch administration by virtue of coordinator status. |
| Student | Active enrollment, course, batch, matching allocation and applicable membership plus read permission. The roadmap resolves against the enrollment. Locked content and private files require fresh checks. |

The API derives the actor from the server session. It calls service-only functions with a pinned search path. Revoked API table privileges and RLS restrict direct access. SQL evaluates permissions again. Client visibility flags only control presentation. Publishing requires a ready curriculum. Archiving retains history. Restore returns to draft. Rejected audit inserts roll back the academic transaction.

New assignments and quizzes carry a batch. Older rows without a batch need a reviewed mapping. A mandatory legacy row can affect all deliveries of its course. Check those records before releasing the roadmap. Do not infer institutional ownership from the first enrollment.

Run `node scripts/check-postgres.cjs` on the prepared Windows test host. The synthetic fixtures cover scoped and global staff, teacher boundaries, suspended and expired access, independent and mixed cohorts, and student withdrawal. Hosted Auth, Storage and browser acceptance remain separate checks.
