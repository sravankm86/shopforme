# Outfits v2: interface spec

The main family screen. Follow [design-principles.md](design-principles.md): one entity, one component and action contract. One Airtable custom element ([source.tsx](source.tsx))
with three tabs: Outfits, Wardrobe, Shopping and the member selector in the bottom navigation. Shopping contains Insights, Watchlist and Discovery. Settings is a separate custom element (`dist/settings-element.tsx`). Center the member name and avatar within its own navigation cell, aligning icon and label heights with the other tabs; position the chevron independently. This file says what it must do,
so it can be rebuilt on a new base, or redone in another tool, and look the
same.

## Install on a new base

1. Build the base first ([../jobs/setup-base.md](../jobs/setup-base.md)).
2. In Airtable: Interfaces > new interface > a blank page. Add a **custom
   element** bound to the **Outfits** table. Give it access to **Outfits**,
   **My Wardrobe** and **Shopping Shortlist**, with editing on, and to
   **Terms** (Term, Facet, Order, Icon, Maps to, Retired) and **Dressing Scenarios** (Scenario, Occasion, Scenario status), read only. Do not grant interface access to private reference photos in Config.
3. Run `./build.sh` here and paste `dist/element.tsx` into the Family wardrobe element and `dist/settings-element.tsx` into the Settings element (the readable source is over the element's size limit). Each bundle stays under 98 KB.
4. Add Gaps and Decisions access per [insights-spec.md](insights-spec.md), keeping existing permissions. Insights is the first Shopping tab. Settings needs Users, Config (including Reference photos), Dressing Scenarios, Terms, Sizes, Brands, Budget Rules, My Wardrobe and Outfits.

An agent with the Airtable connector can do steps 2 and 3 with its
custom-element tools; the API alone can't make interfaces.

## Binding: by name only

The element finds tables and fields by **name**, never by id, so the same
build works on every base made from the schema. Missing fields are skipped,
so a half-migrated base still loads.

| Table | Fields it reads or writes |
| --- | --- |
| Outfits | Outfit, Dressing Scenarios, On-person image, On-person image signature, Wardrobe Items, Warm layer, Insulation, Shopping picks, Occasion, Reject, Reject reason, Rejection reasons, Locked, Retired, No., Last updated by, Watchlist origins. |
| My Wardrobe | Item, Short name, Brand, Category, Color, Size, Status, Layer, Weather mode, Scenario preference, Photos, Collage crop, Collage cutout, Purchase Date, Product URL, Notes, Acquisition status, Status evidence, Watchlist source, Reject, Reject reason, Rejection reasons |
| Shopping Shortlist | Product, Short name, Brand, Category, Color, Size, Price, Legacy Price, Product URL, Images, Notes, Recommendation, Reason, Status, Decision, Rejection reasons, Pass reason, Decided on, Type, Weather mode, Scenario preference, Collage crop, Collage cutout. Currency is read when that field exists. |
| Dressing Scenarios (read only) | Scenario, Occasion, Scenario status, Kind, Icon, Target outfits, Outfit target, Active, Archived, Sort order |
| Terms (read only, optional) | Term, Facet, Order, Icon, Maps to, Retired |

## Outfits tab

**Shared shell and filters (4.4).** No app-controlled title/member header. Four tabs and explicit person selector form one bottom navigation; selector retains the circle/initial, member name and chevron, and clears state on change. Leave Airtable/host title bars alone. Every list screen has one compact count/search/filter/add toolbar; search expands only on request, and plus appears only with creation permission. A bottom sheet contains the filter groups, icon or numeric tiles without captions, live facet count badges, soft shadows and an accent selected ring. Accessible names include meaning/count; long press reveals the tile's meaning. No redundant All option: tap an optional selected tile again to clear it. Across groups use AND; multi-status selections use OR within their group. Counts reflect current search and all other draft groups, not the selected value of the same group. Draft selections apply only on Apply (matching count on button); closing cancels, Clear restores defaults in the draft. Toolbar badge shows the number of non-default groups. The outfit cards, edit actions, notes, image carousel, purchase and insight behaviors stay intact.

**Outfits filters.** Exactly one weather required: Hot / Cold, default Cold and persist per person; compatible All-season pieces count in both. Occasion icon buttons follow Dressing Scenarios Sort order and hide inactive or archived scenarios; count badges stay on the icons. Lock status optional Locked/Unlocked (neither = all), mutually exclusive. Search No., outfit name, linked piece names, occasion or contextual note. Use the result count in the toolbar. Cold still includes optional Warm/Insulation; no third outfit weather mode. Scenario targets are edited in Settings.

**Which looks show.** Hidden: Reject, Retired, and tentative looks (any look
with Shopping picks; those live on the Shopping tab). Occasions retired in
Terms are never chips, even when the Occasion field still has them as choices.

**Order and numbering.** Occasion order, then Hot before All before Cold, then
No. Each card shows the look's own **No.** as "#N", which never changes, so
"#12" in chat means No. 12 (rule R-L9).

**Card.** Keep the flat-lay collage large and unobstructed. A compact title row
below the image shows the subtle `#N` beside the short garment names and the
occasion icon(s) with accessible labels. Reserve the same 44px rightmost alignment column used by the card action row so the occasion icon aligns with the action icons below. Do not overlay the serial number or lock
badge over the image, or display a separate Hot/Cold base label. Under the title
and any applicable layer sections, a single action row has the attribution
on the left, always shown as an icon with the name beside it: a person icon with
"Manual", or the standard AI sparkles icon with the agent's name (for example
Claude duet), and note, reject, edit and lock icons on the right. Keep locked
state visible through the lock action or a read-only indicator. Existing notes
display only when requested, not as extra persistent lines. The flat-lay collage combines base (Base and Dress
Jacket together) and every linked Warm layer piece in the same square collage (share upper-column space; names include the visible warm pieces). No separate Warm layer image or foldout. Insulation stays a separate foldable section when linked. Weather filters select eligible looks, but never change a saved outfit card's linked-layer representation. No missing-layer section. Layer links are unchanged by this presentation. If the On-person image attachment count is one for any look, or two for a look with a Warm layer, and its signature matches the current
three layer ID lists and the outfit note (job 7; v2, and v1 only when components match and the note is empty and Shopping picks is empty), the image is a swipeable carousel: AI try-on(s)
first (full ensemble, then base-only when applicable), each marked with an AI
badge and sparkles icon, followed by the wardrobe collage. Swipe only; one
passive dot per slide. A single valid attachment is displayed even when a Warm layer exists. Looks that have Shopping picks are not on this tab; their try-on is valid only under v3, described on the Shopping tab.
Without a valid try-on (missing, invalid count, or stale), the card shows the wardrobe collage alone with no dots. No placeholder or phantom person; hide stale images until
regenerated.

