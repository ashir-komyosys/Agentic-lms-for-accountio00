# Presentation environment

The 10 entries below were configured and checked in Vercel Production for accountio-lms-presentation. Development remains unconfigured. The approved Preview settings are documented below. Never share this database with an untrusted branch.

| Variable | Value or source |
| --- | --- |
| ACCOUNTIO_BACKEND_MODE | supabase |
| ENABLE_MOCK_DATA | false |
| ENABLE_DEMO_ACCOUNTS | false |
| NEXT_PUBLIC_APP_URL | https://accountio-lms-presentation.vercel.app |
| NEXT_PUBLIC_COMPANY_URL | https://accountio.ai |
| NEXT_PUBLIC_SUPABASE_URL | https://vyunvwgtnoluwcygfwua.supabase.co |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Approved project's publishable key |
| SUPABASE_SECRET_KEY | Sensitive server value for the same project |
| QR_SIGNING_SECRET | Sensitive server value shared across runtime instances |
| ENABLE_EXPERIMENTAL_COREPACK | 1 for the pinned [package manager](https://vercel.com/docs/package-managers) |

Vercel supplies NODE_ENV and VERCEL. Public settings require a rebuild. Do not copy .env.local, local TLS paths, owner setup inputs or database connection strings. The web runtime uses Supabase APIs. AI, separate application email and Redis were unconfigured at verification. Supabase Auth mail has separate provider settings.

## Protected V3 Preview

The real-mode [V3 preview](https://accountio-lms-presentation-bzlq46bs0-ashir-rehmans-projects.vercel.app/auth/signin) uses nine Preview-scoped variables. The backend mode, disabled mock and demo flags, canonical app and company URLs, and Supabase project and publishable key match Production. Vercel stores the server and QR keys as Secrets. Corepack is enabled for the build. Existing recovery and invitation email links use the public LMS. Keep authenticated preview access limited to authorized people because it works with real Accountio data.


All seven private buckets were verified by name and visibility. The first three serve this academic flow.

- lecture-materials, assignments, submissions
- certificates, research, exports, documents

Resource uploads allow up to 4 MiB. Assignment files share 3 MiB per request before base64 expansion. Keep text and attachments small to allow for [function payload overhead](https://vercel.com/docs/errors/FUNCTION_PAYLOAD_TOO_LARGE). Individual course restrictions may be smaller. Larger files need direct authorized uploads and finalization. Reports support scoped CSV and XLSX up to 5,000 rows. Asynchronous exports require a worker.

See [Supabase setup](SUPABASE_SETUP.md) for Auth URLs. After a configuration change, check the production health response, unauthenticated route rejection and all five role workflows without logging credentials.
