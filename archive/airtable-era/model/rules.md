# Shared rules & rule framework

Shared constraints every user follows, plus how per-user rules are stored and resolved. Personal values, limits, and preferences live strictly in scoped base tables—never in this repo. Taste ranking lives in `model/taste.md`; shopping lifecycle in `model/watchlist.md`; soft styling context in `model/styling-preferences.md`.

## Knowledge layers & precedence
1. **Taxonomy** (`Terms` / `model/taxonomy.md`): allowed controlled values.
2. **Ontology** (`model/ontology.md`, `schema/`): entities & relationships.
3. **Rules** (`Rules` table + shared defaults below): hard `Must` / `Limit` constraints.
4. **Styling preferences** (`Styling Preferences` / `model/styling-preferences.md`): soft expressed context (never overrides hard gates).

**Precedence:**
1. **Protection:** Authorization, user scope, factual/eligibility gates, history, and `Locked` looks never silently yield. Report pre-existing violations; only explicit user unlock/exception authorizes changes.
2. **Explicit current instruction:** Capture supersession or scoped one-off exception before use; quantity requests never waive rules; conflicting Musts require clarification.
3. **Must & shared hard constraints:** Every applicable constraint must pass.
4. **Limit:** Count live/Locked uses first; fill only remaining capacity (state shortfalls and record Gaps rather than breaking caps).
5. **Prefer / Taste:** Rank compliant looks via `model/taste.md` (coverage as tie-breaker). Legacy `Proposed`/`Prefer` styling rules stay history—never create inferred taste Rules.

*Ties:* Narrower scope (piece/scenario) beats broader; newer beats older; stricter/more-specific user rule beats shared default.

## The Rule record (`Rules` table — solely owned per user)
Fields: `Rule ID` (stable slug, never reused), `Statement`, `Strength` (`Must`/`Limit`/`Prefer`), `Scope` (`Piece`/`Look`/`Look set`/`Gap`/`Pick`/`Wardrobe sync`/`Interface`/`Agent`), `Category` (rule grouping, not garment category), `Occasions` / `Weather bands` (empty = all; Hot/Cold), `Scenarios` / `Pieces` links, `Condition` / `Requirement`, `Parameters` (JSON), `Source` (`Person stated`/`Agent inferred`), `Source quote`, `Source date`, `Status` (`Active`/`Proposed`/`Superseded`/`Retired`), `Supersedes` (same-owner link).

- **Checking a look:** Match occasion + Hot/Cold mode → collect applicable rules (empty or matching Occasions/Weather + linked scenario/pieces) → pass all `Must` → check `Limit` across live looks (Locked first) → rank survivors via `model/taste.md` → record Gap if none pass (R-L10).
- **Changing rules:** New rule = quote + date + `Parameters` JSON before use; changed rule = new record linking `Supersedes`, old set `Superseded` (never edit away old words); log `Decisions` (`Kind = Rule set`). Settling a `Proposed` rule via Question sets `Active`, appends user quote, and marks Question `Answered`.

## Shared rules

### Pieces
- **R-P1 Base is truth:** The base records what the person owns; mail/pages update it.
- **R-P2 Eligibility:** `Kept`/blank and confirmed `Ordered` pieces are eligible (`Ordered` labelled planned). `Out of style` and other `Unconfirmed` pieces are ineligible.
- **R-P2a Piece rejection:** Marking a kept piece `Out of style` (via piece detail Status) sets `Status = Out of style`, `Reject = true`, `Rejection reasons`, optional `Reject reason`. Undo restores `Kept`, clears `Reject`/`Rejection reasons`, keeps note. Legacy Kept + `Reject = true` is excluded from new agent looks. Never rewrite existing looks (`model/taxonomy.md` §10, job 5).
- **R-P3 Never delete history:** Change status or retire instead of deleting unless explicitly asked.
- **R-P4 One layer per piece:** Exactly one `Layer` per piece.
- **R-P5 Weather mode from facts:** Read fabric from label/page; user Rules define Hot fabrics. If fabric is unknown, ask and keep out of Hot looks until answered.
- **R-P6 Short name:** Unique 2–3 word brand + color + type label.