**Actions on a card.**
- 👎 Reject: opens the shared rejection sheet, saves the chosen labels and optional note, sets Reject, hides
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

Category filters and category inputs use exactly the nine shared values in model/taxonomy.md; no legacy or miscellaneous choices.
Each wardrobe thumbnail shows the garment image carousel, short name, muted category beside the name, and the actual Scenario preference icons (scoped term icon, then known icon; an unknown icon gets a labeled question mark). Show each tagged scenario once, with an accessible name and tooltip; if none are tagged, show a muted “No scenarios”. Keep Ordered visible when applicable. No Layer label or photo count on the thumbnail; these remain available in Edit. The outfit usage count is the number of unique active looks in which it occurs, across all three garment link
fields (count each outfit once; exclude rejected, retired and tentative). Tap
opens a detail view with **Outfits** (default) and **Edit** tabs, overall count,
occasion counts/filter and the exact same shared outfit cards with media, layers, attribution and note/reject/edit/lock actions. Zero usage has an explicit empty state. The plus icon opens the existing add form.
The Edit tab preserves the existing form. The form covers photo, item, brand, category, color, size, purchase
date, link, Layer, Weather mode, Scenario preference, Short name, Notes and
Status. The default list is Kept, including blank status and confirmed Ordered. Out of style is hidden there and opens from the Status filter, the same counted icon sheet Shopping uses for Archived. Returned, Outgrown, Passed on and ordinary Unconfirmed stay hidden. The wardrobe piece card has no thumbs-down. Tap the piece and set Status on the Edit tab. Choosing Out of style opens the shared rejection sheet, requires one or more reasons, and writes Status `Out of style`, Reject, Rejection reasons and the optional note. Choosing Out of style again edits those reasons or undoes them. Choosing Kept restores Status Kept and clears Reject and Rejection reasons. The note stays. Ordered pieces cannot be marked out of style. Outfits and Shopping keep their thumbs-down icons.

