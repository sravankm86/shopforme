# Running Personal Style OS tasks on Airtable

For another user, follow [START_HERE](../START_HERE.md), confirm their session configuration, and map the live schema/types to these task roles. Never default to this owner’s IDs; text-field rules below describe the owner’s schema, not every base.

This is the operating runbook for agents working with base `appjH0Lt1KJNX7vlx`. Read the [field mapping](airtable-field-mapping.md) and [schema snapshot](../schema/personal_style_os_schema.json) before selecting fields. The snapshot is a user-supplied baseline, not a live connection or authorization to mutate data.

## Complete workflow requirements

Read [functional-spec.md](functional-spec.md) for F01 annual-budget accounting, F02 decision/retention events and exact metrics, F04 target/slot/configuration roles, F05 outfit-first ranking, F06 image previews and F08 feedback learning. The table patterns below describe existing-schema mechanics, not full product coverage. Missing durable mappings must be reported and designed before authorized persistence; do not overwrite Status/Reason to simulate immutable history. Follow [requirements-coverage.md](requirements-coverage.md) for acceptance checks.

## Start a task

1. Identify the requested outcome, relevant tables/records, whether reads or writes are needed, and how to verify completion. Infer routine details from existing records and the user's request; ask only for missing facts that prevent useful progress.
2. Discover the available Airtable tools in the current session. Prefer the connected plugin. A connection working in another chat does not establish access here. If tools are unavailable, finish independent planning/code work and state that live execution is blocked. A schema file does not provide authentication. Do not repeatedly request a token when the user prefers the plugin; secure API access is an optional route for future unattended code.
3. Read live schema metadata for the tables and fields required by the task, where the tool supports it. Compare stable IDs, types, link targets and inverse fields with the snapshot. Use IDs when supported; otherwise resolve exact names against live metadata and report that limitation. Never invent tool names or assume plugin write/schema capabilities.
4. Retrieve only relevant fields and records. Follow pagination and record the covered scope. A page or sample is not the entire wardrobe. Inspect text conventions, blanks and attachment shape as needed without logging personal data.
5. Perform read-only analysis immediately within the requested scope. For writes, determine whether the user's instruction already authorizes the concrete action. A request for documentation or a recommendation does not authorize Airtable writes. A clear request to add a specified item can authorize that scoped addition without another confirmation. Existing-data overwrite/deletion/rename, schema changes and bulk changes still require a concrete plan and explicit approval.
6. Before a permitted write, establish exact record IDs, fields and proposed values; read current values and preserve unrelated data. Re-read before writing to detect intervening edits; do not claim this is an atomic compare-and-swap. Apply only the requested diff and verify by reading back. Stop on conflicting edits or unclear matching.
7. Report the outcome, affected record IDs or Airtable links when available, checked scope, uncertainties and remaining actions. Never describe a proposal or attempted write as completed.

The historical 92-field summary versus 83-field export discrepancy must be reconciled, but it does not block a bounded read-only task whose needed live fields have been verified. Do not create nine hypothetical fields or require a whole-base migration before useful work.

## Supported task patterns using existing schema

| Task | Existing fields and behavior | Completion evidence |
| --- | --- | --- |
| Wardrobe inventory | My Wardrobe: Item, Brand, Category, Color, Size, Photos, Fabric Composition, Care Instructions, Notes; use record IDs as identity | Report coverage and unknowns; photos describe actual items only when ownership is established |
| Scenario outfit suggestions | Read Dressing Scenarios requirements and Outfits links; resolve Wardrobe Items records; keep Outfits.Scenario text separate from linked Dressing Scenarios | Explain suggestions from owned garments and scenario needs; distinguish existing outfits from new proposals |
| Save a requested outfit | Outfits: Outfit, Wardrobe Items, Dressing Scenarios, Notes, optionally user-specified Rating | Resolve exact garment/scenario IDs; create only when authorized; read back links; retain legacy text field unchanged |
| Learn style preferences | Style DNA: Reference, Images, Scenario, Rating, What I Like, What I Dislike, Color Tags, Texture Tags, Fit Tags, Source URL, Status | Separate explicit feedback from inference; images are inspiration, not owned garments; save only authorized feedback |
| Assess a shopping candidate | Shopping Shortlist: Product, Brand, Category, Color, Price, Currency, Product URL, Images, Style Score, Reason, Status, Last Checked | Explain evidence, wardrobe gap and unknowns; use current source checks only when allowed; no invented prices or scores |
| Add a requested shortlist item | Reuse those fields; inspect existing URL and relevant variant attributes before insertion | Avoid duplicate creation; preserve raw price/currency and established status/date conventions; read back new record |
| Record approval/dismissal | Shopping Shortlist.Status and Reason | Inspect existing vocabulary; write only the requested decision and preserve prior rationale; do not assume a new select option is required because Status is text |
| Record a requested purchase | Purchase History: Item, Brand, Product, Category, Color, Size, Order Date, Price, Currency, Retailer, Order Number, Status, Confidence, Notes, Product URL, Link Verification | Save only supplied/verified facts; do not infer purchase from shortlist approval; no automatic wardrobe addition without confirmed ownership and authorization |
| Review returns | Returns & Refunds: same 16 field names as Purchase History | Treat Price as raw Price, not refund amount; no native purchase link, return deadline, refund amount/date fields exist; explain missing facts instead of inventing them |

