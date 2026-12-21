# Munshi Tutor

Each role has an authorized Tutor page at its existing dashboard /ai route. Access uses the current Supabase session and agents.execute within the assigned role scope. A floating Ask Munshi Tutor link appears only in authenticated workspaces with that permission. The AI Munshi research product keeps its existing name.

The deployed assistant backend currently supports the development simulation only. That simulation retains per-user conversation history and draft confirmation. V3 makes the unavailable hosted chat explicit and avoids mounting the simulated composer in Supabase mode. Development chat includes a history search.

The database already contains AI sessions, messages, tool and usage tables. Production integration needs an approved provider and model, a reviewed persistence and authorization contract, request quotas, abortable streaming, ownership checks, and redacted monitoring. Send only the current user’s authorized learning context. Treat documents as untrusted input, exclude answer keys and confidential student records, and keep consequential actions outside the Tutor’s execution authority.

No provider request or credential usage was added. Hosted conversation storage, streaming, approved retrieval and provider acceptance remain pending.
