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


## Vercel PWA design contract

- The authenticated PWA is the consumer surface. Mobile navigation stays at the bottom; larger screens use the same destinations in a side rail. The active family member is always visible and changes immediately from a dedicated picker. Never let an older request replace another member's wardrobe.
- Action and status labels are plain language. Product purchase is explicit: mark ordered or received, without implicitly changing outfit feedback. The Watchlist Lock represents considering a purchase; outfit Lock freezes composition. Keep label semantics and API contracts intact. A failed action stays open with the actual error; no false success.
- Browse cards show photos first, concise names, occasion labels/icons, and accurate active outfit counts. Details, historical outfits and editing are available without overloading browse cards. Use the same OutfitGallery/OutfitCard on all surfaces; compact grids use the identical component and open its full-size controls.
- Outfit collages use a warm, light neutral studio canvas (`#ebe9e4`) with white product tiles (`#ffffff`), dark neutral placeholder text and unobtrusive grey pagination in both light and dark mode. Preserve original garment image colors and use contained images without tints, filters or cropping. The app chrome and non-collage photo slides retain their normal theme.
- Explore starts with the person's scenario cards and actual locked-vs-target counts. Show unlocked outfits, potential watchlist outfits, and repeated pieces. A repeat means usage in more than two distinct active outfits within that scenario; group by garment category, including Shoes separately. Do not invent targets or use repetition alone as a styling judgment.
- Separate owned, ordered, review, and archived pieces into disjoint views; leave purchase stage and condition unchanged in storage. Every count must match its visible collection. Filters must clearly show scope and offer reset. Avoid stale item details and scroll position when changing destinations.
- Agent activity is visible, refreshed while active, and reports real state/errors. Technical details are secondary. Insights show recorded evidence or explicitly say none is recorded. Do not fabricate recommendations, evidence, or task completion.
- Verify `cd web && npm run typecheck && npm test`; exercise responsive navigation, filters, cross-linked outfit cards, feedback failure/retry, and task status in a preview or synthetic data fixture. Do not use live household records for destructive test actions. Onboarding, data model, API/auth, automation and stored styling rules are outside a presentation-only change.

## Navigation and responsive browsing

- Drill into any linked outfit, owned piece, or watchlist item and return to the originating view, including occasion scope, list filters and scroll position. Keep browse views mounted across destinations and clear navigation state when switching profiles.
- Keep a single Add action in a screen header; don't repeat it in the list. Use consistent scenario icons and aligned scenario cards. On narrow screens constrain media height so the name and primary actions remain within easy reach, without cropping important product detail.
- Outstanding tasks distinguish queued, running, delayed and failed. Delayed is an observation, not a terminal state. Refresh status without repeating the job; don't submit a matching outstanding request.
- Owned and watchlist pieces reuse the same details editor for facts, scenario tags, price, notes, and image gallery. Only owned pieces have a condition and only ordered pieces can be marked received. Do not claim saved prices or stock are current without verification.
- Insight cards show the actionable problem/solution first and expand evidence; never silently replace a conflicting occasion from prose. Let the person correct the linked occasion and validate it in their scope. Preserve original evidence.
- QA uses an isolated profile and clearly marked synthetic records (no copies of personal photos, sizes, or preference data). Archive QA profiles after live testing; do not delete their history. Do not run chargeable model jobs without explicit approval. For every release test real submissions and post-reload readbacks, and report failed or untested paths.

## Background job recovery

- The event service accepting an event is not proof a worker ran. The Activity technical details include a no-AI connection test that completes only when the registered worker writes back to the scoped activity record.
- A delayed queued task can be cancelled without deleting history. An agent run with `dismissed` status means the person cancelled it before the worker claimed it. Queued-to-running and queued-to-dismissed must be atomic and mutually exclusive. Running tasks cannot be cancelled through the queue control. Every worker must check the claim before model calls or writes and deduplicate event delivery by run ID.
- After deployment, confirm Inngest Production > Apps has the current public production endpoint registered, verify all six functions are visible, and run the no-AI connection test on an isolated QA profile before claiming task execution is fixed. Do not replay real historical events without explicit permission.
- Shared-link intake must name an active family member when more than one is available; unknown or archived identifiers never fall back to another member. Dispatch failures must be reflected in the task status and surfaced to the caller.

### Outfit accuracy and image recovery (P0)
All outfit cards show the actual linked garments as the composition title, with the recorded title preserved separately. Historical AI imagery without verifiable provenance stays accessible but must not be presented as current. A newly generated image records its exact garment-role composition, styling note and image ID; changed compositions invalidate that provenance. On a visual edit, automatically queue a replacement when the profile enables AI try-ons and the occasion is not Home. Keep the current wardrobe collage visible during generation, show queued/running/failed state on the card, and provide an explicit retry in Activity. No automatic historical regeneration or modification of locked outfits.
A retry creates a separate task linked to the original, with household/profile scope and original input validated again. Cancel only delayed queued tasks; never pretend a running task is safely cancelled.

### Fast wardrobe and shopping review (P1)
Keep the first outfit row's name and actions within a typical screen height; use contained, not cropped, imagery. Wardrobe has a separate Needs attention queue for absent photos, missing basic details, untagged pieces and unconfirmed condition, without changing their lifecycle or guessing data. Shopping distinguishes recorded prices, unconfirmed outfit suggestions and those requiring additional purchases. Keep full evaluation accessible but collapsed. Insights distinguish linked possible solutions from explicitly resolved needs, order accepted/open work before history and expose possible occasion mismatches without guessing corrections.