Table/field IDs for every row are in the mapping. Table names, item names and order numbers are not guaranteed unique identifiers. Style Score, Rating and Confidence have no verified scale. Do not assign numeric-looking values without an agreed convention.

## Read-only tasks that can start once tools are available

- Summarize wardrobe coverage by category/color and flag unknown data; state pagination coverage.
- Suggest outfits for a specified scenario using resolved owned-item records.
- Summarize explicit likes/dislikes from Style DNA without treating inspiration as ownership.
- Review shortlist candidates against owned garments and scenario requirements, without purchases or record mutations.
- Flag possible duplicate records or inconsistent text dates/prices for review; never auto-merge or normalize them.

## Values, links and attachment handling

Dates, prices, scores, statuses and ratings are mostly text. Preserve raw values; ambiguous dates/currencies remain unknown. For new entries inspect conventions and use explicit user/source facts. Do not convert existing fields, write zero for unknown money, or invent Last Checked timestamps for sources not checked. Keep decimal amounts exact and currency explicit in analysis; compare-at is not observed history.

Linked fields contain record references, not garment names. The connector's documented input format governs writes. Updating a link collection may replace it: read current links and preserve all unrelated links. Airtable maintains inverse links; avoid independently rewriting both sides. Use Outfits.Wardrobe Items rather than Garment References (legacy). Do not replace text Scenario with a link or delete either field.

Attachment fields can contain multiple objects. Read actual objects before manipulating them; preserve attachment IDs and other attachments. Never replace an attachment array casually. Do not copy images without permission, persist expiring URLs as durable identifiers, or send private photos to external AI services without authorization. The schema contains no attachment values.

## Retry and partial failure

Use bounded requests and source-specific limits. Retry safe reads with bounded backoff for documented transient failures and respect Retry-After. After an ambiguous write timeout, reconcile by reading before any retry; never blindly repeat record creation. No external idempotency-key field exists in this schema. If a unique match cannot be proven, stop and report the uncertainty. Do not claim exactly-once behavior or enable unattended bulk upserts without an approved stable-key design.

Multi-table writes are not a transaction. Plan ordered steps, retain private recovery context outside Git, verify each step and report partial completion. Do not automatically delete created records to simulate rollback without authorization. Source/access errors preserve last-known data; they never imply sold out, a refund, or removal from the wardrobe.

## Changes requiring a separate plan

Proposed purchase-to-wardrobe/return links, typed date/money companion fields, explicit ownership lifecycle, catalog offers/variants/history, inspiration separation changes, and job logs are not part of the current schema. Define a minimal additive migration, backup/recovery and dry-run validation, then obtain explicit approval. Do not create an extra database, schedules, paid services, or Firecrawl calls to run Airtable-only tasks. Managed scanning has a separate user-confirmed activation and bounded authorization flow in [the ChatGPT Work handoff](chatgpt-work-handoff.md).

## Task report template

- Request and operation: read-only analysis, authorized record change, or proposal.
- Access: plugin/API actually used, or unavailable; live schema check scope.
- Coverage: tables/fields read, pagination/sample limits; no credentials or unnecessary personal details.
- Result: findings or verified changes with record references; proposed suggestions clearly labeled.
- Validation: read-back result, uncertainties, partial failures and next action.

Operational details belong in Airtable or private task context. GitHub may retain sanitized schema, code, instructions and validation summaries, never personal records or photos. This runbook enables consistent execution when access is available; it does not assert that this thread has live Airtable access.