## Shopping tab — Watchlist

Third tab remains Shopping; its default list shows active watchlisted items, sorted primarily by count of Locked outfits (not suggestion volume). Legacy blank/nonterminal Status rows remain visible unless legacy Passed. Purchased/Archived records persist as history. Each item is a full-width card with the same square frame, title row, spacing and round icon-button row as an Outfits card. The title is the item name only, with no chevron. The frame is one carousel and has no caption under any slide: every Images attachment first, then each available outfit in number order, with valid try-on slides first and that same warm-integrated collage last (insulation stays out of the square), matching the canonical outfit carousel. Rejected outfits are not in the carousel. The carousel is the same horizontal scroll-snap and passive pagination dots as Wardrobe and Outfits: swipe or scroll, with no previous or next arrow buttons. The title opens the item on the Outfits tab. On the price row beside the icon buttons, show the price when known and only the scenarios stored on Shopping Shortlist.Scenario preference. Each is that scenario's icon plus the count of available outfits for it (distinct Locked + Pending whose occasion matches, a repeated composition once, and 0 when that preferred scenario has none). Do not add a scenario line, a "No scenarios" line, a total such as `2 outfits`, a rejected count, an Assessment, accepted/total progress, or text describing the slide. When Scenario preference is empty, the strip is empty. Search may still match the field or, when it is empty, the distinct scenarios of linked non-rejected outfits. Prices use a currency symbol (`$`, `£`, `€`, and the symbol for any other known code). A sale is the current price followed by the original price with strikethrough, for example `£58` and a struck-through `£105`. Icon buttons on the card always change this watchlist item, whichever slide is showing, and match the Outfits set: Note, Thumbs-down, Lock. Lock means the person is considering purchasing this item. It writes Decision Liked, clears Rejection reasons and Pass reason, sets Decided on, and keeps the item on the Watchlist; tap again to undo. It never creates a wardrobe record. Thumbs-down opens the shared rejection sheet. A new pass requires one or more Rejection reasons; the note is optional. It writes Decision Passed, those labels, Pass reason, and Status Archived. On an already passed item the same control opens the sheet to edit the labels or undo. The note button edits the existing Notes field. There is no Move to wardrobe control. A blank Recommendation has no verdict label. The stored Buy or No buy verdict stays on Details and is not rewritten to No buy when nothing is locked. Compact toolbar and sheet: default Watchlist status (includes Promoting), Purchased and Archived history reachable; optional Recommendation (Buy, No buy), actual Category, and at least one/no accepted look. History is reviewable, not a purchase or note-edit action, and the item decision can be changed or undone from that history. Search product name, brand, color, size, category, notes and scenarios. Add via plus (product details/photo/link and exact user Notes); direct additions are queued for job 4, not a live agent invocation.

