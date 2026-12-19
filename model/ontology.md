# Domain Ontology (Storage-Agnostic)

Canonical entities, relationships, invariants, and lifecycles for ShopForMe — independent of storage engine.
- **Canonical SQL implementation (3NF + RLS + managed agents):** [`../schema/postgres.sql`](../schema/postgres.sql)
- **Live Airtable v4.25 adapter & legacy field mapping:** [`../schema/airtable-mapping.md`](../schema/airtable-mapping.md)
- **Shared TypeScript domain DTOs:** [`../interface/lib/domain.ts`](../interface/lib/domain.ts)

---

## 1. App-Level vs Tenant-Level Separation

| Boundary | Owned by | Examples |
| --- | --- | --- |
| **App-level (Repo / SQL Enums)** | Application code & migrations | 9 `garment_category` values, 5 `garment_layer` values, `weather_mode` (`Hot`/`Cold`/`All`), `piece_status`, `acquisition_status`, `watchlist_status`, `rejection_reason` (§10), `rule_kind`, `insight_status`, shared styling/validation logic (`model/*.md`, `validation/`). |
| **Household-level (Tenant DB)** | Household (`household_id`) | `users`, explicitly shared `scenarios`, `brands`, and `wardrobe_items`. |
| **User-level (Strictly single-owner)** | Individual (`user_id`) | `user_settings`, `outfits`, `rules`, `styling_preferences`, `insights`, `watchlist_items`, `sizes`, `budget_rules`, `decisions`, `questions`, `media_assets` (reference photos / try-ons), `agent_runs`. |

---

## 2. Core Entities

| Entity | One record per | Ownership |
| --- | --- | --- |
| **Household** | Family / tenant workspace | Tenant root |
| **User** | Person with immutable `user_key`, `display_name`, `is_active` | Household |
| **UserSettings** | Typed per-user configuration (currency, repeat caps, exemptions, try-on mode, sync cursors) | Single user |
| **Scenario** | Reason to dress (`Standing`, `Trip`, `One-off`) with `icon`, `brief`, `weather_band` (`Hot`/`Cold`/`Both`), `target_outfits` (default 15), `repeat_cap` (default 3), `sort_order`, `is_active`, `archived_at`, optional retired alias redirect | Personal or shared |
| **WardrobeItem** | Physical garment or pair of shoes owned/ordered/historical, with `category`, `layer`, `weather_mode`, `status`, `acquisition_status`, `price_cents`, `currency`, `order_ref`, optional `source_watchlist_id`, and scenario tags | Personal or explicitly shared |
| **WatchlistItem** | Candidate product (brand + style + color + size) with `price_cents`, `original_price_cents`, `currency`, `status`, `decision`, `recommendation`, `reason`, `rejection_reasons`, and preferred scenarios | Single user |
| **Outfit** | Numbered (`outfit_number`, person-local) combination for exactly one `Scenario`, with exclusive `is_locked` / `is_rejected` flags, `reject_reason` (contextual note on live looks), `is_retired`, and `tryon_signature` | Single user |
| **OutfitPiece** | Normalized edge linking an `Outfit` to either a `WardrobeItem` (`role`: `base`, `warm`, `insulation`) or a `WatchlistItem` (`role`: `pick`) | Inherited from Outfit |
| **Rule** | Hard practical constraint (`Must` or `Limit`) with structured `params`, `source_quote`, `status`, and optional `supersedes_rule_id` | Single user |
| **StylingPreference** | Expressed soft aesthetic context scoped by Scenario × canonical Categories × Weather, grounded in exact quote + `source_key` (never conflated with hard `Rules`) | Single user |
| **Insight** | Evidence-backed wardrobe need/risk (`Open`/`Accepted`/`Rejected`/`Closed`) with `problem`, `solution`, `evidence`, and explicit `resolver` WardrobeItems (Airtable name: `Gaps`) | Single user |
| **Brand / Size / BudgetRule** | User-scoped brand preferences (`is_favourite`), category/brand fit sizes, and spending limits (`max_price_cents`) | Brand shared/personal; Size & Budget single user |
| **Decision / Question** | Append-only decision audit log (with target entity refs) and open/answered clarifying questions | Single user |
| **MediaAsset** | Decoupled image record (`user_reference`, `wardrobe_item`, `watchlist_item`, `outfit_tryon`) with `storage_url`, `sort_order`, `is_primary` | Matches parent entity |
| **AgentRun** | Hosted managed-agent execution record (`job_name`, `trigger_source`, `status`, `input_payload`, `output_summary`, `audit_result`, token usage) | Single user |

