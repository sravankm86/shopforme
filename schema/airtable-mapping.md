# Airtable v4.25 ↔ Postgres Canonical Mapping

This document is the bijective adapter specification linking the live Airtable base (`schema/wardrobe-base.schema.json`, v4.25) to the canonical PostgreSQL schema (`schema/postgres.sql`).

**Non-breaking guarantee:** Existing Airtable bases and custom interface elements (`interface/source.tsx`, `interface/settings.tsx`) stay 100% operational. Every Airtable table, link array, and `Scoped key` workaround is isolated here so `model/ontology.md` and future hosted-app / managed-agent code remain storage-agnostic.

---

## 1. Table-Level Mapping

| Airtable Table (v4.25) | Postgres Target Table(s) | Migration Notes |
| --- | --- | --- |
| *(base itself)* | `households` | 1 row per Airtable base (`airtable_base_id = app...`). |
| `Users` | `users` | `User key` → `user_key`, `Name` → `display_name`, `Active` → `is_active`. Inverse link columns on Airtable `Users` are dropped. |
| `Config` | `user_settings` + `media_assets` | Typed columns replace KV rows (`repeat_cap_overall`, `repeat_exempt_cats`, `tryon_mode`, `email_sync_cursor`). `Reference photos` attachments move to `media_assets(entity_type='user_reference')`. Global `schema_version` / `repo_version` move to app/DB migrations. |
| `Terms` | SQL `ENUM`s + `scenarios` | ~52 fixed framework rows (`Category`, `Layer`, `Weather band`, `Piece status`, `Rejection reason`) become Postgres `ENUM`s. User `Occasion` rows merge into `scenarios` (`icon`, `sort_order`, `maps_to_id`). |
| `Dressing Scenarios` | `scenarios` | Merged with user `Occasion` `Terms`. `Target outfits` (fallback `Outfit target`) → `target_outfits`; `Repeat cap` → `repeat_cap`; `Weather band` → `weather_band`; `Active` + `Archived` → `is_active`, `archived_at`. |
| `My Wardrobe` | `wardrobe_items` + `wardrobe_item_scenarios` + `wardrobe_item_owners` + `media_assets` | `Price` → `price_cents` (`ROUND(price * 100)`). `Scenario preference` strings → FK rows in `wardrobe_item_scenarios`. `Photos` attachments → `media_assets(entity_type='wardrobe_item')`. Multi-user `Users` links → `wardrobe_item_owners`. |
| `Shopping Shortlist` | `watchlist_items` + `watchlist_item_scenarios` + `media_assets` | `Price` → `price_cents`, `Original price` → `original_price_cents`, `Currency` → `currency` (fallback: parse `Legacy Price` if present). `Images` → `media_assets(entity_type='watchlist_item')`. |
| `Outfits` | `outfits` + `outfit_pieces` + `outfit_watchlist_origins` + `media_assets` | `No.` → `outfit_number`. 4 link arrays (`Wardrobe Items`, `Warm layer`, `Insulation`, `Shopping picks`) normalize into `outfit_pieces(role)` (`base`, `warm`, `insulation`, `pick`). `Watchlist origins` → `outfit_watchlist_origins`. `On-person image` → `media_assets(entity_type='outfit_tryon')`. |
| `Rules` | `rules` | Structured JSON parameters move to `params JSONB`. `Supersedes` self-link → `supersedes_rule_id`. Sole owner enforced by `NOT NULL user_id` + RLS. |
| `Styling Preferences` | `styling_preferences` | Kept separate from `rules` so soft aesthetic context never conflates with hard `Must`/`Limit` constraints. |
| `Gaps` | `insights` + `insight_resolvers` | Renamed cleanly to `insights`. `Insight status` → `status`; `Resolver pieces` link array → `insight_resolvers`. |
| `Sizes` | `sizes` | `Category` + optional `Brand` FK + `Size` → `size_value`. |
| `Brands` | `brands` | `Favourite` → `is_favourite`. |
| `Budget Rules` | `budget_rules` | Limit amount → `max_price_cents` + `currency`. |
| `Decisions` | `decisions` | Append-only audit log with nullable FKs to target entities (`wardrobe_item_id`, `watchlist_item_id`, `outfit_id`, `rule_id`, `insight_id`). |
| `Questions` | `questions` | Open/answered clarifying questions with optional target FKs. |
| *(new in Postgres)* | `agent_runs` | Tracks managed-agent job executions, payloads, deterministic audit outputs, and token COGS inside the hosted app. |

---

## 2. Airtable-Specific Workarounds Retired in Postgres

| Airtable v4.25 Mechanism | Why Airtable Needed It | Postgres Replacement |
| --- | --- | --- |
| `Users` link array on all 14 tables | Airtable lacks row-level tenancy | `household_id` + `user_id` + PostgreSQL RLS policies |
| `Scoped key` JSON text (`[["u"],"key"]`) | Airtable lacks composite unique indexes | Native `UNIQUE` indexes + foreign keys |
| 4 parallel link fields on `Outfits` | Airtable has no edge attributes on links | `outfit_pieces(outfit_id, role, wardrobe_item_id \| watchlist_item_id)` |
| `Terms` table with 52 framework rows | Airtable lacks reusable typed enums | Postgres `CREATE TYPE ... AS ENUM` |
| Multi-select `Scenario preference` strings | Avoids extra join tables in Airtable UI | `wardrobe_item_scenarios` & `watchlist_item_scenarios` FK join tables |
| Inline attachment JSON on rows | Airtable stores media inside record fields | `media_assets` table (lightweight row queries; zero MB bloat) |
| `Legacy Price` text parsing | Airtable lacked `Original price` + `Currency` | `price_cents`, `original_price_cents`, `currency` (`CHAR(3)`) |

---

## 3. Airtable Ownership & Scoping Rules (Live Bases Only)

While running on Airtable v4.25:
- **Strictly single-owner tables** (`Users` must have length `1`, matching the resolved active user; blank or multi-user is an invalid-scope error): `Outfits`, `Rules`, `Budget Rules`, `Styling Preferences`, `Gaps`.
- **Shareable tables** (`Users` empty = global, `[current]` = personal, `[current, ...]` = shared): `My Wardrobe`, `Dressing Scenarios`, `Shopping Shortlist`, `Sizes`, `Brands`, `Decisions`, `Questions`, `Terms`, `Config`.
- **Identity & `Scoped key`:** Compact JSON `[sorted User keys, primary value]` (`[sorted User keys, Facet, Term]` for `Terms`). Refresh on create, rename, or scope change.
- **API token hygiene (`fields[]` projection):** Agents reading Airtable REST endpoints should pass `fields[]` to fetch only columns needed by the job and never read unreferenced attachment fields or inverse `Users` link arrays.
- **`validation/ops.py export-check`:** Runs deterministic migration-readiness checks against a live Airtable base (single-owner invariants, canonical 9 categories, non-empty required fields, mutually exclusive `Locked`/`Reject`, and orphaned links) before cutting over to Postgres.