Item detail keeps the top-level member picker and the four-tab navigation, and splits the item into two tabs so the page does not stack product facts and every outfit. The header title row shows the same scenario-icon and per-scenario count strip, on that existing row, with no chevron. **Details:** the same icon-only Note, Thumbs-down, and Lock buttons as the card, then the product image, name, brand, color, size, category, price (symbol, with a struck-through original price on a sale), product URL, the concise recommendation, and user Notes. There are no text-label action buttons. There is no purchase confirmation action. Lock writes Decision Liked, clears Rejection reasons and Pass reason, sets Decided on, and sets Status Watchlisted unless the row is already Watchlisted, Promoting, or a purchase status (Purchased, bought, owned, moved, or kept). The pressed control is the filled lock icon; tap it to undo. Thumbs-down opens the shared rejection sheet. A new pass requires one or more Rejection reasons and writes Decision Passed, those labels, optional Pass reason, and Decided on, and sets Status Archived unless the row is Promoting or a purchase status. The pressed control is the thumbs-down icon; tap it to edit the labels or undo. Undo clears Decision, Rejection reasons, Pass reason, and Decided on, and returns Status to Watchlisted only when undoing a pass from Archived, Passed, or Removed. The other control changes the decision directly. Saved rejection labels and the pass reason are shown as text. Promoting and Purchased statuses stay put. Passed rows with Status Archived leave the default Watchlist and remain under Archived. The list card shows the same decision with icon buttons, not a Liked or Passed text label. Opening the title lands on Outfits. **Outfits:** saved looks for this item, rendered with the Outfits page OutfitCard unchanged, plus the compact judgment filter. That card's Note, Thumbs-down, and Lock icons are the outfit actions. Do not use a separate shopping outfit card or text Accept, Reject, or Add note buttons. Do not repeat a total outfit count. Recommendation shows the stored Buy or No buy label when one is saved, plus only the Reason `Value:` line, clamped to two lines. It does not repeat a Discovery block or "No approved outfits yet". When Value is missing, say the wardrobe value has not been summarized yet. There is no separate section for a longer write-up. Outfit lock remains separate from the item Lock decision and is not the recommendation. Never present pending proposals as locked successes. Show multi-pick dependencies on the Outfits tab.

Each shopping outfit on the item's Outfits tab (and each Wardrobe/Explore outfit) is rendered through the shared SharedOutfitCard / OutfitCard, unchanged: the same collage, try-on carousel, title row, insulation fold, and icon-only Note, Thumbs-down, and Lock buttons. Do not restyle that card or add a caption under the title. Active owned looks (including a purchased look shown in watchlist history) have the same edit actions everywhere; tentative looks cannot edit composition. Retired or non-editable records are read-only. Thumbs-down opens the same rejection sheet as the Outfits page and passes the chosen labels through. An already-rejected shopping look can undo from that sheet. The shared feedback writer only changes applicable fields; unlock writes Locked=false alone, preserving notes and rejection history. The watchlist item's separate lock resolves field and choice IDs and avoids unnecessary empty-field writes. The look stays in this list. Lock sets outfit Locked and tap again clears it. Thumbs-down sets Reject and stays hidden while the look is locked. The note icon writes the existing Reject reason. Unknown-role pieces are included in the pieces passed into that card. Warm pieces follow the card's collage rule; insulation stays the card's foldable section. Shopping picks are unpurchased dependencies and originate in Shopping Shortlist; wardrobe links are actual pieces. A look may mix several of each. Include rejected history and pending suggestions. Likewise Wardrobe piece detail has counted occasion icons and search; keep detail back/subject and edit tabs. Locked/Reject mutually exclusive, note independent and unchanged when judgment changes; the same existing Reject reason field is the one outfit note. A new Reject requires one or more Rejection reasons; the note stays optional. Existing unlabeled history remains valid. On a locked look the card hides Thumbs-down until Unlock. Item Lock and Reject on the list card and on Details do not change outfit Locked, Reject, the note, or the per-scenario counts, except that a rejected look leaves its scenario's count. Count exact physical compositions once, normalizing promoted wardrobe pieces by Watchlist source. Each scenario count is those distinct available looks whose occasion matches that stored Scenario preference. Rejected compositions are left out. An empty Scenario preference shows no icons.

