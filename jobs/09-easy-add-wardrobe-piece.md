# Job 9: Easy Mode — add a wardrobe piece

Scope: job 0 + `jobs/easy-mode.md` + `model/user-scope.md`.
**Reads:** `jobs/easy-mode.md`, `model/execution-contract.md`, `jobs/01-add-item-from-link.md`, `model/piece-images.md`, `model/taxonomy.md` (§1–3, §6); `model/watchlist.md` for confirmed purchases.
Base: `My Wardrobe`, `Outfits`, `Shopping Shortlist`, `Decisions`, `Sizes`, `Brands`, `Terms`, `Dressing Scenarios`, `Config`.

Chat shortcut for adding a piece the person owns/received/ordered (brand, price, size optional). If still considering it → job 11. If they want to confirm every field → job 1. Follows job 1 except the deltas below.

## Minimum Input
One of: phone photo, product URL, receipt, or order screenshot. If a URL/screenshot has no sign of ownership, ask once: wardrobe (job 9) or watchlist (job 11).

## Auto-Infer (delta over job 1)
- **Layer & Category:** `Layer` (`Base`/`Warm`/`Insulation`/`Shoes`, or `Dress Jacket` per taxonomy §1; never write Shopping `Type`). `Category` = one of the 9 canonical values (blank only if indistinguishable).
- **Color, pattern, fabric, weather:** `Color` (blank if unconfirmed). No Pattern field → append `Pattern: …` to `Notes`. Fill `Fabric Composition` if blank. Set `Weather mode` (`Hot`/`Cold`/`All`) from fabric/cut, or leave blank and note in chat.
- **Scenario preference (R-S1):** Propose tags from similar Kept pieces/outfits, but write only if stated by the person or passed from job 10; otherwise leave blank and state proposed tags + evidence + untagged consequence in the Decision and reply.
- **Title & optional facts:** Unique `Short name` (`brand + color + type`, omit brand if unseen) + `Item`. Populate `Brand`, `Size`, `Price Paid`, `Retailer`, `Product URL`, `Purchase Date`, `Order Number` only when shown; flag a size mismatch vs `Sizes` without editing `Sizes`.

## Never Assume / Ask When (max 2 questions)
Ask only for: (1) ambiguous wearer across active Users; (2) genuine colorway/fit contradiction between photo and page; (3) existing `Out of style` match before treating as Kept again. Never ask for inferred layer/category/scenario/brand/price.

## Output & Quality Standards
- One scoped `My Wardrobe` row (or existing match updated in place). `Status = Kept` if physical/received; unshipped order → `Status = Unconfirmed`, `Acquisition status = Ordered` (never if wearer uncertain).
- **Photos (Easy Mode Exception #1):** Search for exact official clean colorway photo first (`model/piece-images.md`). If off-catalog and color is confirmed, generate a studio-white flat-lay/ghost-mannequin from their photo preserving exact color/texture/logos/cut. Attach **clean/studio photo first, user's original photo second**, then any other verified gallery views. Note in `Notes` whether primary is official or generated (preserving user text).
- Log `Decisions` (`Kind = Item added`, `Made by = Agent on person's ask`, link piece, include any proposed tags + evidence). Check `model/gaps.md` for Insights resolution. Do not run job 2 unless asked.

## Chat Reply
Confirm by `Short name`: photo order (studio/official first + original attached), `Layer` & `Category`, `Scenario preference` (written tag or `untagged` + proposed occasions/evidence for 1-line confirmation), and any default to correct.

Verify: Job 9 checklist in `model/execution-contract.md` (fresh-read; report counts, violations, and Decisions).
