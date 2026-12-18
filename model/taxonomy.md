# Taxonomy

The controlled vocabularies. Each list is closed unless it says it can be
extended per person. Names here are the exact values stored in the database.

## 1. Layer (field: Layer)

How a piece is worn in a look. Every kept piece has exactly one layer.

| Value | Meaning | Examples |
| --- | --- | --- |
| Base | Worn next to the skin or as the bottom half. Every look has base pieces. | T-shirt, polo, shirt, henley, vest, pants, jeans, shorts, romper, set |
| Dress Jacket | A second base layer worn over the shirt that stays on all day. Goes in Wardrobe Items, counts like Base in repeat limits, never makes a look a warm-layer look. | Dressy vest, waistcoat |
| Warm | An optional removable layer added in Cold weather when suitable. | Sweater, cardigan, sweatshirt, hoodie, overshirt, light jacket worn indoors, long-sleeve layer worn open |
| Insulation | The outer layer for cold, rain or wind. | Coat, puffer, parka, insulated jacket, rain coat, shell |
| Shoes | Footwear. | Sneakers, loafers, derbies, boots, sandals, mules |

Parked (stored, not placed in looks yet): Socks, Belt.

Rules of thumb for choosing the layer:

- A shirt worn buttoned as the top is Base. The same overshirt worn open over a
  tee is Warm. Pick the way the person actually wears it.
- A rain coat is Insulation with Weather mode All.
- A pullover sweater or sweatshirt can't come off without lifting the top
  under it. Store it as Base when worn as the top, Warm only when the person
  wears it over a shirt. One piece, one Layer: ask if unsure.
- A set or one-piece (romper, pajama set, tee and shorts set) is Base.

## 2. Garment category (field: Category)

Closed shared vocabulary, exactly nine values for all members. Category is what
a garment is, not its use, layer, occasion, or styling role.

| Category | Classify as | Composition role |
| --- | --- | --- |
| Shirts | Tees, polos, henleys, button-downs, overshirts, blouses | Upper body |
| Sweaters | Knits, pullovers, hoodies, sweatshirts, cardigans | Upper body; Base or Warm |
| Pants | Jeans, trousers, chinos, joggers, leggings | Lower body |
| Shorts | Any shorts | Lower body |
| Outerwear | Coats, jackets, blazers, puffers, shells | Outer layer according to Layer |
| One-pieces | Dresses, rompers, overalls, jumpsuits | Covers upper and lower body |
| Sets | Matching garments sold/stored as one set | Covers the roles of the constituent pieces |
| Shoes | Sneakers, boots, derby shoes, loafers, sandals | Footwear |
| Accessories | Bags, belts, jewelry, hats, socks | Accessory |

Migration aliases only (not valid write values): T-shirt, Tee, Shirt, Polo,
Overshirt, Blouse → Shirts; Sweater, Sweatshirt, Hoodie, Cardigan → Sweaters;
Jeans, Trousers, Leggings, Chinos, Joggers → Pants; Dress, Romper, Overalls →
One-pieces; Boots, Derby shoes, Sneakers, Loafers, Sandals → Shoes; Bags,
Jewelry, Belt → Accessories; Jacket, Coat → Outerwear. Generic Tops/Bottoms
are retired: inspect the actual garment to classify specifically; never
automatically map them. If evidence is insufficient, leave Category blank and
create a scoped Question rather than inventing a bucket.

On Shopping Shortlist, use Type/Layer, Scenario preference and Use / layer
context for workout, lounge, base/mid/outer layer and similar descriptors.
Scenario preference is the proposed occasion list shown on the watchlist card,
the same field a wardrobe piece uses. The card shows only that stored list,
each icon with the count of available outfits for that scenario. A blank field
shows no scenario strip.
On Sizes, broad fit profiles use Size scope with blank Category. On Budget
Rules, blank Category under Per category applies to every garment category.
Rules.Category is a rule grouping, not a garment category.

Use Layer and actual garment composition roles (upper/lower/full-body,
footwear) to compose looks. Category is for classification, sorting and
collage placement, not a substitute for Layer. Place Insulation first,
then Warm, upper body, lower body, footwear and accessories.

## 3. Weather mode (field: Weather mode)

Which weather a piece can be worn in. One value per piece.