On the Outfits tab, each outfit card shows the same try-on carousel as Outfits when the attachment count is one, or two if the look has a warm garment, and the signature is current. Current means v3: the three wardrobe ID arrays, the sorted Shopping picks IDs, and the note hash. A v1 or v2 signature is stale while Shopping picks is non-empty, including after a pick is added, removed or swapped. Looks with no remaining picks keep the v2/v1 check. AI try-on slides come first, each with the AI badge, then the flat-lay, with one dot per slide and no arrow buttons. No placeholder when the try-on is missing or stale.

The Shopping screen has no Move to wardrobe control. A confirmed purchase still follows model/watchlist.md from jobs 1 and 6: it creates/reuses a same-owner wardrobe record linked via Watchlist source, preserves original item and history, and substitutes the exact pick in each eligible locked outfit using Watchlist origins. Multiple picks may move independently; only fully acquired looks appear in Outfits. A partially failed transfer remains Promoting and can resume. Pending/rejected suggestions do not move. Ordered uses Status Unconfirmed + Acquisition status Ordered, appears in Wardrobe and in promoted outfits labelled Ordered; uncertain ownership is not ordered. Never modify other family members, invent paid price, place an order, or remove history.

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
4.2 changes weather filter and header controls only; no outfit-data changes or changes to feedback, edit, wardrobe-count or try-on semantics. The wardrobe filter controls read existing fields and computed usage; they never modify records.

## Known limits (to fix in the code)

- The element must have the Terms table in its config to read occasions
  from the base. Without it the page falls back to the Occasion field's
  choices, and old choices that can't be removed from a select field may
  show as chips.
- Belt and Socks layers are parked: shown on the Wardrobe tab, not placed in
  looks.

## Required v4 interface changes (cutover gate)

The shared element is implemented in source.tsx; the v3 element must **not** be installed on the
shared base unchanged. Use one fixed family-member picker in the bottom navigation on all four tabs, populated
from active Users; persist selection locally. Compact bottom-nav member button with circular initial, name and chevron, no extra filter row. The design direction and family-only display scope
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

Category filters and inputs use the nine shared garment values in `model/taxonomy.md`, with one icon per value. Blank remains unspecified, not a filter category.

## 4.14 shared rejection sheet

Use the same device-themed bottom sheet when a wardrobe piece's Status is set to Out of style, and on the Outfits card thumbs-down, Shopping card/Details item thumbs-down and Shopping Outfits thumbs-down on the shared Outfit card. The wardrobe grid has no thumbs-down. Show the exact target, six single-word multi-select chips in two rows of three (Fit, Fabric, Color / Style, Matching, Other), red selected state, optional notes and Reject/Cancel. Disable Reject until at least one choice; Other does not require notes. Submit only on explicit confirmation; show failures, do not silently reject. For existing piece or shopping rejection the active control opens the sheet to edit labels or Undo rejection; ordinary Outfits keeps its existing undo toast. Preserve locks, item lifecycle, category/scenario icons, per-scenario outfit counts, attribution, user scope and existing separate note actions. Store labels on target and log linked scoped Decisions; expose the new fields and existing decision links on both entry pages. No backfill or inferred reasons. See taxonomy.md §10, ontology.md, job 5 and watchlist.md.

## 4.17 Out of style

Wardrobe negative feedback uses the existing piece fields and the shared rejection sheet. The piece detail Status control sets Status `Out of style`. The wardrobe card has no thumbs-down. The default wardrobe filter stays Kept. Out of style is the other Status choice in that filter. Detail shows reasons and the note when present. Undo restores Kept. No new Airtable field.

## 4.16 Explore (Outfits)

Add a text button **Explore** beside the existing icon-only search/filter/add controls. Do not introduce a Browse/Explore tab switch or a new bottom tab. Normal Browse stays default. Explore is a lightweight, consumer view; select an occasion (current Browse occasion if selected, otherwise All occasions), show real active outfit count across both weather modes once, and use three clickable routes:
- **Unlocked outfits**: active owned outfit records that are not Locked, rejected, retired, or tentative. Show actual count to review and use the existing OutfitCard with its judgment/note/edit actions. This is existing work ready for review, not a projected number of new outfits.
- **Shopping watchlist**: actual current watchlist items for the occasion, including legacy active status; exclude passed, archived, purchased and Promoting. Match the stored Scenario preference via scoped aliases; when blank, match non-rejected/non-retired current linked watchlist looks. All occasions includes untagged active items. Tap through to the existing Shopping list/card/detail and actual outfit suggestions, retaining the full item-level scenario counts. No new shopping recommendations, purchase, or invented potential outfit numbers.
- **Most repeated pieces**: count unique active outfit IDs for each piece across all three layer links, sorted by use. Show only pieces used more than once; tap to see those exact outfits with current feedback controls. No blanket claim that repetitions are undesirable (uniform styling is valid).

