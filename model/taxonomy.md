# Taxonomy

The controlled vocabularies. Each list is closed unless it says it can be
extended per person. Names here are the exact values stored in the database.

## 1. Layer (field: Layer; called Type in version 2 bases)

How a piece is worn in a look. Every kept piece has exactly one layer.

| Value | Meaning | Examples |
| --- | --- | --- |
| Base | Worn next to the skin or as the bottom half. Every look has base pieces. | T-shirt, polo, shirt, henley, vest, pants, jeans, shorts, romper, set |
| Dress Jacket | A second base layer worn over the shirt that stays on all day. Goes in Wardrobe Items, counts like Base in repeat limits, never makes a look a warm-layer look. | Dressy vest, waistcoat |
| Warm | A removable layer added when it is cool (45 to 60°F by default). | Sweater, cardigan, sweatshirt, hoodie, overshirt, light jacket worn indoors, long-sleeve layer worn open |
| Insulation | The outer layer for cold, rain or wind. | Coat, puffer, parka, insulated jacket, rain coat, shell |
| Shoes | Footwear. | Sneakers, loafers, derbies, boots, sandals, mules |

Parked (stored as Layer values but not placed in looks yet): Socks, Belt. Not yet named: Sunglasses. They may be added later
as more layer values; until then they are not part of any look.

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
| Hot | Breathable, natural fabric (linen, cotton) for the Hot band only. |
| Cold | Only below the Hot band: synthetics, denim, corduroy, heavy knits, flannel. |
| All | Works in any weather. Shorts for workouts, light accessories, most shoes. |

Empty is read as All, but a person should set it on every kept piece.

## 4. Weather band

How warm it feels outside, using feels-like temperature including wind chill.
The thresholds below are the defaults; a person can override them in Config.

| Band | Default range | Layers the look needs |
| --- | --- | --- |
| Hot | above 70°F | Hot base only |
| Pleasant | 60 to 70°F | Cool base only |
| Cool | 45 to 60°F | Cool base + Warm layer |
| Cold | below 45°F | Cool base + Warm layer + Insulation |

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

## 5. Scenario (fields: Occasion on looks, Scenario preference on pieces)

Why the person is dressing. The list is per person: each person's base holds
their own scenarios, as Terms (facet Occasion). An example adult set:

| Scenario | Indoor or outdoor | Notes |
| --- | --- | --- |
| Home | Indoor | Only Hot or Pleasant looks, no layers |
| Office | Indoor | |
| Casual outing | Indoor | Dinners, errands, family outings |
| Formal outing | Indoor | Dressier dinners and outings |
| Event | Indoor | Parties, friends' gatherings |
| Workout | Indoor | Gym; may use synthetics |
| Outdoor activity | Outdoor | Outside for more than 30 minutes; layers may stay on |

All scenarios except Outdoor activity are indoor: every layer above the base
must come off easily on arrival.

A person can rename, add or drop scenarios. When reusing a scenario that means
the same thing, use the canonical name so icons and rules carry over (for
example "Home", not "At home"). Ethnic or ceremonial wear is out of scope for
now.

## 6. Piece status (field: Status)

| Value | In the wardrobe? | Used in live looks? |
| --- | --- | --- |
| Kept | Yes | Yes |
| (empty) | Read as Kept | Yes |
| Unconfirmed | Bought, no return found yet | No, until confirmed |
| Return started | Being returned | No |
| Returned | Gone | No |
| Worn out / Outgrown | Gone | No |
| Passed on | Given away | No |

"Outgrown" is the child's version of "Worn out".

## 7. Look review state (fields: Good, Reject, Locked, Retired)

| State | Meaning | Who sets it |
| --- | --- | --- |
| New | No opinion yet | default |
| Good | Liked: keep it and use it as a model | person |
| Rejected | Strongly disliked, with a written reason | person |
| Locked | Final: never changed by an agent | person |
| Retired | Kept for the record, hidden from every page | agent on the person's word, or person |

Locked wins over Good and Rejected. Rejected and Retired looks are never shown.

## 8. Shopping

| Vocabulary | Values |
| --- | --- |
| Gap status | Open, Picks ready, Filled, Dropped |
| Gap priority | High, Medium, Low |
| Pick decision | (empty) = To decide, Liked, Passed |

## 9. Look kinds (derived, never stored)

| Kind | Definition |
| --- | --- |
| Live look | Every piece is in the wardrobe (Kept), not retired, not rejected, no shopping pick |
| Tentative look | Needs one or more shopping picks; shown only on the Shopping page |
| Broken look | Uses a piece that left the wardrobe; must be redone or retired |