| Value | Meaning |
| --- | --- |
| Hot | Breathable; for the Hot band only. The person's Rules say which fabrics count. |
| Cold | Warmer or heavier; only below the Hot band. |
| All | Works in any weather. |

Empty is read as All, but a person should set it on every kept piece.

## 4. Weather band (binary dress-for mode)

Only **Hot** and **Cold** are dress-for modes. The stored field name
`Weather bands` is retained for compatibility (scenarios and rules).
The person's feels-like threshold is stored in their scoped Weather band
Terms (Range); use the forecast, including wind chill.

| Mode | Compatible base and shoes | Additional layers |
| --- | --- | --- |
| Hot | Hot or All pieces | Base only |
| Cold | Cold or All pieces | Warm and/or Insulation optional, where suitable and available |

All-season pieces are compatible with both modes; **All is a garment tag,
not a third dress-for mode**. The same all-season look may serve both modes;
do not duplicate it just to cover both. Evaluate thermal compatibility on
the base and shoes, not on optional removable layers. Never combine Hot-only
and Cold-only base pieces. Existing practical personal rules still apply.
For Cold, add compatible layers where useful and available, independently;
neither is a prerequisite. No missing-layer gap merely because an optional
layer is absent. For a particular outdoor trip, recommend weather-appropriate
protection when needed; an incomplete cold-weather packing plan is distinct
from whether an outfit is valid.

Legacy stored Pleasant and Cool both normalize to Cold; preserve their
original ranges on retired Terms with Maps to = Cold. Hot stays Hot.
A migrated Cold Range combines all former non-Hot ranges. Do not guess an
individual threshold when it is unknown or contradictory.

If no forecast yet, use climate averages and say so; re-check the forecast
before travel. Name the base Hot or Cold in context.

## 5. Occasion (fields: Occasion on looks, Scenario preference on pieces)

Why the person is dressing. Each person's occasions are their own Terms (facet
Occasion), each marked indoor or outdoor. Examples: Home, Work, Casual outing,
Event, Workout. In indoor occasions every layer above the base comes off on
arrival. Reuse a common name when it means the same thing, so icons carry over
("Home", not "At home").

For owned garments, nonblank Scenario preference is binding; blank means untagged, not unrestricted, unless a documented pre-tagging exception or explicit person-confirmed unrestricted use in scoped Rule/Decision applies (R-S1). Keep watchlist proposed scenarios distinct.

## 6. Piece status (field: Status)

| Value | In the wardrobe? | Used in live looks? |
| --- | --- | --- |
| Kept | Yes | Yes |
| (empty) | Read as Kept | Yes |
| Unconfirmed + Acquisition status Ordered | Confirmed order for this wearer, not yet received | Yes, planned/promoted outfit, labelled Ordered |
| Other Unconfirmed | Ownership, receipt or retention uncertain | No, until confirmed |
| Return started | Being returned | No |
| Returned | Gone | No |
| Worn out / Outgrown | Gone | No |
| Passed on | Given away | No |
| Out of style | Owned, hidden from the default wardrobe; open it with the Out of style filter. Undo restores Kept | No. Strong negative taste signal |


Section 6 is exhaustive: any unknown nonblank Status stays ineligible until the person confirms semantics and the applicable Rule/Term (and shared taxonomy/schema when necessary) is recorded. Confirmed Ordered is the only explicit Unconfirmed exception; report separately.

## 7. Look review state (fields: Reject, Locked, Retired)

| State | Meaning | Who sets it |
| --- | --- | --- |
| New | No opinion yet | default |
| Rejected | Disliked; at least one rejection reason for new feedback, optional contextual note | person |
| Locked | Loved and frozen: never changed by an agent | person |
| Retired | Kept for history, not an active suggestion | agent on the person's word, or person |

Locked and Rejected are mutually exclusive; both true is invalid and requires user review. Both false means pending. One contextual note (stored in Reject reason) is independent of the label. A legacy `Good` field, if a base still has it, is not read. Rejected and Retired looks are hidden from ordinary Outfits; rejected watchlist history remains visible in Shopping for feedback.

## 8. Shopping