Show actual item/outfit images where already available; no artificial targets; if an explicit target is later introduced, surface simple progress rather than a separate analytics section. The Explore occasion selector is local and does not modify the normal filter state. Back returns to Explore or Browse; switching members or tabs resets Explore. Insights remains proactive and unchanged. No use of personal context, synthetic records or new stored fields. All existing edits stay under scoped base/feedback controls. Both interface entry points use the same code.


## 4.18 Scenario-first Explore (supersedes the 4.16 navigation)

- L1: Explore always opens a two-column grid of square occasion cards in active scoped Terms order, including occasions with zero outfits; icon, name, locked owned outfit count and target (if set), capped progress bar. No All occasions dropdown. Browse's filters are not changed.
- L2: chosen occasion, same locked/target progress; edit or clear the positive whole-number target on the single active Standing Dressing Scenarios record solely owned by the current member. No default, inherited, ambiguous, or generated target; blank displays no target. The number is the person's goal, not a generation quota or cap.
- Reimagine your outfits offers actual unlocked active owned outfits; Expand your wardrobe offers actual active relevant watchlist items, with the same 4.16 explicit tags or linked-look fallback; both show actual counts and optional existing images. Repeated pieces appear inline as clickable photo/name/count tiles, sorted by descending distinct active owned outfit count, across all three garment-link fields. Count each outfit once across both weather modes whether locked or unlocked, excluding retired, rejected, or watchlist looks. Repetition is not a negative rating or wear count.
- L3: reuse OutfitCard for unlocked outfits or those containing the tapped piece, Shop for filtered watchlist items (and its detail/feedback). No generation, fictitious outfits, extrapolated counts, or purchase. Back goes from L3 to L2 to L1 to Browse. Reset Explore on member or tab switch. Insights unchanged. All target changes are stored on the scoped scenario record, and existing feedback writes are unchanged.


## 4.19 Repeated pieces by category (supersedes the 4.16 repetition cutoff)

A repeated piece is present in **more than two** (3+) distinct active owned outfit records for this occasion, counted across all three garment-link fields once per outfit, irrespective of lock state and weather. Exclude rejected, retired and tentative/watchlist looks. At one or two outfits, omit the piece.

Show nonempty canonical garment categories (Shirts, Sweaters, Pants, Shorts, Outerwear, One-pieces, Sets, Shoes, Accessories) as clickable count chips plus All. All is the default, shows category headings and photo tiles inline; selecting a category shows only that group, with most-used pieces first. The count on a category is qualifying distinct pieces, while a piece's count is distinct outfits. Keep that category selection when returning from a piece drill-down; reset when choosing another occasion or member or switching tabs. Missing/invalid category is surfaced as Needs category for correction, not a garment category; never recategorize a record automatically. Tap a piece for its actual outfits. Treat repetition neutrally; shoes and other garment categories can reasonably repeat differently by occasion and person. This interface threshold does not alter scoped composition/repeat limits or automatically create a shopping recommendation or Insight.

## 4.21 Minimal-first design and execution verification
Use the existing single Airtable interface, fewest necessary controls, clear defaults and no avoidable person maintenance. Clarify overloaded destinations before creating a new surface. Owned blank Scenario preference shows No scenarios (untagged), not universal styling permission. Agent eligibility gate is R-S1; do not silently rewrite tags or existing looks. Verify actual interface/config and commit/version after any deployment; see execution-contract.md.