---

## 3. Entity Relationships

```mermaid
erDiagram
    HOUSEHOLD ||--o{ USER : contains
    USER ||--|| USER_SETTINGS : configures
    USER ||--o{ SCENARIO : defines
    USER ||--o{ WARDROBE_ITEM : owns
    USER ||--o{ WATCHLIST_ITEM : tracks
    USER ||--o{ OUTFIT : wears
    USER ||--o{ RULE : states
    USER ||--o{ STYLING_PREFERENCE : expresses
    USER ||--o{ INSIGHT : reviews
    USER ||--o{ AGENT_RUN : triggers

    OUTFIT }o--|| SCENARIO : occasion
    OUTFIT ||--|{ OUTFIT_PIECE : composed_of
    OUTFIT_PIECE }o--o| WARDROBE_ITEM : "base | warm | insulation"
    OUTFIT_PIECE }o--o| WATCHLIST_ITEM : pick
    WARDROBE_ITEM }o--o| WATCHLIST_ITEM : promoted_from
    WARDROBE_ITEM }o--o{ SCENARIO : preferred_for
    WATCHLIST_ITEM }o--o{ SCENARIO : preferred_for
    INSIGHT }o--o{ WARDROBE_ITEM : resolved_by
    RULE |o--o| RULE : supersedes
```

---

## 4. Validity Invariants (What Makes a Valid Outfit)

Every live or tentative outfit must satisfy all rules in [`rules.md`](rules.md):
1. **Required base:** ≥1 `Base` piece and ≥1 `Shoes` piece, except `Home` looks which need no shoes (`R-L1`).
2. **Role alignment:** `base` role holds `Base`/`Shoes`/`Dress Jacket`; `warm` holds `Warm`; `insulation` holds `Insulation`; `pick` holds active `WatchlistItem` (`R-L2`).
3. **Weather compatibility:** Base and shoes match the target `Hot` or `Cold` mode (`All` fits both; mixed `Hot`+`Cold` exclusive bases are invalid, `R-W3`). Optional `warm`/`insulation` layers are checked independently.
4. **Scenario eligibility:** Every linked piece allows the outfit's `Scenario` via its scenario tags (`R-S1`; blank = untagged, ineligible without an explicit documented exception).
5. **Status eligibility:** Every owned piece is `Kept` (or confirmed `Unconfirmed`+`Ordered`); `Out of style` and non-owned statuses are ineligible (`R-L4`).
6. **Repeat caps & hard rules:** No non-exempt piece exceeds per-scenario or overall limits (`R-R1`–`R-R3`), and every active scoped `Must` rule passes (`R-S2`).
7. **Exclusive judgment:** `is_locked` and `is_rejected` are mutually exclusive (`NOT (is_locked AND is_rejected)`).

---

## 5. Derived Concepts & Lifecycles

- **Live look:** `NOT is_rejected AND NOT is_retired` and zero `pick` pieces in `OutfitPiece`.
- **Tentative (watchlist) look:** ≥1 active `pick` piece. Upon confirmed purchase, the promoted `WardrobeItem` links `source_watchlist_id`, the `pick` edge swaps to its owned `role` edge, and `outfit_watchlist_origins` retains immutable provenance (`model/watchlist.md`).
- **Broken look:** A linked piece leaves `Kept` (e.g., `Out of style`, `Returned`, `Outgrown`). Preserve history; never restyle that piece into new looks.
- **Physical composition key:** Canonical identity of an outfit normalizes promoted `WardrobeItem`s to their `source_watchlist_id` (if any) across `{base, warm, insulation, pick}` so duplicate and rejected combinations are detected across purchase promotion.
- **Piece usage:** Count of distinct live outfit IDs per user referencing a `WardrobeItem` across all roles (`base`/`warm`/`insulation` counted once per outfit).
- **Rejection boundaries:** Rejecting an outfit never rejects its pieces; rejecting a piece or watchlist item never rejects or unlocks an outfit. Only explicit user judgment sets/clears rejection feedback (`model/taxonomy.md` §10).
- **Allowed vs forbidden inference:** Agents may propose/derive `layer` (from category), `short_name`, collage crop/cutout, `insights`, and watchlist candidates. Agents must **never** infer as fact: `weather_mode` from a photo, size/fit, kept-vs-returned status, or hard `Rules` from taste.
