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
   **Terms** (Term, Facet, Order, Icon, Maps to, Retired) and **Dressing Scenarios** (Scenario, Occasion, Scenario status), read only. Do not grant interface access to private reference photos in Config.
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
| Outfits | Outfit, Dressing Scenarios, On-person image, On-person image signature, Wardrobe Items, Warm layer, Insulation, Shopping picks, Occasion, Reject, Reject reason, Locked, Retired, No., Last updated by, Watchlist origins. |
| My Wardrobe | Item, Short name, Brand, Category, Color, Size, Status, Layer, Weather mode, Scenario preference, Photos, Collage crop, Collage cutout, Purchase Date, Product URL, Notes, Acquisition status, Status evidence, Watchlist source |
| Shopping Shortlist | Product, Short name, Brand, Category, Color, Size, Price, Product URL, Images, Notes, Recommendation, Reason, Status, legacy Decision/Pass reason/Decided on, Type, Weather mode, Scenario preference, Collage crop, Collage cutout |
| Dressing Scenarios (read only) | Scenario, Occasion, Scenario status |
| Terms (read only, optional) | Term, Facet, Order, Icon, Maps to, Retired |

## Outfits tab

**Filters, top to bottom.** Two compact chip rows for Weather and Occasion, then a single toolbar containing the filtered live-look total, a grouped lock/unlock control and a separate circular plus icon (white in dark mode, black in light mode), divided by a subtle vertical separator.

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

3. **Lock status** (two icon toggles in a shared outlined control in the toolbar, separated from the plus action: lock
   and unlock). Both unselected (default) means all looks. Tapping lock shows
   Locked only, tapping unlock shows Unlocked only, and tapping the selected
   icon clears it. No per-option counts; the look total reflects the selected
   weather, occasion and lock status. Keep weather and occasion chip counts and
   their existing filter logic unchanged.

Tapping a selected weather or occasion chip clears it. No chip selected = no filter. The weather
and occasion choices are remembered on the device. A remembered "Cold" from
the older four-band page opens as the warm-layer chip.

**Which looks show.** Hidden: Reject, Retired, and tentative looks (any look
with Shopping picks; those live on the Shopping tab). Occasions retired in
Terms are never chips, even when the Occasion field still has them as choices.

**Order and numbering.** Occasion order, then Hot before All before Cold, then
No. Each card shows the look's own **No.** as "#N", which never changes, so
"#12" in chat means No. 12 (rule R-L9).

**Card.** Keep the flat-lay collage large and unobstructed. A compact title row
below the image shows the subtle `#N` beside the short garment names and the
occasion icon(s) with accessible labels. Reserve the same 44px rightmost alignment column used by the card action row so the occasion icon aligns with the action icons below. Do not overlay the serial number or lock
badge over the image, or display a separate Hot/Cool base label. Under the title
and any applicable layer sections, a single action row has the attribution
on the left, always shown as an icon with the name beside it: a person icon with
"Manual", or the standard AI sparkles icon with the agent's name (for example
Claude duet), and note, reject, edit and lock icons on the right. Keep locked
state visible through the lock action or a read-only indicator. Existing notes
display only when requested, not as extra persistent lines. Pieces grouped by layer: base (Base and Dress
Jacket together), then Warm layer, then Insulated layer, each foldable. A
missing layer shows as "No warm layer yet" with no count. If the On-person image attachment count is one for any look, or two for a look with a Warm layer, and its signature matches the current
three layer ID lists and live outfit's note (job 7; compatible with v1 only when components match and the note is empty), the image is a swipeable carousel: AI try-on(s)
first (full ensemble, then base-only when applicable), each marked with an AI
badge and sparkles icon, followed by the wardrobe collage. Swipe only; one
passive dot per slide. A single valid attachment is displayed even when a Warm layer exists.
Without a valid try-on (missing, invalid count, or stale), the card shows the wardrobe collage alone with no dots. No placeholder or phantom person; hide stale images until
regenerated.

