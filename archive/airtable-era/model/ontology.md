# Domain Ontology (Storage-Agnostic, 7-Entity Core)

Canonical entities, relationships, invariants, and lifecycles for ShopForMe — independent of storage engine.
- **Canonical 7-table SQL implementation (3NF + RLS + managed agents):** [`../schema/postgres.sql`](../schema/postgres.sql)
- **Live Airtable v4.25 adapter & 15→7 migration map:** [`../schema/airtable-mapping.md`](../schema/airtable-mapping.md)
- **Shared TypeScript domain DTOs:** [`../interface/lib/domain.ts`](../interface/lib/domain.ts)

---

## 1. App-Level vs Tenant-Level Separation

| Boundary | Owned by | Examples |
| --- | --- | --- |
| **App-level (Repo / SQL Enums)** | Application code & migrations | 9 `garment_category` values, 5 `garment_layer` values, `weather_mode`, `item_stage`, `piece_status`, `outfit_role`, `rejection_reason` (§10), `policy_kind`, `insight_status`, `activity_kind`, shared rules/validation (`model/*.md`, `validation/`). |
| **Household-level (Tenant DB)** | Household (`household_id`) | `users`, explicitly shared `scenarios` and `items`. |
| **User-level (Strictly single-owner)** | Individual (`user_id`) | User settings/profile (`sizes`, `brands`, `budget_rules`, repeat caps), `outfits`, `policies`, `insights`, `activity_log` (decisions, questions, managed agent runs), personal `items`, `media_assets`. |

---

## 2. The 7 Core Entities (+ `MediaAsset`)

| # | Entity | What it represents | Ownership |
| --- | --- | --- | --- |
| 1 | **User** *(in `Household`)* | Person with immutable `user_key`, `display_name`, `is_active`, typed settings (`default_currency`, `repeat_cap_overall`, `repeat_exempt_cats`, `tryon_mode`, `home_location`), and structured profile collections (`sizes`, `brands`, `budget_rules`). | Household |
| 2 | **Scenario** | Reason to dress (`Standing`, `Trip`, `One-off`) with `name`, `slug`, `icon`, `brief`, `weather_band` (`Hot`/`Cold`/`Both`), `target_outfits` (default 15), `repeat_cap` (default 3), `sort_order`, `is_active`, `archived_at`, and optional retired alias redirect (`maps_to_id`). | Personal or shared |
| 3 | **Item** | Unified garment or pair of shoes across its full lifecycle via **`stage`**: `watchlist` → `ordered` → `owned` → `archived`. Carries identity (`brand_name`, `name`, `category`, `layer`, `color`, `size_label`, `weather_mode`), pricing (`price_cents`, `original_price_cents`, `currency`), acquisition (`purchased_on`, `order_ref`, `status`), watchlist judgment (`decision`, `recommendation`, `reason`, `was_watchlisted`), rejection feedback, and scenario tags. | Personal or explicitly shared |
| 4 | **Outfit** *(+ `OutfitItem`)* | Numbered (`outfit_number`, person-local) combination for exactly one `Scenario`, composed via `OutfitItem(role: base \| warm)` links to `Item`. Carries exclusive `is_locked` / `is_rejected` flags, `reject_reason` (contextual note on live looks), `is_retired`, and `tryon_signature`. | Single user |
| 5 | **Policy** | Scoped styling directive partitioned strictly by **`kind`**: hard practical constraints (`must`, `limit` with structured `params` and `supersedes_policy_id`) vs. soft expressed aesthetic context (`preference` with `source_quote` and `source_key`). Hard constraints and soft preferences are never conflated. | Single user |
| 6 | **Insight** | Evidence-backed wardrobe need/risk (`Open`/`Accepted`/`Rejected`/`Closed`) with `problem`, `solution`, `evidence`, optional scenario/category/layer/weather scope, and explicit `resolver` Item links (Airtable name: `Gaps`). | Single user |
| 7 | **Activity** | Unified append-only record partitioned by **`kind`**: `decision` (audit log), `question` (actionable user inbox item), and `agent_run` (hosted managed-agent execution, audit output, and token COGS). Never loaded wholesale into agent prompts. | Single user |
| + | **MediaAsset** | Decoupled image record (`user_reference`, `item`, `outfit_tryon`) with `storage_url`, `thumbnail_url`, `sort_order`, `is_primary`, `is_generated` — keeps row queries lightweight. | Matches parent entity |

