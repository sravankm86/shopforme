# Airtable v4.25 ↔ Postgres (7-Table Unified) Mapping

Bijective migration and adapter map linking the live 15-table Airtable base (`schema/wardrobe-base.schema.json`, v4.25) to the ultra-lean 7-core-table PostgreSQL schema (`schema/postgres.sql`).

**Non-breaking guarantee:** Existing Airtable bases and custom interface elements (`interface/source.tsx`, `interface/settings.tsx`) stay 100% operational. All Airtable workarounds stay isolated here until cutover to the hosted Postgres app.

---

## 1. 15 Airtable Tables → 7 Core Postgres Tables (+ `media_assets`)

| Airtable Table(s) (v4.25) | Postgres Target | Consolidation & Migration Rules |
| --- | --- | --- |
| *(base itself)* | `households` | 1 row per base (`airtable_base_id = app...`). |
| `Users` + `Config` + `Sizes` + `Brands` + `Budget Rules` *(5 tables)* | **`users`** (+ `media_assets`) | `User key` → `user_key`, `Name` → `display_name`, `Active` → `is_active`. Core `Config` keys (`outfit_repeat_cap_overall`, `outfit_repeat_cap_exempt_categories`, `person_reference_photos` mode, `home_location`) become typed columns; `Sizes`, `Brands`, and `Budget Rules` pack into validated `sizes`, `brands`, `budget_rules` JSONB arrays on `users`. `Config.Reference photos` → `media_assets(entity_type='user_reference')`. Dead legacy `Config` keys (`legacy.*`, `migration_validation`, `Swipe page`, `Dress layer`, `Repeat limits`) are dropped. |
| `Dressing Scenarios` + `Terms` *(2 tables)* | **`scenarios`** (+ SQL `ENUM`s) | ~52 framework `Terms` rows (`Category`, `Layer`, `Weather`, `Piece status`, `Rejection reason`, etc.) become native Postgres `ENUM`s — **`Terms` table disappears completely**. User `Occasion` `Terms` merge into `scenarios` (`icon`, `sort_order`, `maps_to_id`). Legacy scenario fields (`Goals`, `Constraints`, `Climate`, `Formality`, `Style DNA`, `Outfit target`, `Weather bands`) fold into `brief`, `target_outfits`, `weather_band`. |
| `My Wardrobe` + `Shopping Shortlist` *(2 tables)* | **`items`** + `item_scenarios` + `item_owners` + `media_assets` | **Unified garment entity:**<br>• `My Wardrobe` rows → `stage = 'ordered'` (if `Status = Unconfirmed` & `Acquisition status = Ordered`), `'archived'` (if `Returned`/`Outgrown`/`Passed on`/`Worn out`), else `'owned'`; `airtable_wardrobe_id = rec...`.<br>• `Shopping Shortlist` rows not yet promoted → `stage = 'archived'` (if `Status = Archived` or `Decision = Passed`), else `'watchlist'`, `was_watchlisted = true`; `airtable_watchlist_id = rec...`.<br>• **Promoted pairs** (where `My Wardrobe.Watchlist source` links a `Shopping Shortlist` row) collapse into **one single `items` row** with `was_watchlisted = true` and both `airtable_wardrobe_id` + `airtable_watchlist_id` set!<br>• `Photos`/`Images` → `media_assets(entity_type='item')`. `Price`/`Original price` → `price_cents`/`original_price_cents`. |
| `Outfits` *(1 table, 4 link arrays)* | **`outfits`** + `outfit_items` + `media_assets` | `No.` → `outfit_number`. `Wardrobe Items`, `Warm layer`, `Insulation`, and `Shopping picks` all normalize into `outfit_items(outfit_id, item_id, role)` (`base`\|`warm`\|`insulation`). Watchlist vs. live vs. broken outfit status is computed dynamically by `v_outfits_classified` from `items.stage`. `Watchlist origins` is retired (retained via `items.was_watchlisted`). `On-person image` → `media_assets(entity_type='outfit_tryon')`. Unrendered `Outfits.Notes` is dropped or archived cleanly. |
| `Rules` + `Styling Preferences` *(2 tables)* | **`policies`** | `Rules` (`Must` → `kind='must'`, `Limit` → `kind='limit'`; legacy `Prefer` → `kind='preference'`) and `Styling Preferences` (`kind='preference'`, preserving `source_quote` + `source_key`) unify into `policies`. Hard constraints are strictly filtered via `WHERE kind IN ('must','limit')`. |
| `Gaps` *(1 table, 21 cols)* | **`insights`** + `insight_resolvers` | Lean 9-attribute table; `Resolver pieces` → `insight_resolvers(insight_id, item_id)`. |
| `Decisions` + `Questions` *(2 tables)* + *(new managed agents)* | **`activity_log`** | `Decisions` → `kind='decision', status='logged'`; `Questions` → `kind='question', status='open'|'answered'|'dismissed'`; hosted managed-agent runs → `kind='agent_run'` with `job_name`, `payload`, and `input_tokens`/`output_tokens`. **Never loaded into agent prompts by default.** |

---

## 2. Eliminated Complexity & Airtable Workarounds

| Airtable v4.25 Complexity | Eliminated in 7-Table Postgres |
| --- | --- |
| 20 duplicated columns across `My Wardrobe` & `Shopping Shortlist` | Single `items` table with `item_stage` |
| `Promoting` state machine, `Watchlist source`, `Watchlist origins`, `physicalById` dedupe, `v2` vs `v3` try-on signatures | Purchasing a watchlisted item is 1 `UPDATE items SET stage = 'ordered'`; outfits auto-graduate via `v_outfits_classified` |
| 1.03 MB of inline attachment JSON (`Photos`, `Images`, `On-person image`) | Decoupled `media_assets` table (>90% smaller agent queries) |
| `Scoped key` JSON strings (~95 KB) & `Users` inverse link columns (~45 KB) | Native `UNIQUE` indexes + PostgreSQL Row-Level Security (`RLS`) |
| `Terms` table (92 rows of duplicated framework enums & Occasion metadata) | Postgres `ENUM` types + `scenarios` |
| 4 tiny config tables (`Config`, `Sizes`, `Brands`, `Budget Rules`) | Typed columns + validated JSONB collections on `users` |
| Unread `Decisions` (113 KB) & orphaned `Questions` (31 open, no UI) | Unified `activity_log` with indexed UI inbox for open questions & managed `agent_runs` |

---

## 3. Live Airtable v4.25 Scoping Rules (Active Until Cutover)

While running on Airtable v4.25:
- **Strictly single-owner tables** (`Users` must have length `1`, matching resolved active user): `Outfits`, `Rules`, `Budget Rules`, `Styling Preferences`, `Gaps`.
- **Shareable tables** (`Users` empty = global, `[current]` = personal, `[current, ...]` = shared): `My Wardrobe`, `Dressing Scenarios`, `Shopping Shortlist`, `Sizes`, `Brands`, `Decisions`, `Questions`, `Terms`, `Config`.
- **`Scoped key`:** Compact JSON `[sorted User keys, primary value]` (`[sorted User keys, Facet, Term]` for `Terms`). Refresh on create, rename, or scope change.
- **Token hygiene:** Pass `fields[]` projections on Airtable REST reads (`validation/ops.py`) to skip attachment fields, `Decisions`, and inverse links. Run `validation/ops.py export-check --base <BASE_ID>` before cutover.
