# Job 2: build looks for a scenario (everyday or custom)

**Mandatory scope:** Complete job 0 and follow `model/user-scope.md` for every read, link, lookup, aggregate and write. All new personal rows carry the current Users link; updates preserve scope. Never modify a shared row or another member’s data without explicit authorization.

**Reads:** model/execution-contract.md, model/styling-preferences.md, model/gaps.md, `model/piece-images.md`, `model/taste.md`, `model/watchlist.md` for watchlist suggestions, `model/rules.md` sections Looks, Weather, Occasions, Limits;
`model/rule-framework.md` section Checking a look. For a trip with no
forecast, `model/taxonomy.md` section 4 (Weather band).
Base: `Dressing Scenarios`, owned pieces, live looks across all occasions,
all rejected looks (including retired/tentative history) and their reasons,
`Gaps`, `Decisions`, Config `home_location`. If AI try-on images are also requested, read
and run `jobs/07-generate-on-person-images.md` after saving the looks.

Read solely owned Styling Preferences (scenario × category × weather), reconciled by job 0; apply source-specific soft context only to relevant candidates, never as hard eligibility or double-counted taste.

The person asks for looks for an occasion, or for a custom scenario ("our trip
to X from 3 to 9 March", "a wedding on Saturday").

Read scoped Config `outfit_repeat_cap_overall` (default `5` when unset) and `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when the key is unset; `[]` means nothing is exempt). Exempt categories ignore both the overall cap and the scenario `Repeat cap`. Read each scenario's `Target outfits` (default `15` when unset), `Repeat cap` (default `3` when unset), `Brief`, `Active` and `Archived`. Skip inactive or archived scenarios. `Target outfits` is a goal, not permission to break a tag or cap. Count each distinct active owned Locked outfit once across weather modes.

Allocate stable No. per current user (next unused integer across their full history, including rejected and retired looks). Recheck before writing; serialize creation per user. Never use base-wide autoNumber.

## 0. Prepare piece images (before composing)

- After job 0, audit every eligible owned piece in the current User's scope (Kept/blank, and confirmed Ordered; not Out of style)
  for collage/try-on readiness using `model/piece-images.md`: verified Photos,
  standalone-first order when available, and Product URL when known. Include
  eligible pieces in all layers; recheck any confirmed Ordered wardrobe
  pieces eligible for a planned look. Count each record once. An on-model-only
  or known incomplete gallery, missing/verifiably wrong primary, or missing
  known Product URL triggers preparation rather than an automatic pass.
- For pieces needing preparation, use the shared acquisition workflow:
  fetch the full exact-style/color gallery, attach verified missing images
  and reorder verified attachments by priority. Set a verified Product URL
  when known. This backfills email scans (job 6), manual adds, watchlist
  promotions and all other wardrobe entry paths, not only job 1. Verify the
  saved attachment set and preserve existing user photos and Notes.
- After best effort, flag pieces still not image-ready using the shared
  policy's Notes exception. Exclude these pieces from collage/try-on
  generation, not from otherwise valid text-only outfit composition. If any
  linked piece is not image-ready, flag the entire look as text-only; do not
  make a partial collage or replace an item with a substitute.
- Track three disjoint counts: already ready at audit, newly prepared to
  readiness, and excluded from image generation after best effort. In the
  run summary report coverage, e.g. "Image prep: 58/66 ready, 6 prepared,
  2 excluded" (64/66 finally ready). Link/identify excluded pieces and
  their reasons in the run summary and scoped Decisions (Note or Bulk
  action); do not claim success on unavailable attachments.
- When this phase is called by job 7 alone, perform image preparation only,
  without composing or changing outfits. Verify readiness of any linked
  wardrobe dependencies before rendering. Preserve all Locked outfit fields.

## 1. Pin down the scenario

- Everyday: match it to an Active Standing scenario.
- Custom: create a `Dressing Scenarios` record with Kind `Trip` or `One-off`,
  Occasion (a Term), Start, End, Location and Scenario status `Planned`. Look
  up the forecast for the place and dates and set Weather bands from the
  bands' Range in Terms (use feels-like). With no forecast yet, use climate
  averages (taxonomy.md, Weather band) and say so. Ask only what you can't
  look up.
- One scenario has one Occasion. A trip that mixes occasions (days out plus a
  dressy dinner) gets one scenario per occasion, same dates and place.
  If it's unclear which occasion a part belongs to, ask once.
- If the place is where the person lives, it's not a trip: use the Standing
  scenarios. Config key `home_location` holds where they live; if it's
  missing, ask and save it.
  Put the person's own words for it in Goals or Constraints.

## 2. Gather what binds the looks

Load all solely owned locked and rejected looks (owned, tentative, transferred and retired history), their precise pieces, Rejection reasons and single contextual notes. Style only Kept/blank pieces, plus confirmed Ordered pieces when the look is planned. Read Status `Out of style` with its Rejection reasons, optional Reject reason, brand, color and silhouette as a strong negative taste signal, alongside rejected outfits. Also read My Wardrobe.Reject on pieces that are still Kept. Exclude both from new compositions unless explicitly requested. Do not modify existing looks because a piece is out of style or rejected. Apply taste.md for ranking; never count pending as negative.

- Rules that apply (see Checking a look): those for this
  occasion and these bands, those linked to the scenario or to pieces.
- The scenario's Brief, Goals and Constraints text. The person's Brief wins.
- Live looks for the same occasion (to reuse and to count repeats).
- Locked looks: never change them; count them first.
- Rejected looks and their reasons across all occasions and history: never
  rebuild an exact combination, even under a different name or occasion. Compare
  sorted linked record IDs per layer; inspect the same core pieces even if shoes
  or outer layers differ. Reject cosmetic variants that do not address the reason.
  An explicit person override must be recorded as a Decision, not inferred.

## 3. Build

Before writing, capture lasting instructions; determine eligible per-role/occasion/weather pieces and remaining per-occasion and overall cap capacity after all live/Locked uses, scenario room and actual compliant candidates. Explain a shortfall before writing; an upper bound is not a promise. Build only compliant candidates within requested scope; record a dated supported Gap with arithmetic, constraints and uncertainty. Hard rules/caps beat quantity. R-S1 across all layers: blank owned tags are ineligible except documented unrestricted/legacy exceptions; name every used blank with evidence. Never silently retag. See execution-contract.md.

For each requested Hot/Cold mode, combine eligible wardrobe pieces into looks per `model/rules.md` (shape,
base compatibility, no mixing Hot-only and Cold-only base pieces, optional suitable Warm and/or Insulation for Cold) and the person's practical constraints, ranking by model/taste.md. Job 4 may also use active watchlist pieces as tentative dependencies, with the source-aware link mapping in watchlist.md. Respect
Limits (overall Config cap and scenario Repeat cap) after counting Locked looks. Categories on the exempt list skip both caps. Trip and
One-off looks count toward a piece's repeat limits but not toward the
Standing occasion caps, unless the person's Rules say otherwise. If a slot
can't be filled well, record or update a `Gaps` record instead of forcing it.
- For coverage runs, prioritize unused eligible pieces, then pairing them with
  less-used eligible pieces (total and per occasion across all live looks,
  counting each linked piece once per look across all three layers). Respect
  the person's caps and hard rules; use user taste as the primary ranking and coverage only as a tie-breaker and
  skip weak combinations rather than fill a quota. Cold base-only looks are valid, even when no extra layer exists. Reuse an eligible all-season look across both modes; count it once toward limits. Recompute counts as you save.
- Before every batch write, re-read rejection history and compare candidates both
  with it and with current live looks. Exclude repeat rejected combinations and
  duplicate physical compositions across live looks, even across names or occasions; if no eligible candidates remain, report why. Run validation/audit.py normalized preflight where possible and same fresh post-flight audit; separately review near-rejected cores. Existing violations never authorize unrequested repair.

## 4. Save and show

- Before changing an existing look, skip it if `Locked` is ticked, and never
  untick it. `Last updated by` (even `Manual`) and the legacy `Human override`
  field are a record only: they don't protect a look.
- Save each new look in `Outfits`: name `<Occasion> <n>` (or the trip name),
  pieces in Wardrobe Items, Warm layer, Insulation as the layer says, Occasion,
  Dressing Scenarios link. For watchlist looks set Shopping picks and Watchlist origins for each candidate piece. When Shopping Shortlist.Scenario preference is blank, set it to the distinct occasions of that item's non-rejected outfits. Set `Last updated by` to your exact agent name/ID
  (not a generic value such as "Agent"). Leave Reject and Locked unticked.
- Whenever an agent changes an existing, unprotected look, set `Last updated by`
  to that agent's exact name/ID in the same Airtable update.
- A person edit is attributed as `Manual` by Outfits v2. `Manual` is audit-only.
  If `Locked` is ticked, no agent may modify, retire, rebuild or overwrite that
  look. Only the person may unlock it. `Reject` is feedback, not a lock.
- For a trip, also give a packing list: each piece once, with how many looks
  it is in.
- Show the looks by `#N` with one line each, and point the person to the
  Outfits v2 page. Mention any gaps, flag text-only looks, and include the
  Step 0 image preparation coverage report.
- If requested as part of outfit generation, run job 7 on the saved live looks;
  with fewer than 3 usable authentic reference photos, skip images without
  blocking outfit creation. Otherwise job 7 can be run independently later.
- Feedback that follows goes through job 5.

## When the trip is over

Set Scenario status to `Past`. Keep its looks (tick Retired if the person
wants them off the page).

Follow job 0 and model/gaps.md for evidence-backed wardrobe Insights; read active/history Gaps, update evidence without overwriting user edits and check actual resolution after confirmed acquisitions.

## Verify before reporting
Mandatory: apply the Job 2 checklist in [model/execution-contract.md](../model/execution-contract.md). Fresh-read affected scoped records and protected baseline, report actual planned/written/verified counts, violations (zero or exact list), unresolved exceptions and where lasting decisions were captured. Failed/unavailable checks are incomplete, never reported as done.