---

## 3. Entity Relationships

```mermaid
erDiagram
    HOUSEHOLD ||--o{ USER : contains
    USER ||--o{ SCENARIO : defines
    USER ||--o{ ITEM : owns_or_tracks
    USER ||--o{ OUTFIT : wears
    USER ||--o{ POLICY : states
    USER ||--o{ INSIGHT : reviews
    USER ||--o{ ACTIVITY : logs

    OUTFIT }o--|| SCENARIO : occasion
    OUTFIT ||--|{ OUTFIT_ITEM : composed_of
    OUTFIT_ITEM }o--|| ITEM : "base | warm"
    ITEM }o--o{ SCENARIO : preferred_for
    INSIGHT }o--o{ ITEM : resolved_by
    POLICY |o--o| POLICY : supersedes
```

---

## 4. Validity Invariants (What Makes a Valid Outfit)

Every live or tentative outfit must satisfy all rules in [`rules.md`](rules.md):
1. **Required base:** ≥1 `Base` item and ≥1 `Shoes` item, except `Home` looks which need no shoes (`R-L1`).
2. **Role alignment:** `base` holds `Base`/`Shoes`/`Dress Jacket`; `warm` holds `Warm` (`R-L2`). (`Insulation` is retired — functional gear, not dress styling.)
3. **Weather & Occasion are separate attributes (on both pieces and outfits):** Every piece has `weather_mode` (`Hot`/`Cold`/`All`) and `scenario_ids` (occasion preferences; **empty = OK with any occasion**). Every outfit has an `occasion` (`scenario_id`) and a `weather_mode` (`Hot`/`Cold`/`All`). A piece's `weather_mode` must include the outfit's `weather_mode` (`All` includes both `Hot` and `Cold`; mixed `Hot`+`Cold` exclusive bases are invalid, `R-W3`). Cold outfits include a `Warm` layer.
4. **Occasion eligibility:** If a piece has non-empty `scenario_ids`, the outfit's `occasion` (`scenario_id`) must be included in it; **empty `scenario_ids` means OK with any occasion** (`R-S1`).
   - **AI outfit creation:** Strictly enforces both weather and occasion rules.
   - **User outfit creation/edit:** User may select any owned/confirmed piece; weather or occasion mismatches show a warning, and the user can still save.
5. **Lifecycle & status eligibility:** Every non-watchlist item is `stage IN ('owned', 'ordered')`, `NOT is_rejected`, and `status IN ('Kept', 'Unconfirmed')` (confirmed `ordered` only); `Out of style` and `archived` items are never styled (`R-L4`).
6. **Repeat caps & hard policies:** No non-exempt item exceeds per-scenario or overall limits (`R-R1`–`R-R3`), and every active scoped `Policy(kind = 'must')` passes (`R-S2`).
7. **Exclusive judgment:** `NOT (is_locked AND is_rejected)`.

---

## 5. Derived Concepts & Lifecycles

