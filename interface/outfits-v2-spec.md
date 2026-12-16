# Outfits v2: interface spec

The person's only screen. One Airtable custom element ([source.tsx](source.tsx))
with three tabs: Outfits, Wardrobe, Shopping. This file says what it must do,
so it can be rebuilt on a new base, or redone in another tool, and look the
same.

## Install on a new base

1. Build the base first ([../jobs/setup-base.md](../jobs/setup-base.md)).
2. In Airtable: Interfaces > new interface > a blank page. Add a **custom
   element** bound to the **Outfits** table. Give it access to **Outfits**,
   **My Wardrobe** and **Shopping Shortlist**, with editing on, and to
   **Terms** (Term, Facet, Order, Icon, Maps to, Retired), read only.
3. Run `./build.sh` here and paste `dist/element.tsx` into the element (the
   readable source is over the element's size limit).
4. Keep only this page in the interface (rule: the person's screen is
   Outfits v2 alone).

An agent with the Airtable connector can do steps 2 and 3 with its
custom-element tools; the API alone can't make interfaces.

## Binding: by name only

The element finds tables and fields by **name**, never by id, so the same
build works on every base made from the schema. Missing fields are skipped,
so a half-migrated base still loads.

| Table | Fields it reads or writes |
| --- | --- |
| Outfits | Wardrobe Items, Warm layer, Insulation, Shopping picks, Occasion, Reject, Reject reason, Locked, Retired, No., Last updated by. |
| My Wardrobe | Item, Short name, Brand, Category, Color, Size, Status, Layer, Weather mode, Scenario preference, Photos, Collage crop, Collage cutout, Purchase Date, Product URL, Notes |
| Shopping Shortlist | Product, Short name, Brand, Price, Images, Reason, Decision, Pass reason, Decided on, Type, Weather mode, Collage crop, Collage cutout |
| Terms (read only, optional) | Term, Facet, Order, Icon, Maps to, Retired |

## Outfits tab

**Filters, top to bottom.** Two chip rows. The first filter narrows what the
second counts.

1. **Weather** (first row). Chips:
   - ☀️ **Hot**: band Hot. Looks with no Cold piece.
   - ❄️ **Cool**: band Pleasant. Base-only looks with no Hot piece and no
     shorts outside Home and Workout.
   - 🧥 **+ warm layer**: band Cool. Cool looks that have a Warm or
     Insulation layer. Never Home.
   Chip counts are totals across all occasions.
2. **Occasion** (second row). Counts are within the chosen weather. The
   chips are the base's own occasions, not a list in the code: Terms records
   with Facet "Occasion" and Retired unticked, in Order, each with its own
   Icon. A look tagged with a retired term that has Maps to counts and shows
   under that term. A new base sets its occasions in Terms; the page needs
   no change. With no Terms table or no occasion terms, the chips fall back
   to the Occasion field's choices that have looks or a known icon.

Tapping a selected chip clears it. No chip selected = no filter. The weather
and occasion choices are remembered on the device. A remembered "Cold" from
the older four-band page opens as the warm-layer chip.

**Which looks show.** Hidden: Reject, Retired, and tentative looks (any look
with Shopping picks; those live on the Shopping tab). Occasions retired in
Terms are never chips, even when the Occasion field still has them as choices.

**Order and numbering.** Occasion order, then Hot before All before Cold, then
No. Each card shows the look's own **No.** as "#N", which never changes, so
"#12" in chat means No. 12 (rule R-L9).

**Card.** Serial number, a flat-lay collage of the pieces' cut-outs, short
names, the occasion chip, plus a subtle `Updated by [agent or Manual]` line beneath the outfit name. Pieces grouped by layer: base (Base and Dress
Jacket together), then Warm layer, then Insulated layer, each foldable. A
missing layer shows as "No warm layer yet" with no count.

**Actions on a card.**
- 👎 Reject: asks what's off, saves it to Reject reason, sets Reject, hides
  the look, offers Undo.
- 🔒 Love / freeze: toggles Locked. A locked look is loved and frozen; agents cannot edit, reject, replace, rebuild or retire it. Unlock before changing it.
- 👎 Reject: negative feedback only; it is separate from Locked.
- 💬 Note.
- ✏️ **Edit outfit**: pick pieces per layer from the person's Kept pieces and
  Save. Save sets **Last updated by** to `Manual` for audit attribution. Manual attribution does not lock the look; only Locked protects it. The Edit action is unavailable while a look is locked.

## Wardrobe tab

A grid of Kept pieces (or no status), filterable by Category (one chip per
category, plural and case merged, plus "No category"). Tap to edit; + adds
a piece. The form covers photo, item, brand, category, color, size, purchase
date, link, Layer, Weather mode, Scenario preference, Short name, Notes and
Status. Any status but Kept takes the piece off the list.

## Shopping tab

Picks grouped by Decision: To decide (empty), Liked, Passed. A pick opens its
photos, price, reason, the tentative looks it unlocks (as collages) and
**Like** / **Pass**. Pass asks for a reason (Pass reason). Both set Decided on
to today.

## Code notes

- `source.tsx` is the readable code; `./build.sh` turns it into
  `dist/element.tsx`, the minified file the element accepts.
- Tables and fields are found by name (`tableIn`, `fieldIn`); never hard-code
  ids.
- Shorts are detected from Category ("Shorts") or the name.

## Visual rules

Light and dark mode follow the device. System font, 44px tap targets, chips
pinned at the top while scrolling, tab bar at the bottom.

## Known limits (to fix in the code)

- The element must have the Terms table in its config to read occasions
  from the base. Without it the page falls back to the Occasion field's
  choices, and old choices that can't be removed from a select field may
  show as chips.
- Belt and Socks layers are parked: shown on the Wardrobe tab, not placed in
  looks.
