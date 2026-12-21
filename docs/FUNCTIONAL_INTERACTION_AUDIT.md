# V3 interaction audit

| Finding | Cause | V3 change | Scope |
| --- | --- | --- | --- |
| Sidebar moved with the page | Document-level scrolling and sticky layout | One viewport-height shell with independent navigation and main scroll containers | All five role shells |
| Owner saw Admin navigation | Shared academic page supplied a hardcoded Admin identity | Use the authenticated primary role and matching navigation | Shared academic overview |
| Policy page showed a placeholder identity | Governance was rendered by a client page with a synthetic profile | Guarded server route supplies the signed-in user | Policy Engine |
| Institution list briefly showed zero | Initial empty array was displayed as a count | Loading replaces the count until the request completes | Owner and Admin institution directory |
| Form crowded the institution table | Permanent creation form beside the table | Add and Edit open the shared dialog | Owner institution lifecycle |
| Account list was limited to recent rows | API capped at 20 with client-side search | Dedicated Users & Access pages with database filters and 20-row pagination | Owner and globally authorized Admin |
| Duplicate Tutor launchers | Root-level overlay and header trigger | One contextual floating link and one regular navigation entry | Authenticated role pages, with no floating control inside the Tutor |
| Tutor implied chat in Supabase mode | The only assistant API implementation used the demo store | Dedicated page reports provider availability. Demo assistant remains labeled | Chat integration remains open |
| Search dialog lacked a focus boundary | Custom modal implementation | Native dialog with accessible names and keyboard operation | Shared forms and search |

Remaining audit work includes detailed authenticated route review, profile and membership editing, scoped exports, production certificates and collaboration. The directory can return fewer than 20 visible rows where denied rows are filtered from a source page. Keep paging available in that case.
