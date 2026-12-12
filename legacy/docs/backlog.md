# Implementation backlog

No schedules or paid services are enabled by this backlog. P0 work is independent of a custom application.

| Priority | Work | Acceptance criteria |
| --- | --- | --- |
| P0 | Map annual budget and configuration | Verified live mapping for allowance/year/currency/refund policy, usage limits, ranking and visualization preferences; accurate remaining-budget examples; no hardcoded values |
| P0 | Model target outfits and slots | Reuse existing structures where verified; candidate-to-multiple-slot and owned-garment relationships; complete versus aspirational looks distinguished |
| P0 | Model recommendation and feedback events | Stable identities, explicit decisions/timestamps, source evidence, purchase/return/retention links and preserved history; approved additive migration only if needed |
| P0 | Implement outfit-first recommendation workflow | F05 ranked small list shows owned reuse, gaps, distinct marginal outfits, exceptional products, duplicate/rejection checks, budget fit and uncertainties |
| P0 | Implement outcome metrics | F02 acceptance and 30-day retention formulas, cohorts/exclusions/unknowns and zero denominator behavior verified; no invented user metrics |
| P1 | Verify reference-based preview workflow | Current visualization preferences; actual wardrobe/product references supplied; faithful attributes and approximation labels; originals preserved |
| P0 | Load ChatGPT Work handoff | Instructions actually read via GitHub or uploads; destination tools discovered; read-only access report produced |
| P0 | Maintain verified Airtable access (schema and bounded samples succeeded in this environment) | Base-scoped authorized schema and record reads succeed without exposing secrets; permissions and network route documented |
| P0 | Reconcile schema counts and validate records (7 tables / 83 exported fields; 92 earlier reported) | Exported IDs/types/inverse links documented; 83-vs-92 discrepancy resolved; attachment structures and workflows inspected without publishing private data; proposed-vs-existing diff reviewed |
| P0 | Approve non-destructive migration | Minimal additive changes, field ownership, backup/recovery, dry-run examples and explicit approval recorded before mutation |
| P0 | Execute and verify operations using docs/airtable-tasks.md | Using approved existing fields, demonstrate owned-item intake, separate inspiration, shortlist decision, purchase and return; preserve records/attachments |
| Optional | Build custom read-only Airtable adapter if connected tools are insufficient | Uses inspected field IDs and pagination; handles rate limits/errors; fixture tests exercise unknown fields, links and attachments; live bounded read verified |
| P1 | Add approved idempotent writes | Dry-run diff before apply; replay creates no duplicates; manual edits and unknown values preserved; bounded batch failure/recovery tested |
| P1 | Model catalog and job ownership | Approved Airtable mapping for offers, variants, observations and jobs; stable keys and record/attachment budget documented |
| P1 | Re-evaluate source permissions | Current source documentation and allowed acquisition scope recorded per retailer; uncertain/restricted sources held; no bypasses |
| P1 | Verify bounded managed scanning pilot | User confirms Firecrawl setup and authorizes URL/page/credit limits; permitted extraction yields traceable facts; no writes by default; later real products from two brands needed for historical milestone; recovered code preserved if found |
| P1 | Add explainable manual recommendations | Each links owned garments/scenario, candidate evidence and uncertainty; approvals/dismissals retained; no invented compatibility |
| P2 | Monitoring pilot | Explicit authorization, source rate limits, bounded retries, idempotency, freshness/error reporting and spending limits; source failure preserves stock/history; no paid plan assumed |
| P2 | Supplier route evaluation | Recovered research labeled candidate-only; permission, coverage, licensing, pricing and sample quality verified before selection; no outreach without authorization |
| Future | Custom swipe UI / Outfit Studio | Separate product decision; no dependency for Airtable operations |
| Future | AI outfit previews | Actual owned garment photos used with permission; outputs labeled AI approximations; privacy/cost approval before use |
| Pending user setup | Firecrawl in ChatGPT Work | User configures service independently; verify destination tool functionality only after readiness confirmation and bounded scan authorization; no credit purchase or schedules assumed |