### Looks
- **R-L1 Shape:** Base pieces (top + bottom, or one-piece/set) + shoes (Home looks need no shoes). Warm and Insulation are separate lists.
- **R-L2 Right list:** Base, Dress Jacket, Shoes → `Wardrobe Items`; Warm → `Warm layer`; Insulation → `Insulation`.
- **R-L3 One occasion:** Exactly one `Occasion` per look.
- **R-L4 Live vs tentative:** Non-empty `Shopping picks` = tentative (Shopping tab only). On confirmed purchase, transfer only `Locked` looks via exact garment substitution (`model/watchlist.md`); multi-pick looks stay tentative until all picks are acquired.
- **R-L5 Locked:** Loved and frozen—agents never edit, replace, rebuild, or retire. Only exceptions: Job 7 derived image metadata, exact watchlist purchase transfer (`model/watchlist.md`), and Job 10 initial lock on a worn look the person just presented.
- **R-L6 Reject:** Thumbs-down (`Reject = true`, mutually exclusive with `Locked`; both false = pending). Require ≥1 of the 6 `Rejection reasons` for new rejections; optional note stays independent of judgment. Never repeat exact rejected piece combinations or cosmetic variants ignoring the reason across any occasion/name.
- **R-L7 Last updated by:** Audit-only (`Manual` or exact agent name/ID); never a feedback or lock signal.
- **R-L8 Retire, don't delete:** Retired looks stay hidden as history.
- **R-L9 Stable number:** Person-local `No.` (`#12` in chat = `No. 12`).
- **R-L10 Don't force fit:** Record a Gap instead of building a weak look.
- **R-L11 Locked counts first:** Count Locked looks first toward limits; if a Locked look breaks a rule, keep it and tell the person.

### Weather
- **R-W1 Binary modes:** `Hot` or `Cold` by feels-like temperature (scoped `Terms` Range + forecast/wind chill; legacy Pleasant/Cool → Cold).
- **R-W2 Optional layers:** Hot = base only. Cold = compatible base + optional suitable Warm and/or Insulation (neither mandatory; never force unsuitable layers).
- **R-W3 Base compatibility:** Hot looks use `Hot`/`All` base & shoes; Cold looks use `Cold`/`All`. Never mix `Hot` and `Cold` bases. All-season looks serve both modes without duplication.
- **R-W4 Name the base:** Say "Hot base" or "Cold base" in context.
- **R-W5 Removable layers:** For indoor occasions, Warm/Insulation come off on arrival, so the base must stand alone.
- **R-W6 Missing optional layer ≠ gap:** Absence of Warm or Insulation alone never invalidates a Cold look or creates a Gap (flag outdoor trip protection separately).

### Occasions & Limits
- **R-S1 Occasion preference (separate from weather mode):** Non-empty piece occasion preferences (`scenario_ids`) must include the outfit's occasion. **Empty occasion preference means OK with any occasion.** AI outfit creation strictly enforces both occasion and weather compatibility; during user creation/edit, mismatched pieces show a warning and may still be saved.
- **R-S2 Person's words:** Occasion names come from `Terms`/`Dressing Scenarios`; scenario `Brief` binds its looks.
- **R-R1 Configurable caps:** Read scoped Config `outfit_repeat_cap_overall` (default `5`), `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when unset; `[]` = none), and per-scenario `Repeat cap` (default `3`). Ask before large builds if unreadable.
- **R-R2 Exempt categories:** Categories on the resolved exempt list ignore both overall and scenario repeat caps. No category is hard-coded exempt.
- **R-R3 Picks are alternatives:** Tentative looks do not consume live caps; verify combined transfer feasibility and count physical compositions once.
- **R-R4 Over-repeated is a gap:** Compute remaining capacity before writing; state shortfall arithmetic and record a Gap instead of breaking a cap.
- **R-R5 Balanced coverage:** Rank by `model/taste.md` first; prefer underused eligible pieces as tie-breaker (count distinct live looks across all three layer links).

### Insights, Shopping & Agent Behavior
- **R-G1–R-G4:** Evidence-backed Insights (`model/gaps.md`); discovery via practical gates + `model/discovery-scoring.md`; `Recommendation` (`Value:` line) is independent of outfit Lock/Reject and item Decision (`model/watchlist.md`). Never buy without explicit authorization.
- **R-A1–R-A4:** Ask before deleting, retiring/unlocking a Locked look, spending money, or messaging. Cite fact sources. Capture lasting rules before use (`jobs/05-record-feedback.md`). Never store personal data, IDs, sizes, or numbers in this repo.
- **User scope:** Follow `model/user-scope.md`; all counts, caps, locks, and rejections are single-user only. `Outfits`, `Rules`, `Budget Rules`, `Gaps`, and `Styling Preferences` are strictly single-owner.
