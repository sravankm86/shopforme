# Agent instructions

## Start here

Read README.md, docs/project-status.md, docs/architecture.md, and docs/backlog.md. Inspect the actual checkout, Git status, branches, remotes, and applicable instructions before working. Use the existing checkout: cloud tasks are already isolated; do not create a worktree unless explicitly requested. Preserve user changes, research, and any recovered prototype files.

## Current scope

Use GitHub for instructions and automation code; use Airtable for operational data. Prioritize documentation and Airtable workflows. A custom UI, Next.js/Supabase, AI previews, and broad catalog collection are optional future work. Do not introduce another operational database silently.

## Data and access

- Base: Personal Style OS, appjH0Lt1KJNX7vlx. A user-supplied schema audit is recorded in docs/airtable-schema-audit.md. The subsequent JSON export and docs/airtable-field-mapping.md supply 7 tables / 83 field IDs; an earlier 92-field claim remains unresolved. No live query was performed here; do not invent omitted fields or treat proposals as existing.
- Check connector availability and secure binding names/presence before requesting access. Never print credentials or ask for secret values in chat.
- Inspect actual tables, field IDs/types, links, attachment structures, and relevant records before implementing synchronization.
- Do not delete, rename, overwrite, or bulk-change Airtable data without a concrete migration plan and explicit approval. Preserve attachments and workflows.
- Keep wardrobe ownership separate from inspiration. Never infer ownership from an image.
- Keep personal records/photos and generated evidence out of Git. Retain source references in Airtable.

## Automation rules

Use stable identifiers, idempotent upserts, variant-level observations, decimal-safe money, atomic local writes if needed, bounded retries, source-specific rate limits, and visible freshness/error states. A source failure must never mark an item sold out or delete records. Keep separate retailer offers; match products across retailers only with evidence. Compare-at prices are not observed price history.

Check current source permissions, robots rules, rate limits, and licensing before collection. Do not bypass authentication or anti-bot protection. Historical accessible endpoints do not establish permission or complete coverage. Keep TLS and integrity verification enabled.

Firecrawl is inactive: do not call it, renew credits, or enable paid services. Do not enable scheduled jobs, purchases, or subscriptions without authorization. Do not contact suppliers or other people without explicit authorization.

## Delivery

Distinguish proposed features, historical reports, current tests, live checks, and operational readiness. Read package manifests before running historical commands. Run meaningful existing checks when code is present; do not invent test passes. Document blockers precisely. Commit only scoped files; inspect staged changes and remote state before pushing; never force-push or overwrite remote work. Do not publish cloud-environment configuration as part of this task.
