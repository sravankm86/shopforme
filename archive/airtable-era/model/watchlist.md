# Shopping Watchlist & purchase lifecycle

Physical table: `Shopping Shortlist` (each new personal row has exactly one User). Active rows: `Status = Watchlisted` (or blank/nonterminal legacy status with non-Passed Decision). `Promoting` = recoverable purchase move in progress. `Purchased`, `Archived`, and legacy `Passed` = history (inactive; never delete or auto-convert). Item-level `Liked`/`Passed` is product interest only, separate from outfit `Locked`/`Reject` and `Recommendation`. Capture clear styling notes in `Styling Preferences` (`model/styling-preferences.md`) without changing judgments. For UI layout/cards/controls, see `interface/outfits-v2-spec.md`.

## Composition & recommendation
- **Layer links:** Owned garments link via `Wardrobe Items` (Base, Dress Jacket, Shoes), `Warm layer`, `Insulation`. Watchlist garments link via `Shopping picks` (layer from `Type`; `Dress Jacket` uses `Type = Base` + `Use / layer context = Dress Jacket`). Any mix allowed; never build with Passed/Archived items or duplicate physical compositions.
- **Trigger:** Agent-added watchlist items run job 4 immediately; UI-added rows queue (`Reason = Manual watchlist add; awaiting evaluation`) for job 4's next sweep. Re-evaluate when piece notes or wardrobe facts change value. Prefer owned pairings when equally appealing.
- **Saving looks:** Save proposals as real scoped `Outfits` (person-local `No.`, `Locked`/`Reject` unset, contextual note in `Reject reason`, every unpurchased pick in both `Shopping picks` and `Watchlist origins`).
- **Recommendation & Reason:**
  - `Recommendation` = `Buy` or `No buy` from wardrobe value and practical gates (`model/discovery-scoring.md`)—completely independent of whether outfits are Pending, Locked, or Rejected and independent of item `Liked`/`Passed`. Never write "No buy yet" or withhold `Buy` due to pending outfits.
  - `Reason` starts with `Value:` (1–2 sentences: occasions, weather, sizing, or combinations added/improved—no outfit-judgment status or score dump). Retain any labeled `Discovery (Job 3)` / `Discovery (Job 8)` block after it.
  - `Notes` = verbatim user text (never overwritten by agent).
- **Scenario preference:** If blank when job 4 saves proposals, set to the distinct occasion terms of non-rejected outfits for that item; preserve non-blank values unless asked. Watchlist scenario tags are proposals only—never copied onto owned `My Wardrobe` pieces.
- **Outfit evidence counts:** Distinct `Locked, non-Reject` active/transferred outfits enabled by the item (multi-pick looks are conditional on buying remaining picks; report solo vs conditional separately). Counts sort the list and feed `model/taste.md`—they never set `Recommendation`.

## Item decisions (person-owned fields)
- **Liked (considering purchase):** `Decision = Liked`, clears `Pass reason` & `Rejection reasons`, sets `Decided on = today`, sets `Status = Watchlisted` (unless already `Watchlisted`, `Promoting`, or purchased).
- **Passed:** `Decision = Passed`, `Rejection reasons` (≥1 label from `model/taxonomy.md` §10), optional `Pass reason`, `Decided on = today`, sets `Status = Archived` (unless `Promoting` or purchased).
- **Undo:** Clears `Decision`, `Pass reason`, `Rejection reasons`, `Decided on`; restores `Status = Watchlisted` only when undoing a pass from `Archived`/`Passed`/`Removed` (never touches `Promoting`/`Purchased`).
- Agents must never overwrite person item decisions, invent a pass reason, or build new looks with Passed/Archived items. Log a scoped Decision on rejection, edit, or undo.

## Confirmed purchase promotion (jobs 1 & 6 only)
1. **Trigger:** Only explicit manual confirmation or a matched authentic order line for the same User (match URL/SKU → brand+product+color+size; ambiguous/other-person stops and asks; never auto-purchase).
2. **Upsert wardrobe piece:** Create or reuse one same-owner `My Wardrobe` row linked via `Watchlist source` (preserving user Notes and purchase facts; never flip `Out of style`/`Returned`/`Passed on`/`Outgrown` back to `Kept` without asking). Set `Acquisition status = Ordered` (`Status = Unconfirmed`) for confirmed incoming orders, or `Received` (`Status = Kept`) on receipt.
3. **Transfer locked looks only:** For each same-owner `Locked, non-Reject, non-Retired` look using this pick, re-read links and lock immediately before write. Replace **only** this pick ID with the purchased wardrobe ID in its `Type` layer (`Wardrobe Items`/`Warm layer`/`Insulation`), remove it from `Shopping picks`, and union all former/remaining picks into `Watchlist origins`. Preserve ID, `No.`, name, occasion, note, lock, and original `Last updated by`. (Sole composition-link exception to `Locked`—never redesign.) Look stays in Shopping while other active picks remain, then moves to Outfits once none remain. Try-on signature invalidates automatically (`model/piece-images.md`).
4. **Pending/rejected suggestions:** Do not transfer; keep as history. If a user later locks a pending look with purchased dependencies, resolve those dependencies before transferring.
5. **Finalize:** Set `Shopping Shortlist.Status = Purchased` only after verifying the wardrobe link and every locked substitution. If interrupted, mark `Promoting` and resume idempotently via `Watchlist source` (no duplicates). Log scoped Decision(s), check Insights resolution (`model/gaps.md`), and report moved/remaining/skipped counts.

## Discovery & manual-add provenance
- On first job 4 evaluation of a UI manual add (`Reason = Manual watchlist add; awaiting evaluation`), log a scoped Decision (`Manual watchlist add`, `Kind = Item added`, `Made by = Person`, linked `Picks`) before replacing the marker. Chat adds log that Decision at creation.
- Preserve Job 3/8 `Discovery` blocks after `Value:` in `Reason`.
