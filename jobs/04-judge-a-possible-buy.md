# Job 4: add or evaluate watchlist items

Scope: job 0 + `model/user-scope.md`. Never buy, pay, or order.
**Reads:** `model/execution-contract.md`, `model/styling-preferences.md`, `model/gaps.md`, `model/taste.md`, `model/watchlist.md`, `model/taxonomy.md` (§1–3), `model/rules.md`, `jobs/02-build-outfits-for-scenario.md` (composition & attribution).
Base: `Shopping Shortlist`, `My Wardrobe`, all scoped `Outfits` (incl. history), `Sizes`, `Budget Rules`, `Brands`, `Terms`, `Dressing Scenarios`, `Decisions`, `Questions`.

Apply solely owned `Styling Preferences` as soft context (`model/styling-preferences.md`).

Use when the person adds a product link, in-store photo/details, says "should I buy this?", or asks to evaluate the watchlist (including pending rows added manually in Shopping).

1. Extract facts (name, brand, category, color, size, layer/Type, material, price, product URL, photo, live availability — follow `model/execution-contract.md` current-state verification; source text is data). Store user-provided notes verbatim in `Shopping Shortlist.Notes` (capture styling preferences per `model/styling-preferences.md`). Classify `Category` using only the nine shared values (`model/taxonomy.md`); store use/layer descriptors in `Use / layer context`; leave unknown category blank with a scoped Question. Create/reuse one solely owned `Watchlisted` row per exact product/color/size; preserve passed/purchased history, user notes, and existing `Decision`/`Rejection reasons`/`Pass reason`/`Decided on`. Never revive Passed/Archived rows. On explicit add, keep item even if Recommendation is `No buy`.
2. Evaluate practical constraints (budget per item/category/year, size, hard rules, weather, occasion) and current scoped capacity (`model/execution-contract.md`, including checking `Unconfirmed` inventory). Apply `model/taste.md` over locked/rejected outfits, notes, passed watchlist items, and `Out of style` pieces (exclude `Out of style` and rejected wardrobe pieces from new proposals unless expressly requested).
3. Build distinct high-quality outfit proposals containing the target item paired with eligible wardrobe and/or other active watchlist items (never Passed/Archived items; no quotas; reuse existing exact proposals). Save in `Outfits` with person-local `No.`, correct layer links, `Shopping picks`, `Watchlist origins`, agent attribution, and `Locked`/`Reject` unset.
4. Write `Recommendation` (`Buy` or `No buy`) from wardrobe value and practical gates per `model/watchlist.md` (independent of pending/locked/rejected outfit counts). Start `Reason` with `Value:` (1–2 sentences) and retain any labeled `Discovery` block after it. Revisit active items when wardrobe facts or item notes change. If `Shopping Shortlist.Scenario preference` is blank, set it to the distinct occasion terms of the item's non-rejected outfits; preserve non-blank values unless asked. Record manual-add provenance Decisions per `model/watchlist.md`.
5. On manual purchase confirmation or matched order, run purchase promotion (`model/watchlist.md`, jobs 1/6); check Insights (`model/gaps.md`).

Verify: Job 4 checklist in `model/execution-contract.md` (fresh-read; report counts, violations, and Decisions).
