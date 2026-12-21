# Accountio V3 foundation

This local milestone builds on the stabilization release and preserves the Accountio visual identity. It focuses on the shared shell, role identity, institution and account navigation, public interaction and the dedicated Tutor page.

- Main content and sidebar navigation use separate scroll containers. The fixed header, logo and profile stay visible. The mobile drawer uses native modal behavior, Escape and focus restoration.
- The shared academic page keeps Super Admin navigation for the owner. Policy Engine uses the authenticated profile.
- Organizations is table-first. Add and Edit open a dialog. The count has an explicit loading state. Existing organization lifecycle writes and public registration visibility remain in place.
- Users & Access provides server-side search by name or email, role, status and email verification, with bounded pages. Existing account suspension, restoration and recovery remain available. Scoped Admin write permissions are unchanged.
- Munshi Tutor has a dedicated route for each role and one floating workspace entry. Supabase-mode chat shows its provider requirement. AI Munshi research branding remains unchanged.
- The public landing uses native course snapping, a short hero reveal and restrained research hover. The main shell no longer loads a global chat overlay.

## Release boundary

The review snapshot is in ignored `.data/release-v3-68d9127`. It includes 245 application and build files based on `68d9127` plus the local V3 edits. The manifest SHA-256 is `20FF1F4D4CD43442431F85EDF5AECEC42AB596F3DB0FC037A608B3F5245A4ACC`. The source scan found no matches for the four checked private environment values.

The hosted stabilization release remains the current public version. The V3 work resides in `D:\NEW_LMS`. The linked project was confirmed at 24 migrations. This slice adds no database migration. State-changing testing uses local Supabase and demo fixtures.

Before a V3 publication, prepare and verify an authorized preview, run production-side smoke checks with approved identities, and obtain explicit approval. The existing rollback plan applies. See the [interaction audit](FUNCTIONAL_INTERACTION_AUDIT.md), [performance report](PERFORMANCE_OPTIMIZATION_REPORT.md) and [test results](UI_TEST_RESULTS.md).

Remaining product work includes hosted role acceptance, fuller account and institutional CRUD, governance authoring and analytics, real Tutor streaming and persistence, scoped research workflows and institutional readiness.
