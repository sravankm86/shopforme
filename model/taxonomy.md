# Taxonomy

The controlled vocabularies. Each list is closed unless it says it can be
extended per person. Names here are the exact values stored in the database.

## 1. Layer (field: Layer)

How a piece is worn in a look. Every kept piece has exactly one layer.

| Value | Meaning | Examples |
| --- | --- | --- |
| Base | Worn next to the skin or as the bottom half. Every look has base pieces. | T-shirt, polo, shirt, henley, vest, pants, jeans, shorts, romper, set |
| Dress Jacket | A second base layer worn over the shirt that stays on all day. Goes in Wardrobe Items, counts like Base in repeat limits, never makes a look a warm-layer look. | Dressy vest, waistcoat |
| Warm | A removable layer added in the Cool band. | Sweater, cardigan, sweatshirt, hoodie, overshirt, light jacket worn indoors, long-sleeve layer worn open |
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

What the piece is. Used for sorting, collage layout and short names. This list
can be extended per person; free text is allowed, but prefer these values.

| Category | Usual layer | Collage slot |
| --- | --- | --- |
| T-shirt / Tops | Base | upper, under shirts |
| Polo | Base | upper, under shirts |
| Shirt / Shirts | Base | upper |
| Sweater / Sweaters / Sweatshirt / Hoodie | Warm | upper, over base |
| Overshirt / Jacket / Outerwear | Warm or Insulation | outermost upper |
| Pants / Trousers / Jeans / Bottoms | Base | lower |
| Shorts | Base | lower |
| One-pieces / Sets | Base | upper and lower |
| Shoes / Sneakers / Loafers / Boots / Derby shoes | Shoes | feet |
| Accessories | none yet | not drawn |

The collage slot order (outermost first) is: Insulation or outerwear, Warm,
shirt, tee or polo, bottoms, shoes, accessories.

## 3. Weather mode (field: Weather mode)

Which weather a piece can be worn in. One value per piece.

| Value | Meaning |
| --- | --- |
| Hot | Breathable; for the Hot band only. The person's Rules say which fabrics count. |
| Cold | Warmer or heavier; only below the Hot band. |
| All | Works in any weather. |

Empty is read as All, but a person should set it on every kept piece.

## 4. Weather band

How warm it feels outside (feels-like, wind chill included). Each band's
temperature range is the person's, stored in Terms (Range); setup asks for it.

| Band | Layers the look needs |
| --- | --- |
| Hot | Hot base only |
| Pleasant | Cool base only |
| Cool | Cool base + Warm layer |
| Cold | Cool base + Warm layer + Insulation |

Rain and wind add an Insulation layer from the forecast, whatever the band.

On the Outfits v2 page the chips use plainer labels: band **Pleasant** shows as
"❄️ Cool" and band **Cool** shows as "🧥 + warm layer". The stored value is
always the band name in this table.

No forecast yet (a trip more than about 10 days out): use the place's climate
averages for those dates, say so to the person, and plan for the colder end.
Re-check the forecast a few days before.

Kinds of base (always name the kind, never just "base"):

| Kind | Made of |
| --- | --- |
| Hot base | No Cold piece (every piece is Hot or All) |
| Cool base | No Hot piece (every piece is Cold or All) |

A look made only of All pieces can serve as either; the chosen band decides
what it is called. A look never mixes Hot and Cold pieces.

## 5. Occasion (fields: Occasion on looks, Scenario preference on pieces)

Why the person is dressing. Each person's occasions are their own Terms (facet
Occasion), each marked indoor or outdoor. Examples: Home, Work, Casual outing,
Event, Workout. In indoor occasions every layer above the base comes off on
arrival. Reuse a common name when it means the same thing, so icons carry over
("Home", not "At home").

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


## 7. Look review state (fields: Reject, Locked, Retired)

| State | Meaning | Who sets it |
| --- | --- | --- |
| New | No opinion yet | default |
| Rejected | Disliked; optional contextual note | person |
| Locked | Loved and frozen: never changed by an agent | person |
| Retired | Kept for history, not an active suggestion | agent on the person's word, or person |

Locked and Rejected are mutually exclusive; both true is invalid and requires user review. Both false means pending. One contextual note (stored in Reject reason) is independent of the label. A legacy `Good` field, if a base still has it, is not read. Rejected and Retired looks are hidden from ordinary Outfits; rejected watchlist history remains visible in Shopping for feedback.

## 8. Shopping

| Vocabulary | Values |
| --- | --- |
| Gap status | Open, Picks ready, Filled, Dropped |
| Gap priority | High, Medium, Low |
| Watchlist status (Shopping Shortlist.Status) | Watchlisted, Promoting, Purchased, Archived; blank legacy rows are Watchlisted unless Passed |
| Agent Recommendation | Buy, No buy (with Reason explanation) |
| Legacy Pick decision | Preserve Liked/Passed history; not a taste signal |

## 9. Look kinds (derived, never stored)

| Kind | Definition |
| --- | --- |
| Live look | Every piece is in the wardrobe (Kept/blank or confirmed Ordered), not retired, not rejected, no shopping pick |
| Tentative look | Needs one or more watchlist picks; shown only on Shopping; may mix wardrobe and watchlist pieces |
| Broken look | Uses a piece that left the wardrobe; must be redone or retired |
