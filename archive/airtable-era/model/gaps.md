# Wardrobe Insights (physical table: `Gaps`)

An Insight is an evidence-backed observation about a wardrobe need or risk (not a shopping quota or Rule). Strictly single-owner (`Users = [current user]`). `Styling Preferences` are soft context, never proof of a gap. Read and update on wardrobe-planning, discovery, and order-import jobs (`02`, `03`, `06`) or explicit Insights requests; check resolution after confirmed additions (`01`, `09`, purchase promotions).

## Observe & persist
Inspect eligible pieces (`Kept`/blank + confirmed `Ordered`; never `Out of style`), `Sizes`, scoped `Outfits` + notes, active `Dressing Scenarios`, limits, and existing `Gaps`/`Decisions`/`Questions`. Count distinct live looks across all three layer links. Identify supported needs only:
- Pieces at/near repeat caps or single points of failure (quantify usage + alternatives).
- Size-outgrowth risk against current `Sizes`/measurements (state uncertainty; never infer from age alone).
- Thin/empty occasion × Hot/Cold cells vs caps/targets, or unmet active scenario goals.
- Layer scarcity blocking a credible look (absent optional Warm/Insulation in Cold is **not** a gap).
- Explicit wear/condition signals from notes (quote evidence; never invent from photos).

**Fields:** `Gap` (concise ~2-line issue), `Suggested solution` (1 brief actionable step; don't assume a purchase), `Evidence` (dated facts/counts, source record IDs, uncertainty), `Category` (9 canonical values or blank), `Layer`, `Occasions`, `Weather bands` (`Hot`/`Cold`), `Priority` (`High`/`Medium`/`Low`), `Insight status = Open`, `Source = Agent-identified`, `Users = [current user]`, `Scoped key`, `Observation key`. Leave unknown facets blank; `Notes` belong to the person.

**Deduplication:** `Observation key` = compact JSON `[kind, stable_subject_id, sorted_canonical_scope]` (never title, date, or count). Match same-owner keys and semantically equivalent rows before creating. On re-observation of `Open`/`Accepted`, refresh factual `Evidence` only—preserve user edits to title, solution, priority, scope, Notes, and status (only refresh obsolete agent wording on explicit review). Log new batches in `Decisions` (`Bulk action`, `Agent inferred`, linked `Insights`).

## Lifecycle & resolution
- **Canonical status (`Insight status`):** `Open` (default) and `Accepted` (prioritized) are active; `Rejected` and `Closed` are history. Only the person accepts or rejects (store optional rejection reason in `Notes` + linked `Decision`). Never recreate a `Rejected` observation unless evidence materially changes (verified size change, threshold crossing, lost alternative—explain in `Evidence` and link rejected row in `Decision`). Manual adds set `Source = Manual`, `Open`, stable manual `Observation key`.
- **Resolution:** After a confirmed piece enters `My Wardrobe` (not `Out of style`), close an active insight **only when the piece actually addresses the observed need** (category similarity alone is insufficient). Set `Insight status = Closed`, link `Resolver pieces`, append factual resolution to `Evidence`, and log a `Decision`. If a closed insight's only resolver later becomes `Out of style` and the need returns, open a new insight on the next wardrobe run (never mark the old one `Rejected`). During explicit review, also close demonstrably obsolete/duplicate insights with reason in `Decision`. Never auto-close `Rejected` insights.
- **Discovery & shortfalls:** Job 3 weights `Accepted`/`Manual` insights above `Open` (no weak picks forced). For pre-flight shortfalls, use `model/execution-contract.md` remaining-capacity arithmetic; untagged inventory is a tagging need, not automatically a buying need; check `Unconfirmed` stock before recommending buys.
