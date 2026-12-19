# Schema changes

Current version: 4.25

Job 0 reads only this file to check a base. When you change the repo in a way
existing bases must follow, raise the version here and in
`wardrobe-base.schema.json`, and add what changed, newest first.

The single global Airtable `Config.schema_version` is the authoritative applied
schema version and the only compatibility gate. If an existing global
`Config.repo_version` row is present, keep it equal to the verified applied
`schema_version` when completing an upgrade; it is an informational mirror,
not a separate version check. Preserve historical migration notes and do not
advance either value before the required verification. Any shared method or interface change other agents must follow requires a repo commit and CHANGES/schema version in the same change. Publisher owns verification and version bump; report exact mismatch and stop.

## 4.25
- Settings is a dedicated Interface page (`dist/settings-element.tsx`). Family wardrobe (`dist/element.tsx`) keeps Outfits, Wardrobe and Shopping. Shopping tabs are Insights (open-count badge), Watchlist, Discovery. Insights leave the bottom tab bar. Do not bundle Settings into `dist/element.tsx`. Both bundles stay under 98 KB.
- Dressing Scenarios gain Icon, Brief, Weather band (Hot/Cold/Both, default Both; Cool maps to Cold), Target outfits (default 15 until set), Repeat cap (default 3 until set), Active, Sort order, Archived. Archive only; never delete. Outfits header icons follow Sort order and hide inactive or archived scenarios. Outfit target remains a legacy alias.
- Scoped Config keys `outfit_repeat_cap_overall` (default 5 when unset) and `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when unset; `[]` means nothing is exempt). Exempt categories ignore overall and per-scenario caps. Remove hard-coded shoe exemptions from generation and audit.
- Existing Family - Wardrobe base: add the new Dressing Scenarios fields; seed each person's Config caps; seed Target outfits 15, Repeat cap 3, Active true and Sort order on existing scenarios when blank; publish Family wardrobe and the new Settings page. The old standalone Insights page (`pagYHsmA1zXm5GsZK`) can be retired or repurposed as Settings after Insights is verified inside Shopping. Advance applied/mirror versions only after verification.

## 4.24
- Interface-only and design-method release; no table, field or record migration. Add interface/design-principles.md and use SharedOutfitCard for Outfits/Explore, Wardrobe detail and Shopping outfit detail: same media, title, layer presentation, attribution, actions and note/rejection/error handling. Weather filters select looks rather than hide linked layers on one card. Watchlist product media mirrors canonical outfit preview order; product judgment remains independent.
- Fix shopping outfit unlock writing additional rejection fields against the Locked protection gate; minimal shared judgment writes preserve notes and labels except actual rejection/undo. Watchlist item lock, pass and undo resolve live schema field/choice IDs and avoid unnecessary empty writes. Preserve ownership/permission gates and protected/retired history. Add synthetic regression checks, build both existing custom elements and publish together before applied/mirror version advancement.

## 4.23
- Add `Styling Preferences` context table: exactly one owner, exact Scenario link, nine canonical Category choices (multiple for combinations), Hot/Cold Weather; blanks unknown, never global. Preserve original Context quote and linked source, source key, status and capture date; Confirmed remains soft. Rules retain practical constraints and legacy history.
- Capture direct styling feedback with job 5 and reconcile scoped UI/manual notes at the next job 0. Jobs 2/3/4/7/8 use relevant context without double-counting evidence, violating rules or changing source judgments. Authorize historical backfill per member; verify notes, ownership, links and dedupe, record scoped Decision, then advance applied/mirror versions. No UI or background automation change.


## 4.22
- Method only. No new table, field, choice, record migration, or interface rebuild. Easy Mode chat playbooks: `jobs/easy-mode.md` and jobs 9–11. Agents file a photo or link through chat. Manual Mode stays the interface.
- Three Easy Mode exceptions, none of which waive `model/execution-contract.md`: a job 9 studio image may be generated from the person's own photo when no exact listing exists, with that photo kept second; job 10 sets Locked on an outfit the person presents as one they wore; a piece missing from that outfit is added through job 9.
- Owned Scenario preference stays R-S1. Easy Mode may propose tags in chat. It writes an owned tag only from the person's words or from the occasion of a worn outfit they just presented. Watchlist scenario tags stay on the shopping row.

## 4.21
- Instruction-only plus field-description update; no new fields, choices, outfit/wardrobe migration or UI rebuild. Mandatory execution-contract.md for instruction capture, hard-rule precedence, preflight capacity/shortfall, numerical fresh audit, individually approved preference guesses, exact fact evidence and cross-source identity, mixed orders/UPC returns, exhaustive status eligibility, fresh advice and minimal single-UX design. Include executable normalized-snapshot outfit validator and synthetic tests.
- R-S1: blank owned Scenario preference means untagged, with documented person-confirmed unrestricted or pre-tagging exceptions; update existing field description. Preserve existing looks and tags; conflicting personal rules require explicit owner-approved supersession. Watchlist proposals and authorized purchase transfer remain distinct. No automatic deletion, merge or personal history rewrite.
- Each job links required verification checklist; align taxonomy/rules/taste/gap/watchlist/image models. Personal rules belong only in scoped base; verify repo, field description and approved rules/Decisions before applied/mirror version bump.

## 4.20
- Interface only, on top of 4.19. No new field and no record migration. Wardrobe piece cards no longer show a thumbs-down. Tap a piece and change Status in its detail. Choosing `Out of style` opens the shared rejection sheet (one or more reasons, optional note) and writes the same Status, Reject, Rejection reasons and note as before. Choosing it again edits those reasons or undoes them. Choosing Kept restores Status Kept and clears Reject and Rejection reasons; the note stays. Other status changes still save with the detail form and clear that rejection when leaving Out of style. Out of style remains a Status filter. The default list stays Kept. Outfits and Shopping thumbs-down icons are unchanged.
- Rebuild and verify both interface entry points. Both bundles stay under 98 KB. Then advance global schema_version and the repo_version mirror.

## 4.19
- Explore's Repeated pieces section includes only pieces appearing in more than two distinct active owned outfits for the selected occasion. Count all three garment-link fields once per outfit, across both weather modes, regardless of lock state. Exclude rejected, retired and watchlist looks.
- Group by the nine canonical garment categories; provide All and clickable nonempty category filters, each showing the number of qualifying pieces. Keep inline photo tiles, outfit counts and the exact outfit drill-down; preserve the selected category on return, reset on scenario/member/tab changes. Missing/invalid classification is labeled Needs category for correction, not a taxonomy value.
- Treat repetition as neutral evidence, not a universal problem or an automatic buying signal. A category/occasion's acceptability depends on the person's context and explicit scoped rules; never equate the Explore threshold with styling repeat limits. No changes to generation, Insights, taxonomy or records. Rebuild and publish both custom elements.

## 4.18
- Explore is scenario-first. Tap a standing occasion card (locked owned outfits / target across weather once); open Reimagine your outfits (existing unlocked owned outfits), Expand your wardrobe (existing relevant watchlist), and inline Repeated pieces (tap any piece for the exact active outfits containing it). No new analytics or speculative look counts. Existing outfit and shopping cards and actions are reused; back returns through the scenario grid. Both interface entry points share the implementation.
- Add optional number field `Dressing Scenarios.Outfit target` (precision 0). A positive integer is a person-set goal for locked owned outfits, not the generation quota or hard cap. Blank means no target. Only the one active standing scenario owned solely by the current member supplies the occasion target; never assume a shared target, duplicate target, or a default number. Save or clear the goal in Explore or the base; seed only on explicit person approval. Expose Kind, Scoped key and Outfit target in both page elements.
- Rebuild and publish both existing custom elements. Verify target field and scoped values, navigation/counts and configuration before advancing the global applied and mirror versions.

## 4.17
- Add My Wardrobe.Status choice `Out of style`. No new field. Reuse Status, Reject, Rejection reasons and Reject reason. Seed the Piece status term `Out of style`. Do not rewrite existing rows. A kept piece marked out of style leaves the default wardrobe and is excluded from new looks; undo restores Status Kept and clears Reject and Rejection reasons. The optional note stays. Existing looks are not rewritten.
- Existing base, on `My Wardrobe` only: add the single-select choice `Out of style` to Status. Keep Unconfirmed, Kept, Return started, Returned, Outgrown and Passed on. `setup/build_base.py` adds that missing choice when the field can be updated, and seeds the term when it is absent. If the select cannot be edited by the API, add the choice by hand before publishing.
- Wardrobe cards and piece detail use the same icon-only thumbs-down as Outfits and Shopping. It opens the shared rejection sheet. The default list is Kept (including blank and confirmed Ordered). Out of style is a Status filter, same pattern as Shopping's Archived. Rebuild both interface entry points. Both bundles stay under 98 KB. Then advance global schema_version and the repo_version mirror.

## 4.16
- Interface-only Explore entry point beside search/filter/add icons on Outfits; no new tab, table, field, record migration, or Insights change. Opens an occasion-focused view (initially current browse occasion, otherwise All occasions), counts active scoped outfits once across weather, and provides three clickable routes: Unlocked outfits (existing non-retired/non-rejected owned looks with Locked=false), Shopping watchlist (existing active non-passed non-promoting items matching selected occasion tags, with actual non-rejected non-retired linked look fallback when blank), Most repeated pieces (actual distinct same-scope outfit usage across layer links; show counts, not judgments).
- Reuse OutfitCard and Shopping cards/details/feedback; links back to Explore and normal Browse, retaining browse filters. Do not generate outfits/products, assert purchase impact, invent a target, or interpret repetition as bad style. Member switches clear Explore state. Rebuild and verify both existing interface elements before advancing schema_version and repo_version.

## 4.15
- Interface only, on top of 4.14. No new field and no record migration. Shopping cards and the item deep-dive use the Wardrobe and Outfits carousel. Horizontal scroll-snap and passive dots only. No previous or next arrows. The item title has no chevron.
- Scenario preference and outfit counts share one inline strip on an existing row: the card's price row, and the deep-dive title row. Each stored Shopping Shortlist.Scenario preference is its scenario icon plus the count of available outfits for that scenario (distinct Locked + Pending, 0 when none). No separate scenario line, no "No scenarios" fallback, and no total such as `2 outfits`. An empty Scenario preference shows no strip.
- Shopping item actions on the card and in the deep-dive stay the icon-only Note, Thumbs-down, and Lock buttons. Thumbs-down opens the 4.14 rejection sheet and requires one or more Rejection reasons. No text Add note, Accept, or Reject buttons.
- The Shopping Outfits tab renders the existing OutfitCard. Its thumbs-down opens the same rejection sheet and passes the chosen labels through. An already-rejected shopping look can undo from that sheet. No separate shopping outfit card.
- Rebuild and verify both interface entry points. Both bundles stay under 98 KB. Then advance global schema_version and the repo_version mirror.

## 4.14
- Shared rejection taxonomy across wardrobe pieces, outfits and watchlist items: exact six multiple-select options Fit, Fabric, Color, Style, Matching, Other; descriptions in model/taxonomy.md §10 and ontology.md. Fit is separate from objective size; Style on outfits means the overall styles do not work well together. Multiple reasons allowed; at least one for new rejection, optional notes even Other.
- Add `Rejection reasons` to My Wardrobe, Outfits and Shopping Shortlist; add My Wardrobe `Reject` checkbox and optional `Reject reason` multiline text. Preserve existing outfit `Reject reason`, watchlist `Pass reason`, item decisions and all ownership/lifecycle fields. No backfill or record migration; legacy unlabeled rejection stays valid. Current rejection writes stay on their target, with scoped Decisions history. Undo clears active labels. Rejected pieces stay owned and visible; exclude from new agent looks unless explicitly requested, never cascade to existing looks.
- Shared bottom sheet on wardrobe cards, outfit cards and watchlist cards/Details and watchlist outfit review. Expose the new fields and decision links in both custom elements; rebuild and publish. Validate exact choices, compilation, permissions and both releases before advancing global Config.schema_version/repo_version.

## 4.13
- Shopping cards and item Details show the existing Shopping Shortlist.Scenario preference, with the same icons as a wardrobe piece. When that field is empty, show the distinct scenarios of the item's linked non-rejected outfits. No new table or field. No record migration.
- Shopping card actions are Note, Thumbs-down, and Lock, in that order, matching the Outfits icon set. Lock writes Decision Liked, clears Pass reason, sets Decided on, and keeps the item on the Watchlist; tap again to undo. Thumbs-down writes Decision Passed, an optional Pass reason, and Status Archived unless the row is Promoting or a purchase status; tap again under Archived to undo. Note writes Notes. Card buttons act on the watchlist item. Opening the item still lands on its Outfits tab. Remove Move to wardrobe from the card and from Details. Jobs 1 and 6 still perform a confirmed purchase; the interface does not start one.
- Shopping prices use a currency symbol. A sale shows the current price and the original price with strikethrough, not a currency code or "Sale · was".
- Replace `<accepted>/<total> outfits accepted` with the count of available outfits (distinct Locked + Pending). For example, `2 outfits` or `1 outfit`. Rejected outfits leave that count and the card carousel. Accepted and pending stay. No Assessment.
- Rebuild and verify both interface entry points. Both bundles stay under 98 KB. Then advance global schema_version and the repo_version mirror.

## 4.12
- Interface: the Shopping list uses full-width cards in the Outfits card layout. Each image frame is one carousel — every Shopping Shortlist.Images attachment, then each suggested outfit as the warm-integrated collage, then that outfit's valid try-on — with swipe, chevrons and dots, and no caption under the slides. Round icon buttons on the card write the item only: Accept and Reject use the existing Decision, Pass reason, Decided on and Status rules; the note button writes the existing Notes field; the hanger runs the existing wardrobe move. Accept never creates a wardrobe record. Outfit Accept, Reject and note stay on the item's Outfits tab. Progress stays `<accepted>/<total> outfits accepted`. No Assessment. No new tables or fields.
- Rebuild and verify both interface entry points, then advance global schema_version and the repo_version mirror. No record migration.

## 4.11
- Shopping Details can accept or reject the watchlist item itself, using existing Shopping Shortlist fields only. Accept writes Decision Liked, clears Pass reason, sets Decided on, and sets Status to Watchlisted unless the row is already Watchlisted, Promoting, or a purchase status (Purchased, bought, owned, moved, or kept). Reject writes Decision Passed, an optional Pass reason, and Decided on, and sets Status to Archived unless the row is Promoting or a purchase status. Undo clears Decision, Pass reason, and Decided on, and restores Watchlisted only when undoing a pass from Archived, Passed, or Removed.
- Liked and Passed are the person's item decision. They do not change outfit Locked or Reject, Recommendation, or outfit progress. Progress stays `<accepted>/<total> outfits accepted`. Move to wardrobe still works for an active item. Do not overwrite the person's item decision or revive a passed row. No new fields and no record migration.
- Rebuild and verify both interface entry points, then advance global schema_version and the repo_version mirror.

## 4.10
- Interface only: Wardrobe thumbnails prioritize actual Scenario preference icons, with accessible labels, muted category beside the item name, and unchanged outfit usage count. Untagged pieces visibly say No scenarios; retain Ordered status, hide Layer and photo count from cards, preserve carousel and editable fields.
- Rebuild and verify both existing interface entry points, then advance global schema_version and the repo_version mirror. No wardrobe data, outfit, permission, or field migration.

## 4.9
- Rationalize garment categories (23→9): Shirts, Sweaters, Pants, Shorts, Outerwear, One-pieces, Sets, Shoes, Accessories. Jeans/Trousers merge into Pants. Follow the explicit migration mapping and classification guidance in model/taxonomy.md; generic historical upper/lower labels require actual item evidence. Do not create new categories.
- My Wardrobe.Category is a closed single-select. Shopping Shortlist, Gaps, Sizes and Budget Rules retain their existing text field types with the same closed allowed values; blanks mean unknown or broad scope, not a tenth category. Rules.Category remains a separate rule grouping. Add Shopping Shortlist.Use / layer context and Sizes.Size scope to preserve non-category values; retain notes and scope. Retire obsolete Category Terms, preserving aliases and historical mappings when unambiguous.
- Update all wardrobe/shopping/insight category filters, icons and input forms to show only the nine choices. Use Layer and garment composition roles for look construction. No changes to locked outfits, person notes or shopping history.
- Migration: inspect each scoped row, classify using evidence, preserve non-category information and record scoped Decisions; unresolved items get Questions. Verify all nonblank garment Category values are canonical; manually remove retired My Wardrobe dropdown options and confirm the exact nine. Rebuild and verify both interface entry points. Only then advance global schema_version and existing repo_version mirror together to 4.9.

## 4.8
- Shopping Details shows Buy or No buy, when saved, plus only the Value line. A blank Recommendation has no verdict label, and there is no extra write-up section. Until Value exists, say the wardrobe value has not been summarized yet.
- Shopping suggestions show outfit progress only as `<accepted>/<total> outfits accepted` (accepted = distinct Locked looks; total = locked + rejected + pending). Do not show a rejected count. Rejected looks stay on the Outfits tab.
- Each shopping outfit has labeled Accept and Reject controls. Accept sets Locked; Reject sets Reject. Unlock an accepted look before rejecting it. No new fields and no record rewrite.
- Rebuild and publish both interface entry points. Advance schema_version only after that verification. No record migration.

## 4.7
- Interface release 4.7: Shopping detail recommendation/Value line, shared try-on/flat-lay carousel and Overview/Outfits tabs; existing navigation retained (details below).
- Shopping Recommendation is independent of outfit Lock/Reject. Agents store Buy or No buy from wardrobe value and practical gates, and start Reason with a one- or two-sentence `Value:` line (occasions, weather, sizing, combinations). Keep any Discovery block after that line. The interface shows only the Value line, never the discovery block and never "No approved outfits yet". Outfit counts stay on the Shopping Outfits tab. No new fields and no rewrite of existing Reason text.
- Shopping outfit cards use the Outfits collage and try-on carousel (AI try-on with badge, then flat-lay, dots). Provenance (Wardrobe, Wardrobe · Ordered, Watchlist, unclassified) is a caption under the title. Item detail is two tabs: Overview and Outfits. The member picker and four-tab navigation stay as they are.
- Try-on signatures: looks with Shopping picks use v3 (three wardrobe ID arrays, sorted Shopping picks IDs, note hash). Looks without picks keep v2, and v1 still matches when the note is empty and there are no picks. Changing Shopping picks invalidates v3. Job 7 may generate try-ons for eligible shopping looks. Do not regenerate valid non-shopping images only to change the prefix.
- Rebuild and publish both interface entry points. Advance schema_version only after that verification. No record migration.

## 4.6
- Add Gaps.Suggested solution (single-line text). Gap is the concise issue (about two short lines); suggested solution is one brief actionable next step. Evidence and legacy fields remain internal; preserve person Notes. Existing legacy/closed rows may leave the solution blank. No change to canonical lifecycle, ownership or discovery gates.
- Insights cards display issue, solution, status and icon-only Accept/Reject/Edit actions, with scoped closed resolvers when applicable. Center the bottom member name and align its avatar/label with the other tabs. Expose the new field to both existing custom elements, rebuild, publish and verify; keep other visible fields and permissions unchanged.
- Review explicitly requested active insights against current wardrobe evidence; close obsolete or duplicate observations without claiming purchase or user rejection, preserving notes/history and recording a linked Decision. Advance schema_version only after verification.

## 4.5
- Interface-only: the Cold-mode wardrobe flat-lay collage now includes every linked Warm layer garment alongside the base pieces in one square image, with no separate Warm layer section. Piece detail collages follow the same rule. Hot mode remains base only; Insulation remains its separate foldable section. No changes to component links, locked outfits, signatures, existing AI images, or schema fields. Rebuild and publish both interface entry points; verify before advancing global schema_version.

## 4.4
- Interface-only: four-tab shared shell with bottom member selector, no app title header; single compact counted search/filter/add toolbar; icon-only counted filter sheet, no redundant All controls, mandatory binary outfit weather. Counts reflect search and other facet groups. Existing detail lists use the same filter sheet. No wardrobe, outfit, watchlist or insight rows/fields change.
- Grant main and legacy Insights entry elements the union of their existing scoped visible fields (Gaps and Decisions included, Config excluded). Rebuild from interface/source.tsx for both entry points (initial tab outfits / insights). Preserve page URLs, permissions, current member selection, and all user actions. Publish and verify both entries before advancing global schema_version; no data migration.

## 4.3
- Job 8 scans favourite-brand arrivals/sales; Brands.Favourite already exists. Product discovery uses practical gates, evidence-based score and existing Reason/Decisions; no watchlist schema change.
- Physical Gaps stays; user-facing Insights adds Evidence, Category, Layer, Occasions, Weather bands, Insight status (Open/Accepted/Rejected/Closed), Source (Agent-identified/Manual), Observation key and Resolver pieces (to My Wardrobe; inverse Resolved insights). Decisions.Insights links to Gaps (inverse Decisions). Gaps has one exact owner.
- Existing shared bases: retain original Status, Missing piece, Size needed, Notes, links and all rows. One-owner legacy Open/Picks ready/blank map to Open; Filled/Dropped map to Closed historical (do not assert a user rejection or confirmed resolver). Leave unknown Source/Evidence blank until supported; never fabricate history. Stop on ambiguous owner. Preserve any already migrated Insight status. Use the new field exclusively for lifecycle.
- Add Insights page to the existing family interface with scoped priority grouping, evidence, user actions, manual add, closed resolver links. Manual Watchlist adds record provenance in existing Reason until job 4 records a linked Decision. See interface/insights-spec.md.
- Verify scope, fields, mapped statuses and published interface before advancing global schema_version. No unrelated records deleted or overwritten. Legacy Gap status Terms remain historical; the new Insight status field is canonical.

## 4.2
- Binary dress-for modes Hot and Cold; legacy Pleasant and Cool map to Cold. Garment Weather mode stays Hot/Cold/All, with All compatible with both. Keep fields and links; no new outfit fields. Cold has optional suitable Warm and/or Insulation, independently; absence alone never invalidates a Cold base or creates a gap.
- Existing shared v4 bases only: resolve Users before migration; map and deduplicate Weather bands on each owned/applicable Dressing Scenarios and Rules row, leave blanks untouched, preserve ownership and all other data. Retire each scoped Pleasant/Cool Weather band Term with Maps to Cold, preserve original ranges and definitions for history; expand the scoped Cold Range to the union of old non-Hot ranges (ask if ambiguous), update definition and Order. Preserve Hot Range and garment tags.
- Supersede conflicting active per-user mandates for legacy band/layer requirements and old header controls with scoped replacements, preserving original statements and link history; log Decisions. Do not overwrite unrelated personal rules. Existing locked outfits and their links/notes/images remain untouched. Review any previous gaps for absence of optional layers on future planning runs, not automatically delete.
- New schema has only Hot and Cold choices for Rules/Dressing Scenarios. Existing bases: after verifying no records use legacy choices, remove unused Pleasant/Cool options manually if connector cannot edit select options. Agents must not use those options even if still present. Do not add or expose private reference-photo fields. Verify the normalized records, Terms, rule history, and published interface before updating global schema_version; if old unused choices remain, record this compatibility exception and tell the person.
- Outfits header: compact binary weather menu, occasion icon cards with counts, exclusive All/Locked/Unlocked counted segments, plus; keep all active scoped occasions available (extra occasions in a menu). No separate result count; no outline borders in header. Private reference photos stay in Config.
 
## 4.1
- Shopping Shortlist becomes the user-facing Shopping Watchlist. Add Notes (user contextual text) and Recommendation (Buy/No buy); reuse Reason for agent explanation, Status for Watchlisted/Promoting/Purchased/Archived. Preserve all legacy data and item-level Decision; new taste comes exclusively from outfit feedback.
- Add My Wardrobe.Acquisition status (Ordered/Received) and Watchlist source (link to Shopping Shortlist); add Outfits.Watchlist origins (link) for purchase provenance. Reuse existing Status Unconfirmed for confirmed incoming pieces only when Acquisition status is Ordered; never count ambiguous ownership as ordered.
- One existing outfit note (Reject reason) plus optional mutually exclusive Locked/Reject. Preserve legacy Notes field. Watchlist and wardrobe links remain distinct; multiple watchlist dependencies supported. Only locked suggestions transfer on confirmed purchase; substitute exactly the purchased piece and retain notes/judgment/number/history.
- Update jobs, taste/watchlist model and interface; preserve old records/choices without mass edits. Verify deployed existing shared-family interface and additive fields before updating global schema_version.

## 4.0
- Fresh shared family base only. Users identity table; multi-link Users, Scoped key and Migration key on all 13 existing tables. No legacy base upgrade.
- Config key + scope, global versions only; personal photos remain in single-user Config. Terms and Brands may be shared explicitly; imports preserve individual records until approved for consolidation.
- Outfits, Rules and Budget Rules each require exactly one Users link. Blank or multiple Users is invalid; no sharing, no cross-owner rule supersession. Generic rules remain in repo.
- Outfit No. changes from autoNumber to writable per-user stable number. Preserve exact legacy number; never re-number. Legacy fields retained in staging. Look lookup is derived.
- Jobs and interfaces use explicit user scope; see model/user-scope.md and interface/outfits-v2-spec.md. Migration is two-pass, validates link IDs and attachment sets; cutover after verified approval.

## 3.6
- Interface-only revision: black `+ Outfit` and `+ Piece` buttons, aligned occasion and action icons, wardrobe search and Category / Occasion / Weather / # Outfits dropdowns. Filters combine and use existing piece tags and active unique outfit counts; data fields and outfit behavior are unchanged.
- Rebuild and publish the existing custom element from `interface/source.tsx`, retaining all table and field permissions. No new tables, fields, or Terms; record this version after successful interface deployment.

## 3.5
- Add Config attachment field `Reference photos` and seed the `person_reference_photos` row (Value `ai`, no attachments). Keep references private in the person's base. Do not infer or copy photos from chat or another base.
- Add Outfits fields `On-person image` (attachment, exactly one valid image per look), `On-person image signature` (text), `On-person image generated by` (text). Leave empty until job 7 succeeds. Do not replace legacy Images or the live wardrobe collage.
- Rebuild the existing custom element from `interface/source.tsx`. Retain its current table/field permissions and add Outfits primary field, Dressing Scenarios link, On-person image and signature; give read-only access to Dressing Scenarios (Scenario, Occasion, Scenario status). Do not expose reference photos to the interface. Keep Outfits create/update permissions.
- Outfits: add manual owned-only creation, All/Locked/Unlocked filter, and optional AI try-on as second carousel slide. Wardrobe: live unique outfit count across all three piece links, default Outfits detail tab grouped by occasion, existing Edit tab.
- Job 7 provides optional reference-gated derived-media generation for new or existing live looks. The only exception to Locked is the separately attributed derived image metadata; no outfit composition, feedback, lock, status or original attribution changes.
- No existing records or fields deleted, renamed, or overwritten in the migration. Set schema_version only after base schema/config verification; report interface deployment separately.

## 3.4
- Outfits v2 takes its occasion chips from Terms (Facet Occasion): active terms in Order, with their Icon; a retired term with Maps to shows under its replacement. Give the page's custom element read access to Terms (Term, Facet, Order, Icon, Maps to, Retired) and rebuild it from `interface/source.tsx`.
- Give each active Occasion term an Order and an Icon. Occasion names stay the person's own; nothing about them goes in the code.

## 3.3
- Separate outfit feedback from audit attribution: `Reject` is the thumbs-down signal; `Locked` means loved and frozen. Remove `Good` from the schema; a lock is the positive signal and hard protection.
- `Last updated by` is audit-only (`Manual` or exact agent name/ID), never a feedback or protection signal.
- `Human override` is legacy: leave the field as is; it no longer protects a look. Only `Locked` does.
- Keep the legacy Airtable `Good` field untouched until the person explicitly approves deleting it; agents and the interface must stop reading or writing it.

## 3.2
- Add Outfits field `Last updated by` to record the agent name/ID for agent writes or `Manual` for person edits. Any `Manual`/`User` value protects the look from agent changes; `Human override` remains the hard lock.
- Outfits v2 writes `Manual` and sets `Human override` when a person saves an outfit edit.

## 3.1
- Add Config key schema_version (the schema version this base matches) and last_order_scan (job 6).
- No longer used, ask before deleting: tables Style DNA and Discrepancy Log; Dressing Scenarios fields Frequency, Climate, Formality; Outfits fields Rating, Images.
- Weather band ranges are the person's own: keep the Range values already in Terms.

## 3.0
- First version of this schema.