**Actions on a card.**
- 👎 Reject: asks what's off, saves it to Reject reason, sets Reject, hides
  the look, offers Undo.
- 🔒 Love / freeze: toggles Locked. A locked look is loved and frozen; agents cannot edit, reject, replace, rebuild or retire it except exact confirmed purchase substitution and derived media. Unlock before changing it.
- 👎 Reject: negative feedback only; it is separate from Locked.
- 💬 Note icon beside Reject. Tap to expand the existing note editor on the
  next line; Save or Cancel closes it. Existing note uses the same stored field
  (`Reject reason`, on a live look) and is indicated by the filled icon. Editing or clearing a note makes its previous try-on stale under job 7's signature check; the note is styling direction for that look only.
- ✏️ **Edit outfit**: pick pieces per layer from the person's Kept pieces and
  Save. Save sets **Last updated by** to `Manual` for audit attribution. Manual attribution does not lock the look; only Locked protects it. The Edit action is unavailable while a look is locked.

**Add outfit.** The header offers a high-contrast circular plus icon with the accessible label `Add outfit` if creation is permitted. Choose one
active Occasion and a matching Active or Planned Dressing Scenario (auto-select
when exactly one), optionally name it, select distinct kept/blank-status wardrobe
pieces per appropriate layer, and save with Last updated by = Manual; Reject,
Retired, Locked unset. No shopping picks. Lock separately if desired.

## Wardrobe tab

