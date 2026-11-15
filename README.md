# shopforme — Personal Style OS

A private, single-user men's wardrobe and shopping intelligence project.

## Current stack and status

GitHub stores instructions, documentation, and future automation code. Airtable is the source of truth for preferences, wardrobe, and shopping operations. No custom application or synchronization is implemented in this checkout. Next.js/Supabase, a swipe interface, and Outfit Studio are optional future work.

On November 15, 2026, the local checkout and remote had no commits or project files. The previously reported TypeScript catalog prototype and its research/evidence files were not found. Historical reports are retained as context, not current verification.

## Project guide

- [Agent instructions](AGENTS.md)
- [Product brief](docs/product-brief.md)
- [Architecture and data ownership](docs/architecture.md)
- [Airtable setup and proposed schema](docs/airtable-setup.md)
- [User-supplied Airtable schema audit](docs/airtable-schema-audit.md)
- [Exported Airtable field mapping](docs/airtable-field-mapping.md)
- [Prioritized implementation backlog](docs/backlog.md)
- [Verified status and blockers](docs/project-status.md)
- [Historical catalog and supplier findings](docs/catalog-history.md)

## Next steps

1. Reconcile the JSON export’s 83 fields with the earlier 92-field summary; inspect minimal authorized record/attachment samples using the working Airtable chat.
2. Inspect the existing base and agree on a non-destructive migration plan before changing it.
3. Establish manual wardrobe, shortlist, purchase, and return workflows using existing fields.
4. Add bounded, idempotent automation only after schema and source permissions are verified.

There are no dependency installation commands, application servers, or executable tests yet. Documentation checks do not establish Airtable or catalog operational readiness. No paid services or schedules are enabled. Firecrawl is inactive.