| Vocabulary | Values |
| --- | --- |
| Insight status (Gaps table) | Open, Accepted, Rejected, Closed; legacy Status retained for history |
| Insight source | Agent-identified, Manual; blank only for unknown legacy source |
| Gap priority | High, Medium, Low |
| Watchlist status (Shopping Shortlist.Status) | Watchlisted, Promoting, Purchased, Archived; blank legacy rows are Watchlisted unless Passed. A new pass sets Archived unless the row is Promoting or a purchase status (Purchased, bought, owned, moved, kept) |
| Agent Recommendation | Buy, No buy. Reason starts with a one- or two-sentence Value line and is independent of outfit Lock/Reject and of the item decision. A blank value is not a third verdict. Shopping shows each stored Scenario preference as its icon plus that scenario's available outfit count, including 0. |
| Item decision (Shopping Shortlist.Decision) | Liked or Passed, set by the person in Shopping, with Rejection reasons, optional Pass reason and Decided on. Lock on the card writes Liked and means the person is considering this item. Thumbs-down writes Passed. Not an outfit judgment. Preserve existing rows; do not overwrite them |
| Scenario preference (Shopping Shortlist) | Person-defined occasion terms, the same field as on a wardrobe piece. The card shows only this stored list, each with its available outfit count. Blank shows no strip |

## 9. Look kinds (derived, never stored)

| Kind | Definition |
| --- | --- |
| Live look | Every piece is in the wardrobe (Kept/blank or confirmed Ordered), not retired, not rejected, no shopping pick. An Out of style piece is not in a live look |
| Tentative look | Needs one or more watchlist picks; shown only on Shopping; may mix wardrobe and watchlist pieces |
| Broken look | Uses a piece that left the wardrobe; must be redone or retired |


## 10. Rejection reasons (field: Rejection reasons)

One fixed shared six-value vocabulary across My Wardrobe (pieces), Outfits (owned or watchlist looks), and Shopping Shortlist (watchlist items). This is a schema-controlled feedback enum, not a personal Term facet or garment Category. Labels are selected by the person; an optional note can explain any label, including Other.

| Label | Pieces | Outfits | Watchlist items |
| --- | --- | --- | --- |
| Fit | The cut or fit is unflattering or uncomfortable on me. | The overall fit or proportions do not work. | The suggested cut or silhouette would not suit me. |
| Fabric | I dislike the material or texture. | The fabrics or textures don't work well together. | I dislike the material or texture of the product. |
| Color | I dislike the color of the piece. | The colors don't complement each other. | I dislike the color of the product. |
| Style | I dislike the design or style of the piece. | The overall styles of the individual pieces do not work well together. | The product is not my style. |
| Matching | The piece is difficult to pair with my other clothes. | Specific pieces in the look do not go well together. | The product is difficult to pair with my wardrobe. |
| Other | Any other reason. | Any other reason. | Any other reason. |

Fit is subjective, not objective size or size availability. Size/availability belongs in product facts and practical gates; never use Fit as a proxy for a missing size. Style is overall aesthetic coherence; Matching is a specific pairing or combinability problem. Multiple reasons can apply; select at least one for a new rejection and keep notes optional even for Other. Never infer labels from old notes or treat Other as a specific taste preference. Historic unlabeled rejections remain valid.

Rejection applies only to its target and owner. A kept piece marked out of style uses Status `Out of style` plus Reject, Rejection reasons and optional Reject reason. It stays owned, leaves the default wardrobe, and is excluded from new looks. Undo restores Kept and clears Reject and the active labels; the note stays. A piece that is still Kept with Reject set is older feedback: exclude it from new agent looks and leave it visible until the person marks it Out of style. Outfits use their existing Reject and Reject reason (contextual note) plus Rejection reasons; Locked is exclusive with Reject. Watchlist items use Decision Passed plus Rejection reasons and optional Pass reason; Recommendation and outfit judgments are independent. Clearing a rejection clears active labels, does not imply approval and preserves prior feedback in Decisions. Do not cascade rejection to existing looks or other pieces.

## 11. Styling preference scope
Use an exact Dressing Scenarios record, one or more of the nine garment Category values (not Layer or role), and Hot or Cold Weather. Multiple categories describe the stated relationship, not independent restrictions. Unknown scope stays blank and source-local, never universal. See model/styling-preferences.md.
