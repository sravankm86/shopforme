# Taxonomy

Controlled vocabularies stored in the database. Every list is closed unless marked person-defined.

## 1. Layer (`My Wardrobe.Layer`)
Exactly one per kept piece:
- **Base:** Worn next to skin or lower half (shirts, tees, polos, vests, pants, jeans, shorts, one-pieces, sets). Pullovers worn as the top are `Base`; worn over a shirt are `Warm` (ask if unsure).
- **Dress Jacket:** Second base layer staying on all day (dressy vest, waistcoat). Goes in `Wardrobe Items`, counts like Base, never triggers warm-layer try-on.
- **Warm:** Optional removable layer in Cold weather (sweater, cardigan, sweatshirt, hoodie, open overshirt, light indoor jacket).
- **Insulation:** Outer layer for cold, rain, or wind (coat, puffer, parka, shell; rain coats use `Weather mode = All`).
- **Shoes:** Footwear.
- *Parked (not placed in looks):* `Belt`, `Socks`.

## 2. Garment category (`Category`)
Closed 9-value vocabulary shared across all users (never invent a 10th; leave blank + open Question if ambiguous):

| Category | Covers | Composition role |
| --- | --- | --- |
| `Shirts` | Tees, polos, henleys, button-downs, overshirts, blouses | Upper body |
| `Sweaters` | Knits, pullovers, hoodies, sweatshirts, cardigans | Upper body (Base or Warm) |
| `Pants` | Jeans, trousers, chinos, joggers, leggings | Lower body |
| `Shorts` | Any shorts | Lower body |
| `Outerwear` | Coats, jackets, blazers, puffers, shells | Outer layer per `Layer` |
| `One-pieces` | Dresses, rompers, overalls, jumpsuits | Upper + lower body |
| `Sets` | Matching garments sold/stored as one set | Constituent piece roles |
| `Shoes` | Sneakers, boots, derbies, loafers, sandals | Footwear |
| `Accessories` | Bags, belts, jewelry, hats, socks | Accessory |

- On `Shopping Shortlist`, store non-category descriptors (workout, lounge, mid-layer) in `Use / layer context`.
- On `Budget Rules`, blank `Category` under `Per category` applies to every category. `Rules.Category` is a rule grouping, not a garment category.
- Collage slot order (outermost first): Insulation, Warm, upper body, lower body, footwear, accessories.

## 3. Weather mode (`Weather mode` on pieces)
`Hot` (breathable; Hot mode only, per user fabric rules), `Cold` (warmer/heavier; Cold mode only), `All` (both modes; blank reads as `All`, though kept pieces should be tagged explicitly).

## 4. Dress-for weather mode (`Hot` / `Cold`)
Binary modes by feels-like temperature (wind chill included; user thresholds in scoped `Terms` `Range`; legacy `Pleasant`/`Cool` normalize to `Cold`):
- **Hot:** `Hot`/`All` base & shoes; base only.
- **Cold:** `Cold`/`All` base & shoes; optional suitable `Warm` and/or `Insulation` (neither mandatory; absence is not a gap).
- `All` is a garment tag, never a third dress-for mode. All-season looks serve both modes without duplication. Never mix `Hot`-only and `Cold`-only bases. For trips without a forecast, use climate averages and state so.

## 5. Occasion (`Outfits.Occasion`, `Scenario preference`)
Person-defined `Terms` (`Facet = Occasion`, indoor/outdoor) and `Dressing Scenarios` (reuse standard names like `Home`, `Work`, `Casual outing`, `Event`, `Workout`). In indoor occasions, Warm/Insulation come off on arrival. For owned pieces, nonblank `Scenario preference` is binding; blank = untagged (R-S1). Watchlist `Scenario preference` is a proposal only.

## 6. Piece status (`My Wardrobe.Status` — exhaustive)
| Status | In wardrobe? | Eligible for live looks? |
| --- | --- | --- |
| `Kept` (or empty) | Yes | Yes |
| `Unconfirmed` + `Acquisition status = Ordered` | Confirmed incoming order | Yes (planned look, labelled Ordered) |
| Other `Unconfirmed` | Uncertain receipt/retention | No |
| `Out of style` | Owned (hidden from default list; undo restores `Kept`) | No — strong negative taste signal |
| `Return started` / `Returned` / `Worn out` / `Outgrown` / `Passed on` | Leaving or gone | No |

Any unknown nonblank Status is ineligible until confirmed and documented.

## 7. Look review state & derived look kinds
- **Flags (`Outfits`):** `Locked` (loved & frozen) and `Reject` (disliked; ≥1 rejection reason) are mutually exclusive (both true = invalid, ask to resolve; both false = pending). Single contextual note lives in `Reject reason` regardless of judgment. `Retired` hides history.
- **Derived kinds (never stored):** **Live look** = all pieces `Kept`/blank or confirmed `Ordered`, not rejected/retired, no `Shopping picks`. **Tentative look** = ≥1 `Shopping picks`. **Broken look** = links a piece no longer `Kept` (incl. `Out of style`).

## 8. Shopping & Insights vocabularies
- **Insight status (`Gaps.Insight status`):** `Open`, `Accepted`, `Rejected`, `Closed` (`Source`: `Agent-identified` / `Manual`; `Priority`: `High` / `Medium` / `Low`).
- **Watchlist status (`Shopping Shortlist.Status`):** `Watchlisted`, `Promoting`, `Purchased`, `Archived` (blank legacy non-Passed = `Watchlisted`).
- **Recommendation:** `Buy` or `No buy` (`Reason` starts with `Value:`; independent of outfit feedback and item decision).
- **Item decision (`Shopping Shortlist.Decision`):** `Liked` or `Passed` (with `Rejection reasons`, optional `Pass reason`, `Decided on`).

## 9. Styling preference scope
`Dressing Scenarios` record × 1+ canonical garment `Category` (multi-category = relational context) × `Hot`/`Cold` Weather. Blanks stay unknown and source-local (`model/styling-preferences.md`).

## 10. Rejection reasons (`Rejection reasons` — fixed 6-value feedback enum)
Shared across `My Wardrobe`, `Outfits`, and `Shopping Shortlist`. Select ≥1 for every new rejection; note is optional including `Other` (preserve unlabeled history; never infer labels from old notes).

| Label | Piece (`My Wardrobe`) | Look (`Outfits`) | Watchlist item (`Shopping Shortlist`) |
| --- | --- | --- | --- |
| `Fit` | Cut/fit unflattering or uncomfortable | Overall fit/proportions fail | Cut/silhouette wouldn't suit me |
| `Fabric` | Dislike material/texture | Fabrics/textures clash | Dislike material/texture |
| `Color` | Dislike color | Colors don't complement | Dislike color |
| `Style` | Dislike design/style | Piece styles clash overall | Not my style |
| `Matching` | Hard to pair with wardrobe | Specific pieces don't pair well | Hard to pair with wardrobe |
| `Other` | Any other reason | Any other reason | Any other reason |

`Fit` is subjective (never size stock). Rejection applies only to its target and owner; never cascade to other looks/pieces or convert into a standing Rule. Undo clears active labels and restores neutral status (`Kept` / pending / `Watchlisted`) while preserving notes and `Decisions` history.
