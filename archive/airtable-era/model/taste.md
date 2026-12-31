# Taste: outfit ranking & feedback signals

Read for every job that builds or evaluates outfits. Taste is computed dynamically for the resolved User from the base—never cached as persistent Rules or numbers in this repo. Also read `model/styling-preferences.md` (scoped expressed context; count source note and extracted context once).

## Evidence signals
- **Positive:** Solely owned outfits with `Locked = true, Reject = false` (incl. tentative, promoted, retired history), their linked pieces, and their contextual note (`Reject reason` field).
- **Negative (outfits):** Solely owned outfits with `Reject = true, Locked = false`, their `Rejection reasons` (`model/taxonomy.md` §10), and contextual note. Never treat pending/unreviewed outfits as positive or negative. Both flags true is invalid: exclude and ask to resolve.
- **Strong negative (wardrobe):** Solely owned `My Wardrobe` pieces with `Status = Out of style` (plus legacy Kept pieces with `Reject = true`), read with `Rejection reasons`, optional `Reject reason`, brand, color, and silhouette, alongside passed watchlist items. Penalize only attributes supported by chosen reasons/notes (unlabeled `Out of style` is still a strong piece-level negative). Undo removes active rejection; leftover notes on a restored Kept piece are not active rejection.
- **Contextual notes:** `Shopping Shortlist.Notes`, user styling text in `My Wardrobe.Notes`, and scenario `Brief`/constraints. An outfit's own note is look-local direction—never rewrite it or promote it into a Rule.

## Learning & ranking rules
1. **Deduplicate physical combinations:** Resolve promoted garments via `Watchlist source`; deduplicate compositions by source-aware IDs + layers across occasions/names. Count explicit `Locked` evidence once per physical composition.
2. **Respect rejections:** Never repeat exact rejected combinations or cosmetic variants ignoring the note. A real revision addressing the reason may be proposed as a new pending look; never modify history. Exclude `Out of style`, rejected wardrobe pieces, and Passed/Archived watchlist products from new proposals unless explicitly requested.
3. **Structured reason interpretation:** `Style` = overall aesthetic incompatibility; `Matching` = specific pairing issue (not dislike of every piece); `Fit` = subjective silhouette/proportion (never size stock). Never infer missing labels from old notes; `Other`/unlabeled supplies narrow target-level negative context only.
4. **Rank order:** Pass practical eligibility gates first (scope, ownership, budget, size, weather, scenario, Must/Limit). Rank compliant outfits by likely user approval from the evidence above (not gap coverage, raw quantity, brand familiarity, or legacy Prefer rules). Coverage/variety is a tie-breaker only. Explicit look/user notes outrank generic inferred taste (but never hard constraints). If feedback is sparse, propose a few diverse high-quality pending candidates.
5. **Current-state discipline:** Infer sizes/brands only from Kept/confirmed evidence (state sample size); check `Unconfirmed` before shopping; recompute when tags/caps/inventory/targets change (`model/execution-contract.md`).

For product discovery gates and scoring (Job 3), see `model/discovery-scoring.md`.
