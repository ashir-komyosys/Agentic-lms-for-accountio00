# Accountio V3 foundation

This local milestone builds on the stabilization release and preserves the Accountio visual identity. It focuses on the shared shell, role identity, institution and account navigation, public interaction and the dedicated Tutor page.

- Main content and sidebar navigation use separate scroll containers. The fixed header, logo and profile stay visible. The mobile drawer uses native modal behavior, Escape and focus restoration.
- The shared academic page keeps Super Admin navigation for the owner. Policy Engine uses the authenticated profile.
- Organizations is table-first. Add and Edit open a dialog. The count has an explicit loading state. Existing organization lifecycle writes and public registration visibility remain in place.
- Users & Access provides server-side search by name or email, role, status and email verification, with bounded pages. Existing account suspension, restoration and recovery remain available. Scoped Admin write permissions are unchanged.
- Munshi Tutor has a dedicated route for each role and one floating workspace entry. Supabase-mode chat shows its provider requirement. AI Munshi research branding remains unchanged.
- The public landing uses native course snapping, a short hero reveal and restrained research hover. The main shell no longer loads a global chat overlay.

## Protected preview recovery · 2026-12-22

The approved 245-file preview failed during the Next.js Google font loader step. V3 now serves the same 19 font files and Unicode ranges from `public/fonts/` with OFL notices, CSS fallback metrics and Latin preloads. The corrected 268-file snapshot is in ignored `.data/release-v3-eb950f5-fonts`. Its manifest SHA-256 is `346FE59FBF9431EEFBA7BBB38BDE778DEDFA4C8B9C26AD23E07BAAB4432BA96B`. The source is byte-for-byte identical to the previous snapshot outside `src/app/layout.tsx`, `src/app/fonts.css` and `public/fonts/`. The four configured private values scanned were absent.

The local preview-equivalent build generated 145 routes without Supabase credentials. TypeScript, ESLint and 165 Vitest tests passed. Edge rendered the three public entry pages at 390 and 1366 px with local fonts, including a Greek subset check. The owner workspace showed the missing-configuration guard. Demo and accounts APIs returned 403. The demo announcement-to-support journey passed on the focused retry.

Vercel returned `ERROR` for `dpl_34YVf7B8eGfqqFNtGGc5iKmyAYcR`. Preview remains protected by Vercel Authentication and the public alias serves `dpl_FXux5u4a6wBaoittbdZebN5VLB4q`. The approved replacement reached READY as "dpl_BZNCLHBikQ46Q6Fz5bfkBGreEyRp" with Vercel Authentication and no project environment variables in Preview. Anonymous requests to the landing page, sign-in, registration, owner dashboard, health API and Inter font each returned HTTP 302 to Vercel sign-in. The public health endpoint returned ok. Signed-in visual review of the hosted preview is pending. [Protected preview](https://accountio-lms-presentation-iwqmz8qvm-ashir-rehmans-projects.vercel.app) · [Deployment](https://vercel.com/ashir-rehmans-projects/accountio-lms-presentation/BZNCLHBikQ46Q6Fz5bfkBGreEyRp). [Failed build](https://vercel.com/ashir-rehmans-projects/accountio-lms-presentation/34YVf7B8eGfqqFNtGGc5iKmyAYcR).

## Release boundary

The review snapshot is in ignored `.data/release-v3-68d9127`. It includes 245 application and build files based on `68d9127` plus the local V3 edits. The manifest SHA-256 is `20FF1F4D4CD43442431F85EDF5AECEC42AB596F3DB0FC037A608B3F5245A4ACC`. The source scan found no matches for the four checked private environment values.

The hosted stabilization release remains the current public version. The V3 work resides in `D:\NEW_LMS`. The linked project was confirmed at 24 migrations. This slice adds no database migration. State-changing testing uses local Supabase and demo fixtures.

Before a V3 publication, prepare and verify an authorized preview, run production-side smoke checks with approved identities, and obtain explicit approval. The existing rollback plan applies. See the [interaction audit](FUNCTIONAL_INTERACTION_AUDIT.md), [performance report](PERFORMANCE_OPTIMIZATION_REPORT.md) and [test results](UI_TEST_RESULTS.md).

Remaining product work includes hosted role acceptance, fuller account and institutional CRUD, governance authoring and analytics, real Tutor streaming and persistence, scoped research workflows and institutional readiness.