- **Tentative (watchlist) look:** Any outfit linked to ≥1 `Item` with `stage = 'watchlist'`. Buying that item updates `items.stage` (`watchlist` → `ordered` or `owned`) in place — every locked outfit graduates automatically into live Outfits with zero record copying. *(In Airtable v4.25, this transition uses `model/watchlist.md`'s two-table purchase transfer.)*
- **Live look:** `NOT is_rejected AND NOT is_retired AND NOT is_tentative AND NOT is_broken`.
- **Broken look:** Links any `Item` that is `archived`, `is_rejected`, or leaves `('Kept', 'Unconfirmed')` (e.g., `Out of style`, `Returned`, `Worn out`, `Outgrown`, `Passed on`). Never treated as valid/live, never shown on the Outfits page, and never counted toward repeat caps or scenario targets.
- **Piece usage:** Count of distinct live outfit IDs per user referencing an `Item` across all roles (`base`/`warm` counted once per outfit; `insulation` is retired).
- **Rejection boundaries:** Rejecting an outfit never rejects its items; rejecting an item marks linked outfits `is_broken` (invalidating them from live styling) without deleting history. Only explicit user judgment sets or clears rejection feedback (`model/taxonomy.md` §10).
- **Allowed vs forbidden inference:** Agents may propose/derive `layer` (from category), `short_name`, collage crop/cutout, `insights`, and watchlist candidates. Agents must **never** infer as fact: `weather_mode` from a photo, size/fit, kept-vs-returned status, or hard `Policy(kind IN ('must','limit'))` from taste.

---

## 6. Item Lifecycle & Downstream Impact on Derivative Artifacts

Every transition on an `Item` propagates deterministically to its derivative artifacts so invalid looks or stale AI outputs never leak into active UX or planning:

| Item Transition | `items` state | Linked `Outfits` | `MediaAsset` (`outfit_tryon`) | `Insights` / `AI Telemetry` |
| --- | --- | --- | --- | --- |
| **Enter watchlist** | `stage = 'watchlist'` | Tentative looks only (shown solely inside that watchlist item's detail view; excluded from main Outfits list, wardrobe piece detail, and repeat caps) | Optional tentative try-on | Auto-runs `judge_watchlist` (idempotent per item + judged-field hash); always generates 2 best looks |
| **Watchlist → Purchased** | `stage IN ('ordered', 'owned')`, `was_watchlisted = true` | Tentative looks auto-graduate in place to live looks (shown everywhere and count toward caps) | Existing try-on stays valid if composition unchanged | Logs `bought` outcome on latest judgment |
| **Watchlist → Passed** | `decision = 'Passed'`, `is_rejected = true` | Non-locked linked tentative looks marked `is_retired = true` | Hidden with retired outfit | Logs `passed` outcome on latest judgment |
| **Owned/Ordered → Returned** | `status = 'Returned'`, `stage = 'archived'` | **All** linked outfits (including locked ones) marked `is_retired = true`, `is_locked = false`; excluded from Outfits page, Explore, repeat caps, and `v_outfits_classified.is_live` | Historical images retained in DB/R2 only; hidden from active UX | History preserved; item never restyled or recommended again |
| **Owned → Retired / Outgrown / Worn out / Out of style** | `stage = 'archived'` and/or `is_rejected = true` | Marked `is_broken = true` dynamically (`is_live = false`); excluded from Outfits page, repeat caps, and new generations | Historical images retained; hidden from active UX | History preserved; `Insights` resolver links remain historical |
| **Try-on Generated / Regenerated (Fix)** | Unchanged | Composition & `is_locked` preserved; `tryon_signature` updated to latest snapshot | Generates one try-on per layer (`Base` at `sort_order = 0`, and `Warm` at `sort_order = 1` when present). Regenerating demotes older try-ons **for that layer** to `is_primary = false`; UX shows **only one latest try-on per layer**. Older images stay privately in DB/R2 for fix-chain provenance and evals | New `ai_runs` (`trigger = 'fix'` on repairs) + `ai_outputs` (`parent_output_id`, `attempt_number`, `layer`) + `fix_requested` feedback event |
| **Judged field edited on watchlist** | `price_cents`, `category`, `layer`, `color`, or `scenario_ids` changed | Previous judgment superseded; new looks linked on re-judge | Unchanged unless outfit composition changes | Triggers idempotent auto re-judge; editing notes/name does not re-judge |

**Cross-page UX consistency rule:** Filters on collection pages (Outfits, Wardrobe, etc.) stay collapsed behind a single `Filters` button opening a filter sheet (with a `•` dot when active). Any exception requires explicit owner approval.
