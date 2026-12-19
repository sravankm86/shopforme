# Set up a new base

**Reads:** `schema/wardrobe-base.schema.json`, `setup/build_base.py` (if using code), `interface/outfits-v2-spec.md` + `interface/design-principles.md` (for UI).

Builds an empty shared family base from `schema/wardrobe-base.schema.json`.

## Option A: Airtable connector (no code)

1. Ask for workspace and base name (`"Family - Wardrobe"`, or a named staging base). Create or use an empty base.
2. Create tables in schema order: primary field first, then non-link fields (exact names, types, descriptions, choices).
3. Create link fields once all target tables exist.
4. Seed framework `Terms` from `seed.Terms` (Strength, statuses, layers, weather bands, modes). Occasions come from each person; garment categories are the nine shared values in `model/taxonomy.md`.
5. Seed `seed.Config` rows only if missing; preserve existing values/attachments/notes; never seed personal photos.
6. Read schema back, compare against `schema/wardrobe-base.schema.json`, and report gaps.

## Option B: Script (`setup/build_base.py`)

See `setup/README.md` for `AIRTABLE_TOKEN` scopes and commands (always run `--dry-run` first).

## Initial per-person setup (in the base, never in this repo)

Create `Users` rows with distinct immutable `User key`s. Link all personal rows (including personal `Config`) to the user; only shared framework `Terms` and global `schema_version` / `repo_version` stay blank-Users:
- **Occasions** (indoor/outdoor): `Terms` (`Facet = Occasion`) and `Dressing Scenarios` (`Icon`, `Brief`, `Weather band`, `Target outfits`, `Repeat cap`, `Active`, `Sort order`).
- **Weather bands**: feels-like `Range` for `Hot` and `Cold` (`Terms`).
- **Limits & rules**: `Rules` (`Strength = Limit/Must`) and scoped `Styling Preferences` (`model/styling-preferences.md`).
- **Sizes**, favourite **Brands**, **Budget Rules**.
- **Config** keys: `person_name`, `relationship` (`self`, `child`, `partner`), `managed_by`, `home_location`, `units` (`F`/`C`), `order_email`, `order_senders`, `last_order_scan`, `interface_url`, `person_reference_photos` (≥3 authentic photos for job 7), `outfit_repeat_cap_overall` (default `5`), `outfit_repeat_cap_exempt_categories` (default `["Shoes"]`; `[]` = none).

Fill the wardrobe with job 6 (order scan) or job 1 / job 9 (single item).

## Interface

Airtable's API cannot create interfaces; install manually or via interface tools per `interface/outfits-v2-spec.md`, `interface/insights-spec.md`, and `interface/design-principles.md`.

## Existing base upgrades

- Never top up a v3 per-person base to v4 in place; provision a fresh staging base and follow `setup/family-migration.md`.
- For an existing v4 base, run `setup/build_base.py --base appXXXX` (additive only; never renames or deletes), apply any version-specific migration steps in `schema/CHANGES.md` (or `schema/CHANGELOG_ARCHIVE.md` for bases older than 4.25), verify schema/choices/interface, and only then advance global `schema_version` (and `repo_version` mirror) via `--interface-published`.
- For method-only releases with unchanged UI, verify the deployed interface matches intent and skip needless rebuilds.

Verify: Setup checklist in `model/execution-contract.md` (fresh-read schema, fields, choices, permissions, versions; report counts).
