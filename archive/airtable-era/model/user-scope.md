# User scope contract

Canonical multi-tenant user scoping, single-owner vs shareable entity rules, and per-user counting live in [`../CORE_CONTRACT.md`](../CORE_CONTRACT.md) §2.

- **Airtable v4.25 mechanics** (`Users` link arrays, `Scoped key` JSON format, `Config` precedence, `Terms` overrides, `Outfit No.` allocation): see [`../schema/airtable-mapping.md`](../schema/airtable-mapping.md) §3.
- **PostgreSQL mechanics** (`household_id`, `user_id`, Row-Level Security policies): see [`../schema/postgres.sql`](../schema/postgres.sql) §10.
