# shopforme — Personal Style OS

> **Version 2 (Dec 15, 2026) is the current version.** Start with
> [model/README.md](model/README.md): taxonomy, facets, ontology, rules, a
> database-neutral data model, the Airtable mapping, the jobs list, and the
> shared interface in [interface/](interface/README.md). Each person's own
> context lives in their Airtable base, not here. Where this file conflicts with
> `model/`, `model/` wins; the rest of this file is version 1 history.

Read the [complete functional specification](docs/functional-spec.md) and [constitution coverage checklist](docs/requirements-coverage.md) with CHATGPT.md for every project workflow. These include annual budgets, outfit-first ranking, decision history, metrics and image previews; documentation does not establish implementation.

A reusable instruction kit for a private, single-user wardrobe and shopping assistant powered by **ChatGPT + Firecrawl + Airtable**.

**New here? [Start here](START_HERE.md)** for account setup, your own Airtable base, file uploads, copyable prompts and troubleshooting. No local installation or dedicated cloud computer is needed for user-triggered plugin tasks. App availability and capability must be verified in your ChatGPT workspace.

The included Personal Style OS schema is the original owner’s example configuration. Other users must choose their own base and map its actual IDs. This repository is documentation and schema metadata; it is not a hosted service or an automatically connected app.

## Current stack and status

GitHub stores instructions, documentation, and future automation code. Airtable is the source of truth for preferences, wardrobe, and shopping operations. No custom application or synchronization is implemented in this checkout. Next.js/Supabase, a swipe interface, and Outfit Studio are optional future work.

On November 15, 2026, the local checkout and remote had no commits or project files. The previously reported TypeScript catalog prototype and its research/evidence files were not found. Historical reports are retained as context, not current verification.

## Move to ChatGPT Work

Start with the [ChatGPT Work handoff and copyable starter prompt](docs/chatgpt-work-handoff.md). Connect Airtable and, when ready, Firecrawl in the destination chat. Load the instructions through GitHub tools or upload the listed files. Begin with read-only access checks, then authorize a bounded managed scan. No dedicated cloud computer or custom scanner is required for this route; recurring monitoring still needs an explicitly configured scheduler and durable history.

## Quick links

- [ChatGPT instructions](CHATGPT.md)
- [Private session configuration template](docs/session-config-template.md)
- [Connection check](prompts/01-check-connections.md) → [scan one product](prompts/02-scan-product.md) → [save one reviewed candidate](prompts/03-save-candidate.md)
- [Plugin troubleshooting](docs/plugin-troubleshooting.md)

## Project guide

- [Agent instructions](AGENTS.md)
- [Airtable task runbook](docs/airtable-tasks.md)
- [Product brief](docs/product-brief.md)
- [Architecture and data ownership](docs/architecture.md)
- [Airtable setup and proposed schema](docs/airtable-setup.md)
- [User-supplied Airtable schema audit](docs/airtable-schema-audit.md)
- [Exported Airtable field mapping](docs/airtable-field-mapping.md)
- [Prioritized implementation backlog](docs/backlog.md)
- [Verified status and blockers](docs/project-status.md)
- [Historical catalog and supplier findings](docs/catalog-history.md)

## Working with Airtable

Use the [task runbook](docs/airtable-tasks.md) to inspect wardrobe records, suggest outfits, analyze preferences, review shopping candidates, and perform specifically authorized record updates. Prefer the connected Airtable plugin; live access must be available in the executing chat. The exported schema provides stable mappings, not authentication.

Start with a bounded task such as “Suggest three office outfits using garments I own; do not change records.” An authorized read of the relevant live fields and records is required before making personalized claims. Catalog monitoring, schema migrations and paid services are not prerequisites.

## Next steps

1. Verify the live fields required by the chosen task and inspect relevant records/attachment structures.
2. Execute the requested analysis or explicitly authorized record changes, then verify and report results.
3. Reconcile the export’s 83 fields with the earlier 92-field summary separately; do not invent missing fields.
4. Plan and approve any necessary schema additions before implementing them.

There are no dependency installation commands, application servers, or executable tests yet. Documentation checks do not establish Airtable or catalog operational readiness. No paid services or schedules are enabled. Firecrawl tools were discovered in this environment; functional extraction remains untested. The handoff documents bounded activation.
