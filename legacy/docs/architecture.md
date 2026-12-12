# Architecture

## Full product flow

Follow [functional-spec.md](functional-spec.md): current preferences/scenarios, wardrobe and annual budget → target outfits and missing slots → candidates mapped across slots → explainable ranked affordable purchases → separate review/purchase/return/retention events → acceptance and 30-day retention measurement → evidence-based preference updates. Requested reference-based previews support outfit decisions. Logical roles and missing mappings are listed in F04; none are silently created by this architecture.

## Responsibilities

| System | Owns | Does not own |
| --- | --- | --- |
| GitHub | Product requirements, agent instructions, schema mapping documentation, automation source, checks | Personal wardrobe records, credentials, private photos, operational job history |
| Airtable | Preferences, wardrobe, inspiration, scenarios, outfits, shopping decisions, purchases, returns | Source code or secrets |
| Future automation runtime | Read/validate inputs, perform authorized collection, normalize and idempotently persist results | A second independent source of truth |

Airtable also owns proposed catalog observations and job activity/error records once schema additions are approved. No separate database is introduced. Local JSON fixtures/caches may support testing or recovery but are not authoritative operational storage. Historical local JSON prototype persistence was not recovered.

## Managed scanning route

The preferred next operating route is ChatGPT Work coordinating connected Airtable and a user-configured managed scanner such as Firecrawl. GitHub remains the instruction source; Airtable remains the operational source of truth. See the [handoff](chatgpt-work-handoff.md). A dedicated Codex instance or custom scanner is not required for user-triggered tasks. Codex remains useful for repository/code changes. No runtime, authentication, functional scanning or background scheduler is established by documentation.

Managed extraction reduces infrastructure maintenance but leaves source permissions, identity/variant normalization, evidence quality, cost caps, historical observations and safe Airtable writes to the workflow. Recurring monitoring requires a separately approved scheduler and durable data model.

## Proposed flow

1. Read Airtable preferences, scenarios, and owned garments through inspected stable field mappings.
2. Record manual shopping candidates or collect from explicitly approved sources.
3. Normalize products, separate retailer offers, variants, and time-stamped observations.
4. Create explainable recommendations referencing owned items, scenario needs, evidence, and unknowns.
5. Record user approval/dismissal, shortlist, purchase, and return decisions in Airtable.
6. Write job outcomes, freshness, and failures without changing availability on a failed collection.

## Identity and synchronization

Preserve Airtable record IDs and document field IDs after inspection. Use retailer + source product ID for offers, offer + source variant ID for variants, and a stable collection/event key for observations. When source IDs are missing, define and review a conservative source-URL identity rule; do not silently merge records. Products across retailers require evidence such as verified manufacturer identifiers; similar names are insufficient.

Upserts must distinguish absent/unknown values from explicit changes. Replaying an input must not duplicate entities or price observations. Record original source URL/IDs, observation time, verification time, and job provenance. Manual corrections must not be overwritten by imports without a documented field-ownership policy.

## Safety and operations

Start with read-only inspection and dry-run diffs. Mutations require a reviewed mapping, minimal permissions, bounded batches, conflict handling, and recovery plan. Recurring jobs later require source-specific limits, bounded retries, idempotency, freshness/error reporting, and explicit spending limits. Credentials stay in secure runtime settings and never enter logs or Git.

Attachment URLs may expire: inspect actual Airtable attachment objects and permitted storage rights before designing reuse or ingestion. Do not assume external image URLs may be copied or permanently retained.
