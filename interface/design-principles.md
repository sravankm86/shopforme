# Interface design principles

The family wardrobe is a consumer fashion app. Keep the experience simple, recognizable and useful.

## Consistency — one entity, one component

- An outfit is the same record wherever the person sees it. Outfits, Explore drill-downs, Wardrobe piece detail, and Shopping watchlist outfit detail must render the same shared `SharedOutfitCard` / `OutfitCard`, with the same garment projection, image carousel (valid try-ons first, collage last), title/number, occasion icons, optional layer presentation, attribution, spacing and action order. The weather filter controls which looks are listed, not the representation of the saved look: show its actual linked layers everywhere.
- Reuse its feedback writer, lock state, note, rejection sheet, error handling and edit flow from every entry point. Never make a second implementation of an entity's card or feedback. An owned active outfit is editable wherever shown; a tentative outfit keeps the same judgment/note controls but composition editing is unavailable until the purchase dependencies are resolved. Locked, retired, ownership and permission gates apply consistently. Do not change the record merely to make a screen look consistent.
- A different entity can have its own card. A watchlist product retains its own price, photos, scenario counts, and **item** Lock (considering purchase) and Reject. Outfit images previewed on that product use the same visual order/layout as outfit media, but the product's actions must never silently act on the previewed outfit. Open the product's Outfits tab for actual outfit cards.
- Reuse interaction components when possible (filters, notes, rejection reasons, status, carousel, icon labels, tap targets). Differences need a concrete semantic or permission reason documented in the corresponding spec, not a separate visual design for each page.

## Interaction and verification

- Minimal-first: no unnecessary headlines, counts, duplicated labels or controls; prioritize outfit imagery and the person's next action.
- The same action has the same meaning and feedback everywhere. A lock/unlock updates only the appropriate judgment fields; preserve notes, protect locked composition and use explicit field/choice IDs resolved from live schema. A failed write must surface its actual error and allow retry; do not report success before the write finishes.
- Test shared-card rendering routes and judgment transitions (including unlock and watchlist item lock/undo, legacy status and rejection) using `node interface/card-contract.test.cjs`; build both entry points, verify existing field permissions and publish both together. When an authenticated interactive session is unavailable, distinguish compilation and synthetic regression checks from live interaction tests. No test may silently change a person's actual feedback.
