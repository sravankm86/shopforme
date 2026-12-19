# Product discovery scoring (Job 3)

Read only by `jobs/03-discover-shopping.md`. Target: $P(\text{piece produces} \ge 1 \text{ Locked, non-Reject distinct outfit})$. Score ranks likelihood within a run (not a calibrated probability); recompute dynamically from current scoped evidence, never persist as Rules.

## Pass/fail practical gates (all required)
- **Budget:** Applicable per-item, per-category (blank `Category` = every category), and annual limits including actual spend and verified current price/currency. Price is pass/fail only, never a quality factor. Watchlisted items are not money spent; recheck if recommending simultaneous buys.
- **Size & facts:** Exact size currently in stock and appropriate to `Sizes`; verified fabric and hard requirements. Never invent a sale or stock level; missing mandatory facts fail.
- **Uniqueness:** Exact product/color/size (match canonical URL/SKU + color/size, fallback brand/product facts) not already owned, active watchlisted, Passed/Archived, Purchased, or Returned. Never silently revive archived history.

## Scoring rubric (0–1 scale)
$$\text{quality} = \text{taste fit} \times \text{combinability} \times \text{coverage} - \text{redundancy}$$

- **Taste fit:** Similarity to locked outfits minus similarity to rejected outfits, `Out of style` pieces (brand/color/silhouette + reason-supported attributes only), and passed picks. Unexplained passes are narrow product negatives; a `Liked` item decision is product interest, not outfit approval. **Brand hit rate:** smoothed prior $(\text{hits}+1)/(\text{judged}+2)$ across judged distinct historical watchlist items producing ≥1 locked look (resolve `Watchlist origins`, `Shopping picks`, `Watchlist source`); show observed rate and pending separately (pending ≠ failure). **Manual watchlist adds:** intent signal with 90-day recency half-life (identified from linked Manual add Decisions or queued UI Reason marker, never guessed).
- **Combinability:** Count distinct eligible owned pieces (`Kept`/blank + confirmed `Ordered`; never `Out of style`) plausibly pairing by palette, role, layer, weather, and size; value thin functional layers that unlock complete looks.
- **Coverage:** Boost credible looks for active occasion × weather cells below caps/targets, repeat-limit relief, unmet scenario goals, and active Insights (`model/gaps.md`, weighting Accepted/Manual above Open). Keep a nonzero baseline so strong items still surface without a gap.
- **Redundancy:** Penalize similarity to nearest eligible owned or active watchlisted piece (heavily for near-clones; exact duplicates fail the gate).

## Selection & calibration
- Document component scores, drivers, date, and confidence in the `Reason` discovery block (`Discovery (Job 3)` or `Discovery (Job 8)`). Select only positive-scoring survivors with credible complete outfit preflight; no quota fill, never trade a failed gate for a high score.
- **Cold start (few locked looks):** Use neutral taste prior with lower weight on sparse taste/brand history; lean on combinability and coverage and report low confidence.
- **Calibration:** Monitor prior high-scored candidates after meaningful user review; repeated reviewed failures with zero locks warrant a linked Decision for method review, not a Rule.
