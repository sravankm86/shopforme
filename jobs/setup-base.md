# Set up a new base

**Reads:** `schema/wardrobe-base.schema.json`, `setup/build_base.py` if you
run code, `interface/outfits-v2-spec.md` for the page.

Builds an empty base with every table and field the jobs need, from
`schema/wardrobe-base.schema.json`. Adding a person's pieces, scenarios and
rules is the next step (below).

## Option A: with an Airtable connector (no code)

1. Ask the person for the workspace and the base name ("Family - Wardrobe", or a clearly named staging base).
   Create the base, or use an empty one they made.
2. For each table in the schema file, in order: create the table with its
   primary field, then its non-link fields. Use the exact names, types,
   descriptions and choices.
3. Then create the link fields (they need both tables to exist).
4. Add the framework Terms in the schema file's `seed.Terms` (Strength,
   statuses, layers, weather bands and modes). Occasions come from the person later; garment categories are the nine shared values in model/taxonomy.md.
5. Seed the Config rows in `seed.Config` only if their keys do not already exist;
   keep any existing values, attachments and notes intact. Never seed personal photos.
6. Read the base schema back and compare it with the file. Report anything
   missing.

## Option B: with the script

`setup/build_base.py` does the same through the Airtable Web API.

```bash
export AIRTABLE_TOKEN=...   # the person's personal access token, never in chat
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Name - Wardrobe" --dry-run
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Name - Wardrobe"
```

The token needs `schema.bases:write` and `data.records:write`. Run with
`--dry-run` first; it prints every call without making it.

## Then ask the person

Everything personal goes in the base, never in this repo:

- **Occasions** they dress for, each indoor or outdoor: Terms, facet Occasion.
- **Weather bands**: the feels-like range for Hot and Cold
  (Terms, field Range).
- **Limits**: how often a piece may repeat and how many looks per occasion
  (Rules, Strength Limit). Other rules come up as they talk (job 5).
- **Styling preferences** (scenario × category × weather, original words and source links), per model/styling-preferences.md.
- **Sizes**, favourite **Brands**, **Budget Rules**.
- **Config** keys, one per row: `person_name`, `relationship` (self, child,
  partner), `managed_by`, `home_location`, `units` (F or C), `order_email`,
  `order_senders`, `last_order_scan`, `interface_url`, `schema_version`
  (set by the script; job 0 keeps it current), `person_reference_photos` (private
  attachments on the Config row; at least 3 authentic pictures needed for job 7),
  `outfit_repeat_cap_overall` (default 5 when unset),
  `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when
  unset; `[]` means nothing is exempt).

Create Users records with distinct immutable User keys. Link each personal Config row and all new records to the selected user. Only shared framework Terms and system versions may be seeded blank. Then fill the wardrobe with job 6 (from order mail) or job 1 (one at a time).

## The interface

Airtable's API can't create interfaces, so this step is by hand or through an
agent with interface tools: follow `interface/outfits-v2-spec.md` and `interface/design-principles.md`.

## Existing base

Never top up a v3 per-person base to 4.0 in place. Make a fresh staging base,
follow `setup/migrate_family.py`, validate each person and get cutover approval.
For an already-initialized v4 base only, use --base for additive schema setup. For 4.2 and 4.3, apply the scoped migrations in schema/CHANGES.md before verifying and advancing the version. Preserve all existing data and choices; verify new fields and link targets, build/publish the interface (4.4 has no schema migration; configure both entry points per the spec) and only then set global schema_version (script `--interface-published` on a verified existing base). Legacy blank watchlist status is interpreted without rewriting records. For 4.17 the script adds the missing `My Wardrobe.Status` choice `Out of style` and the Piece status term when they are absent. If it prints that the choice must be added by hand, add it before publishing. Do not rewrite existing wardrobe rows.

For 4.23 create Styling Preferences (including reciprocal links) and verify exact owner/scope/choices; backfill clear notes only for a person who authorizes it and reconcile future notes per the model. No UI rebuild required or source record changes. Verify before version advancement.

For 4.24, no data migration: test the shared card/feedback regression suite, build and publish both existing custom-element entry points, verify permission configuration, then advance versions.

For 4.25 add the new Dressing Scenarios fields, seed per-person repeat-cap Config and scenario defaults, build `dist/element.tsx` and `dist/settings-element.tsx`, publish Family wardrobe and the Settings page, then advance versions.

## Verify before reporting
Mandatory: apply the Job setup checklist in [model/execution-contract.md](../model/execution-contract.md). Fresh-read affected scoped records and protected baseline, report actual planned/written/verified counts, violations (zero or exact list), unresolved exceptions and where lasting decisions were captured. Failed/unavailable checks are incomplete, never reported as done.

For method-only releases with unchanged UI, verify the existing published interface remains the intended one and apply only the documented description/authorized rules changes; no needless rebuild or silent version bump. A changed field description must be verified against schema before applied/mirror advancement.
