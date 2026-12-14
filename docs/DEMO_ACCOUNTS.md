# Development Demo Accounts

The frontend demonstration runs without Supabase or external credentials. Add these flags to `.env.local`:

```env
NODE_ENV=development
ENABLE_MOCK_DATA=true
ENABLE_DEMO_ACCOUNTS=true
# Used for newly registered demo accounts and unlisted seeded accounts.
DEV_DEMO_PASSWORD=AccountioDev#2026!
```

Restart the development server after changing environment values. On the sign-in page, choose a role and demo account, then use **Quick sign in**, or copy the account email/password. The reset control restores the original mock records.

## Named demonstration identities

These credentials are for local development only. The demo sign-in API refuses all mock logins in production.

| Role | Email | Password | Scenario |
| --- | --- | --- | --- |
| Super Admin | `superadmin@demo.accountio.test` | `SuperAdmin@Demo2026!` | Platform owner |
| Admin | `admin@demo.accountio.test` | `Admin@Demo2026!` | Accountio operations |
| Limited Admin | `admin2@demo.accountio.test` | `Admin2@Demo2026!` | Second admin account |
| UAF Coordinator | `uaf@demo.accountio.test` | `UAF@Demo2026!` | Student approval and quiz reset allowed |
| GCUF Coordinator | `gcuf@demo.accountio.test` | `GCUF@Demo2026!` | Quiz reset explicitly denied |
| FAST Coordinator | `fast@demo.accountio.test` | `FAST@Demo2026!` | Organization workspace |
| Teacher 1 | `teacher1@demo.accountio.test` | `Teacher1@Demo2026!` | Assigned courses and batches |
| Teacher 2 | `teacher2@demo.accountio.test` | `Teacher2@Demo2026!` | Assigned courses and batches |
| Student 1 | `student1@demo.accountio.test` | `Student1@Demo2026!` | UAF learner in progress |
| Student 2 | `student2@demo.accountio.test` | `Student2@Demo2026!` | UAF learner |
| Student 3 | `student3@demo.accountio.test` | `Student3@Demo2026!` | UAF learner |
| Pending Student | `pending@demo.accountio.test` | `Pending@Demo2026!` | Pending FAST application |
| Quiz-Locked Student | `quizlocked@demo.accountio.test` | `QuizLocked@Demo2026!` | GCUF quiz attempts exhausted |
| Completed Student | `completed@demo.accountio.test` | `Completed@Demo2026!` | Completed curriculum and sample certificate |
| Suspended Student | `suspended@demo.accountio.test` | `Suspended@Demo2026!` | Suspended account state |

Other seed accounts use `DEV_DEMO_PASSWORD`. New registrations use that same development password, and remain subject to the mock approval workflow.

## Persistence and reset

Mock data is saved to `.data/demo-store.json` inside this project. The file is ignored by Git and is only read or written when mock mode is enabled outside production. Its envelope has a schema version; unsupported versions fail with a clear error instead of silently overwriting saved records. Reset demo data from the sign-in account panel to return to the current seed set.

The local file is for a single development instance. It is not a production database, a cross-device store, or a security boundary. The demonstration accounts and their displayed passwords must never be provisioned in production.
