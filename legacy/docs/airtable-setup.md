# Airtable setup and operating model

## Actual inspection status

Base: **Personal Style OS** (`appjH0Lt1KJNX7vlx`). The user supplied an audit and then a [schema JSON snapshot](../schema/personal_style_os_schema.json) from another chat. The [complete exported field mapping](airtable-field-mapping.md) covers 7 tables and 83 fields, with all table/field IDs, 4 attachment fields and two inverse relationships. Offline reference checks pass. The earlier audit claimed 92 fields; that discrepancy requires a fresh schema count, not invented missing fields.

Direct Airtable tools remain unavailable in this thread. No record/attachment read or base modification was performed here. Views, record formats and workflow conventions remain unchecked. Proposed fields below are not existing schema. Purchase/return/shortlist tables have no links; wardrobe-to-scenario relationships currently pass through Outfits.

## Secure access required

The Airtable plugin already works in another chat; no token is needed to obtain schema reports there. To execute direct integration here, expose an authorized Airtable connection in this thread, or optionally securely bind a personal access token with `schema.bases:read` and `data.records:read`, scoped to this base. A direct API implementation can use `AIRTABLE_TOKEN` from secure runtime settings; never paste it in chat. API destination: `api.airtable.com`; network access must be allowed if using that route. No credential or network configuration was changed in this task.

A redacted schema export can unblock mapping design, but does not verify live access or record behavior. Write scope (`data.records:write`) is unnecessary for inspection and should only be added for approved record operations. Schema changes require a separately approved migration and appropriate scope.

## Remaining inspection checklist

1. Retrieve base tables and record table IDs, field IDs, names, types, options, computed/read-only fields, and linked-table targets.
2. Inspect a minimal authorized sample for existing IDs, duplicates, links, statuses, formulas, and attachment object structures; keep private values out of Git/logs.
3. Review existing views and manual workflows with the user; identify field ownership and required inputs.
4. Produce a mapping diff, conflicts, backup/export and recovery plan, dry-run examples, and explicit migration approval before mutations.

## Proposed mapping for existing tables

| Reported table | Intended role | Candidate fields to reconcile |
| --- | --- | --- |
| My Wardrobe | Owned garments only | Stable item ID, category, brand, color, material, size/fit, actual photos, ownership status, purchase link, scenarios |
| Outfits | Combinations and their rationale | Linked owned garments, scenario, season, feedback, optional approximation-labeled preview |
| Style DNA | Preferences | Preference type/value, strength, provenance, explicit feedback, updated time |
| Dressing Scenarios | Context and gap priorities | Scenario, climate/season, dress expectations, linked outfits/items, priority |
| Purchase History | Transactions | Linked offer/variant, amount/currency, purchase date, retailer/order reference, owned-item link |
| Returns & Refunds | Return lifecycle | Linked purchase, reason, deadline, status, refund amount/currency, dates |
| Shopping Shortlist | Candidate decisions | Linked offer/variant, recommendation, approval/dismissal status/reason, checked time, purchase link |

Store only necessary personal/order information. Avoid duplicating sensitive payment data.

## Proposed additions, subject to inspection and approval

| Entity | Relationships and required concepts |
| --- | --- |
| Retailers / catalog sources | Retailer identity, approved acquisition method, permissions evidence/date, rate limit, source-access hold |
| Products | Brand/manufacturer identity, category, description/material with provenance, evidence for matching |
| Retailer offers | Linked product and retailer; source product ID, URL, name, image URL/permitted storage reference, first seen/last checked |
| Variants | Linked offer; source variant ID, raw color/size labels, source-reported availability and timestamp |
| Price observations | Linked variant/offer and job; currency, exact decimal amount, compare-at amount separately, observed time, source/event key |
| Recommendations / feedback | Linked owned items, scenario and candidate; rationale/evidence, uncertainty, user decision and reason |
| Inspiration | Images, original reference, permission/provenance, preference links; never implies ownership |
| Job activity / errors | Stable job ID, source, start/end, result, counters, bounded sanitized errors, last successful check |

Do not create these tables blindly. Existing fields/tables may already cover them. Price history must be appendable and replay-safe; compare-at price is a source claim, not proof of historical selling price. Evaluate Airtable record/attachment/API limits and account plan before choosing collection volume; do not purchase an upgrade.

## Manual workflows to map onto existing fields

- **Wardrobe intake:** add only owned garments, attach actual photos, record unknowns, link relevant scenarios.
- **Inspiration intake:** store separately with source references; update preferences only from explicit feedback or clearly labeled inference.
- **Shortlist review:** capture candidate URL and checked facts, relate to a gap/owned items, then approve, dismiss, or defer with a reason.
- **Purchase:** link the selected offer/variant and actual paid amount; create/link a wardrobe record only when ownership is confirmed.
- **Return:** link purchase, record deadline/status/refund and update ownership appropriately without deleting transaction history.
- **Refresh:** preserve last known facts when access fails and expose the failure/freshness; do not interpret failure as sold out.

These are proposed operations, not verified Airtable functionality.