A grid of Kept pieces (or no status) plus confirmed Ordered acquisitions, clearly labelled. The top toolbar shows the matching piece count, a search icon that expands a search field (item name, short name, brand, category, color or layer), and a separate high-contrast circular plus icon labeled `Add piece` when creation is permitted. Four lightweight dropdowns with custom chevrons sit in a single row (two columns on very narrow screens) and filter by Category (case and simple plurals merged; includes No category), Occasion (the piece's Scenario preference tags, normalized by Terms aliases; includes Untagged), Weather (the stored Weather mode, with All shown as All-season), and # Outfits (exact unique active-look usage counts, including zero). Each dropdown defaults to no filter; search and all four filters combine with AND. Show the matching piece total and Clear filters when active. Each item shows the
number of unique active looks in which it occurs, across all three garment link
fields (count each outfit once; exclude rejected, retired and tentative). Tap
opens a detail view with **Outfits** (default) and **Edit** tabs, overall count,
occasion counts/filter and the actual outfit cards with all layer sections and
any valid AI try-on. Zero usage has an explicit empty state. The plus icon opens the existing add form.
The Edit tab preserves the existing form. The form covers photo, item, brand, category, color, size, purchase
date, link, Layer, Weather mode, Scenario preference, Short name, Notes and
Status. Kept/blank and confirmed Ordered appear; ordinary Unconfirmed or other statuses are hidden.

## Shopping tab — Watchlist

Third tab remains Shopping; its default list shows active watchlisted items, sorted primarily by count of Locked outfits (not suggestion volume). Legacy blank/nonterminal Status rows remain visible unless legacy Passed. Purchased/Archived records persist as history. Each row shows image, name, price, Buy/No buy, and Locked/Rejected/Pending counts. Add via plus (product details/photo/link and exact user Notes); direct additions are queued for job 4, not a live agent invocation.

Item detail: product image, name, brand, color, size, category, price, product URL, editable user Notes, Recommendation with explanation and distinct outfit counts, optional purchase confirmation action, then the saved outfits it enables. Display linked garments by role and explicitly label every one Wardrobe, Wardrobe · Ordered or Watchlist. Shopping picks are unpurchased dependencies and originate in Shopping Shortlist; wardrobe links are actual pieces. A look may mix several of each. Unknown role is shown as unclassified, not silently omitted. Include rejected history and pending suggestions; filter by judgment. Locked/Reject mutually exclusive, note independent and unchanged when judgment changes; the same existing Reject reason field is the one outfit note. Reject is optional note, no automatic rules. On a locked look Unlock before Reject or structural edit. No item-level Like/Pass taste buttons. Count exact physical compositions once, normalizing promoted wardrobe pieces by Watchlist source. Agent verdict is refreshed by job 4; without a locked outfit, display No buy yet, never pretend raw proposals are successes. Show multi-pick dependencies.

Move to wardrobe is an explicit manual confirmation (Ordered vs already own). It creates/reuses a same-owner wardrobe record linked via Watchlist source, preserves original item and history, and substitutes the exact pick in each eligible locked outfit using Watchlist origins. Multiple picks may move independently; only fully acquired looks appear in Outfits. A partially failed transfer remains Promoting and can resume. Pending/rejected suggestions do not move. Ordered uses Status Unconfirmed + Acquisition status Ordered, appears in Wardrobe and in promoted outfits labelled Ordered; uncertain ownership is not ordered. Never modify other family members, invent paid price, place an order, or remove history.

See model/taste.md and model/watchlist.md. The UI uses existing three wardrobe layer fields and Shopping picks, with added provenance and user context.

## Code notes

- `source.tsx` is the readable code; `./build.sh` turns it into
  `dist/element.tsx`, the minified file the element accepts.
- Tables and fields are found by name (`tableIn`, `fieldIn`); never hard-code
  ids.
- Shorts are detected from Category ("Shorts") or the name.

## Visual rules

Light and dark mode follow the device. System font, 44px tap targets, compact
sticky filter header, reduced inter-card spacing, tab bar at the bottom.
This is a presentation-only revision: no data-field changes and no change to existing outfit filters, feedback, lock, edit, wardrobe-count or try-on semantics. The wardrobe filter controls read existing fields and computed usage; they never modify records.

## Known limits (to fix in the code)

- The element must have the Terms table in its config to read occasions
  from the base. Without it the page falls back to the Occasion field's
  choices, and old choices that can't be removed from a select field may
  show as chips.
- Belt and Socks layers are parked: shown on the Wardrobe tab, not placed in
  looks.

## Required v4 interface changes (cutover gate)

The shared element is implemented in source.tsx; the v3 element must **not** be installed on the
shared base unchanged. Use one fixed family-member picker in the existing header on all three tabs, populated
from active Users; persist selection locally. Compact outlined selector with name and
chevron, no extra filter row. The design direction and family-only display scope
are approved; final visual mock approval gates implementation. No default collaborator or
implicit first person. Until selected, show no personal records. Scope every
record query (including terms, scenarios, shopping, linked garment options,
look counts and search) to Users contains selected ID OR blank for shareable tables.
Outfits, Rules and Budget Rules must have Users exactly [selected ID]; hide and
report any blank or multi-user row. Recompute counts
and filters on switch; cancel open edits and clear cached data. Never render
out-of-scope linked records. In forms show Users; new records default to selected
user, existing rows show their full scope and changes require authorization.
Outfit creation and edit use a single read-only owner, the current user. Never
allow a blank owner, multiple owners, or sharing an outfit. Rules and Budget Rules
have the same single-owner requirement. Form changes to shareable rows require
explicit authorization; cancel pending forms when switching users.
Use writable per-user No.; generate next unused number including history;
validate concurrency. Write Scoped key on name or Users changes. Reference
photos remain exclusively in scoped Config, not interface access. Test both
users' list counts, create/edit, shared wardrobe items/events, rejection, locks and try-on
carousel; verify no cross-user data leakage through any detail or picker.
Existing v3 interfaces stay untouched. Do not publish v4 until these changes
and the migration validation pass. Outfits are numbered per owner using the current scoped history and a local reservation; Airtable cannot guarantee atomic uniqueness across simultaneous devices, so avoid concurrent creation for one user and reject duplicate numbers until reconciled. Family-only, not security isolation from
other collaborators.
