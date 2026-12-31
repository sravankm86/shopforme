# Job 11: Easy Mode — add a shopping watchlist item

Scope: job 0 + `jobs/easy-mode.md` + `model/user-scope.md`. Never buy, pay, or order.
**Reads:** `jobs/easy-mode.md`, `model/execution-contract.md`, `jobs/04-judge-a-possible-buy.md`, `model/watchlist.md`, `model/taste.md`, `model/styling-preferences.md`, `model/piece-images.md`, `model/taxonomy.md` (§1–5), `model/rules.md`, `validation/audit.py` (when Python available); `jobs/07-generate-on-person-images.md` only if generating try-ons.
Base: `Shopping Shortlist`, `My Wardrobe`, `Outfits`, `Sizes`, `Brands`, `Budget Rules`, `Terms`, `Dressing Scenarios`, `Decisions`, `Questions`, Config `person_reference_photos`.

Chat shortcut for adding one item to watch (URL, screenshot/photo, or brand + item; "considering for X" optional). Full watchlist sweep or "should I buy this?" → job 4.

## Minimum Input
Product URL, screenshot/photo, or brand + item name. Store any user note verbatim in `Shopping Shortlist.Notes` (never put agent recommendation in `Notes`).

## Auto-Infer (delta over job 4)
- **Product facts:** Extract title (`Product`), `Brand`, `Color`, `Product URL`, clean `Images` (primary first), current numeric `Price`, `Currency` (ISO code), and `Original price` when on sale (if `Original price` is absent on an older base, fall back to `Legacy Price` as `<current> <ISO> (sale, was <original> <ISO>)`). Never invent a sale or stock level.
- **Size & live stock:** Use `Sizes.Current size` for that `Category`; verify live availability in session; set `Size` and `Last Checked = today`; record source + date in `Reason` after `Value:`.
- **Layer, Category & Scenario:** `Type` = `Base`/`Warm`/`Insulation`/`Shoes` (dress-jacket cut → `Type = Base` + `Use / layer context = Dress Jacket`). `Category` = 9 canonical values or blank. `Weather mode` from fabric or blank. Infer `Scenario preference` on this shopping row only (proposal—never copied to owned pieces).
- **Up to 2 pending outfits:** Compute remaining cap capacity first (`model/execution-contract.md`); build up to **2** distinct compliant pending looks (`Locked = false`, `Reject = false`, `Retired = false`, person-local `No.`, item in `Shopping picks` + `Watchlist origins`, agent `Last updated by`). Respect caps, R-S1 (no untagged owned pieces), rejections, and `Out of style` exclusions; if only 1 (or 0) complies, state the arithmetic rather than forcing weak looks. Run `validation/audit.py` preflight & postflight when available.
- **Try-ons & Recommendation:** If scoped `person_reference_photos` has ≥3 authentic photos, run job 7 on these looks only (`v3` signature; a friend's photo is a product reference, not a user try-on); else skip without blocking. Write `Recommendation` (`Buy`/`No buy`) + `Reason` (`Value:` 1–2 sentences) per `model/watchlist.md`; keep row even on `No buy`. Log manual-add Decision at creation (`Kind = Item added`, `Made by = Person`, linked `Picks`).

## Never Assume / Ask When (max 2 questions)
Ask only for: (1) multi-colorway page where user didn't pick a color (don't assume site default); (2) saved size is out of stock (ask whether to still watch, unless they already said watch anyway). If `Sizes` has no entry, leave `Size` blank without inventing stock. Note Kept overlap or `Out of style` clashes as a caveat, not a question.

## Chat Reply (short verdict)
Price + currency (+ original price if on sale), live stock for saved size, inferred `Scenario preference`, pending outfit numbers (`#N`, `#N`) with 1-line pairings (or shortfall arithmetic if <2), any Kept/`Out of style` caveat, and whether try-ons were attached or skipped. Never describe pending looks as accepted or `No buy` as "no outfits yet".

Verify: Job 11 checklist in `model/execution-contract.md` (fresh-read item + outfits; report counts, audit result, stock date/source, and zero purchase).
