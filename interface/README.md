# Interface

> **Current spec: [outfits-v2-spec.md](outfits-v2-spec.md).** Where this
> file differs (filter order, chip names), the spec wins.

One Airtable custom element that holds the whole app: three tabs (Outfits,
Wardrobe, Shopping) with a tab bar at the bottom. The same code runs on every
person's base because it finds tables and fields by name
([../model/airtable-mapping.md](../model/airtable-mapping.md)).

## Files

| File | What |
| --- | --- |
| source.tsx | the code running on the live page today, in compact form (React, Airtable interface SDK). The older readable v2.1 source is in git history; the live code has the v3 behavior in [outfits-v2-spec.md](outfits-v2-spec.md) |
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

- **Scenario row** (first, pinned): one chip per scenario that has live looks,
  with its count. Canonical scenarios first, then the person's own.
- **Weather row** (second, pinned): Hot | Pleasant, Cool, Cold. Counts are
  looks where that layer exists. Home shows only Hot and Pleasant. The choice
  is remembered on the device; default Pleasant.
- **Card**: the look number "#N", a flat-lay collage of cut-outs (outer layer
  drawn largest), short names under it, and a label "Hot base" or "Cool base".
  In Cool the warm layer image shows below; in Cold the insulation too. Each
  layer folds. A missing layer shows as a gap, with no count.
- **Actions**: 👎 asks what's off and hides the look; 👍 Good; 🔒 Locked
  (locked looks can't be rejected); 💬 note saved to Reject reason.
- **Hidden**: retired, rejected and tentative looks (those with picks).
- **Band logic** ([facets.md](../model/facets.md#weather-band)): Hot shows looks
  without Cold pieces; Pleasant shows cool bases (no Hot piece, no shorts
  outside Home and Workout); Cool and Cold need the warm layer, Cold also
  insulation, and never Home.

## Wardrobe tab

A scrolling grid of Kept pieces (or pieces with no status), filterable by
type. Tap a piece to edit it; a + button adds one. The form covers photo,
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
- Keep the build under the element's size limit (today about 61 KB).
