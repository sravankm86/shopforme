# Interface

One Airtable custom element that holds the whole app: three tabs (Outfits,
Wardrobe, Shopping) with a tab bar at the bottom. The same code runs on every
person's base because it finds tables and fields by name
([../model/airtable-mapping.md](../model/airtable-mapping.md)).

## Files

| File | What |
| --- | --- |
| source.tsx | the readable source (React, Airtable interface SDK) |
| build.sh | builds the minified file the element accepts |
| package.json, tsconfig.json, tailwind.config.ts | the element's allowed dependencies: @airtable/blocks 2.0.1, react 19, tailwind 3 |

## Install on a base

1. In the person's interface, add a page and a custom element bound to the
   Outfits table. Give the element access to Outfits, My Wardrobe and
   Shopping Shortlist, with editing on.
2. Run `./build.sh` and paste `dist/element.tsx` into the element (the readable
   source is over the element's size limit, so always upload the build).
3. Optional: add the same element on pages bound to My Wardrobe or Shopping
   Shortlist. The app opens on the tab that matches the page's table.

## Outfits tab

- **Weather row** (first, pinned): Hot | Pleasant, Cool, Cold. Counts are
  totals: looks where that layer exists. The choice is remembered on the
  device; default Pleasant.
- **Occasion row** (second, pinned): one chip per scenario that has live looks,
  with its count within the chosen weather. Canonical scenarios first, then the
  person's own.
- **Tap again to clear**: tapping the selected chip in either row clears it, so
  no chip means no filter on that row. With no weather chosen, each card says
  "Hot base", "Cool base" or "Hot or cool base" from its pieces, and shows any
  layers it has.
- **Card**: the look number "#N", a flat-lay collage of cut-outs (outer layer
  drawn largest), short names under it, and a label "Hot base" or "Cool base".
  In Cool the warm layer image shows below; in Cold the insulation too. Each
  layer folds. A missing layer shows as a gap, with no count.
- **Actions**: 👎 asks what's off and hides the look; 👍 Good; ✏️ edit;
  🔒 Locked (locked looks can't be rejected); 💬 note saved to Reject reason.
- **Edit** (✏️, shown when the base has a Human override field): a full-screen
  sheet to change the look's occasion, pieces, warm layer and insulated layer,
  with a search over Kept pieces. Save writes the changes and sets Human
  override, and the card shows a "Your edit" badge. See rule R-L11 in
  [rules.md](../model/rules.md).
- **Hidden**: retired, rejected and tentative looks (those with picks).
- **Band logic** ([facets.md](../model/facets.md#weather-band)): Hot shows looks
  without Cold pieces; Pleasant shows cool bases (no Hot piece, no shorts
  outside Home and Workout); Cool and Cold need the warm layer, Cold also
  insulation. Home looks follow the Pleasant rule in any band.

## Wardrobe tab

A scrolling grid of Kept pieces (or pieces with no status), sorted by layer
then name, with a scrolling row of Category chips and counts. The chips merge
case and simple plurals (Shirt and Shirts), and pieces with no category show
under "No category". Tap a piece to edit it; a + button adds one. The form covers photo,
item, brand, category, color, size, purchase date, link, Type, Weather mode,
Scenario preference, Short name, Notes and Status ("anything but Kept leaves
this list").

## Shopping tab

Picks grouped by decision (To decide, Liked, Passed). A pick opens its detail:
photos, price, reason, the tentative looks it would unlock (drawn as
collages), and Like / Pass (asks for a reason). Decided on is set to today.

## Development notes

- Find tables with `tableIn(base, name)` and fields with `fieldIn(table, name)`;
  both also accept an id. Never hard-code ids.
- A field the base doesn't have is skipped, so a base mid-migration still loads.
- Shorts are detected from Category ("Shorts") or the name, so bases that file
  shorts under Bottoms work.
- Keep the build small: the element has a source size limit. Today's build is
  about 66 KB.
