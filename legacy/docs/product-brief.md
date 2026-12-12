# Product brief

Personal Style OS is a private personal stylist, wardrobe architect and shopping intelligence assistant. Its primary output is a small ranked list of purchases justified by the desirable outfits they enable, current style/scenario needs, confirmed owned garments and the remaining fixed annual wardrobe budget. Existing garments and a no-purchase outcome take priority when they satisfy the need.

The complete shared requirements and workflow rules are in [functional-spec.md](functional-spec.md); all 11 constitution sections are mapped to acceptance evidence in [requirements-coverage.md](requirements-coverage.md). Read both before executing workflows.

## Product outcomes

- Maintain confirmed-owned inventory/photos, separate inspiration, evidence-based preferences and current dressing scenarios.
- Plan complete or aspirational target outfits with explicit garment slots; connect owned items and candidate products to those requirements.
- Discover permitted product facts with source/freshness evidence and bounded usage; favor quality, fit, versatility and marginal outfit value over discounts or volume.
- Rank purchase options and bundles within the verified annual budget; never hardcode budgets, weights, scenarios or favored retailers.
- Preserve recommendations, explicit decisions, purchases, returns and retention events independently; learn from all feedback without erasing history.
- Measure Suggestion Acceptance Rate and 30-Day Suggestion Retention Rate exactly as specified in F02; count distinct desirable outfits enabled as secondary value.
- Provide requested AI outfit previews using actual supplied references, current visualization preferences and clear approximation labels.

## Boundaries and readiness

Airtable is authoritative for all personal operational state. GitHub stores generic instructions/code/schema metadata. No automatic purchases, unrelated paid work, subscriptions, schedules or schema changes are authorized by the specification. No custom UI, Supabase database or scanner infrastructure is required for user-triggered plugin workflows.

The checkout contains instructions and schema metadata, not an executable application. Existing Airtable tables support bounded manual wardrobe workflows; missing budget/configuration, target/slot, recommendation-event and catalog-history mappings prevent claims of complete durable functionality. Previews are a specified capability whose tool/reference workflow remains untested. Current verification belongs in [project status](project-status.md). The historical two-brand catalog milestone is a supporting technical milestone, not the project's success metric.
