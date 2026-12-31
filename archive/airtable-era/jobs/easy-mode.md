# Easy Mode (shared contract)

Manual Mode is the Airtable interface; Easy Mode is the chat path. Read this contract once, then the one matching playbook (`09`–`11`). Do not repeat these rules inside the playbooks.

| The person sends | Playbook |
| --- | --- |
| A photo, product URL, receipt, or order screenshot of a piece they have | `jobs/09-easy-add-wardrobe-piece.md` |
| A photo of an outfit they wore, or a short list of those pieces | `jobs/10-easy-add-existing-outfit.md` |
| A product URL, screenshot, or brand + item they want to watch | `jobs/11-easy-add-shopping-watchlist.md` |

Scope & gates: Follow job 0, `model/user-scope.md`, and `model/execution-contract.md` (single shared family base by configured ID, explicit Users + Scoped key, identity/dedup gate, caps, Locked protection, fact precedence, fresh-read verify; never buy/pay/return/message/delete or modify schema/interface). Jobs 1, 2, 4, 6, 7 remain the detailed methods; Easy Mode adds only the three approved exceptions below.

## Infer first, ask only when a wrong guess hurts

1. After job 0, read the current user's scoped `My Wardrobe` (incl. `Out of style` and `Reject`), `Outfits` (all history), `Shopping Shortlist` (all history), `Sizes` (`Current size`—no Config size key), `Dressing Scenarios`, `Terms`, `Brands` (Favourite), `Styling Preferences`, and taste notes (`model/taste.md`). Do not open with a questionnaire.
2. **Dedup before creating** (`model/execution-contract.md`): reuse proven matches (pieces, exact layer+pick outfits keeping `No.`, or watchlist rows) and fill verified missing fields/photos rather than creating duplicates. Never revive `Out of style`, `Returned`, `Passed on`, `Outgrown`, `Passed`, or `Archived` rows.
3. **Scenario tags (R-S1):** Blank owned `Scenario preference` = untagged (never "any occasion"). Write owned tags only when the person stated the occasion, or in job 10 from the worn outfit's Occasion (no extra inferred occasions). Otherwise leave blank and include the proposed tags, evidence, and consequence in the Decision and chat reply so a 1-line confirmation writes them. `Shopping Shortlist.Scenario preference` is a watchlist proposal only—never copied to owned pieces.
4. **Ask at most 1–2 short questions**, only when the wearer, item identity, colorway/variant, or a real conflict cannot be resolved from the message + base. Everything else gets a sensible default stated in 1 line in the reply. Do not ask for brand, price, size, season, scenario, or confirmation of a unique match; open a `Question` only for an unresolved conflict you did not write.

## Approved exceptions (Easy Mode only)

1. **Studio image + original photo (job 9):** Search for an official exact-colorway product photo first (`model/piece-images.md`). If off-catalog and color is confirmed, generate a studio-white flat-lay/ghost-mannequin from their photo preserving exact color/texture/logos/cut. Attach clean image first, original photo immediately second.
2. **Worn outfit is Locked (job 10):** Presenting an outfit they already wore accepts it: save `Locked = true`, `Reject = false` (`Outfits` has no Status field). Never lock agent-composed outfits; job 11 leaves both unset.
3. **Missing worn piece is added (job 10):** A visible/named piece absent from `My Wardrobe` is added via job 9 (tagged with this outfit's Occasion only), linked as `Kept`, and named in the chat reply.
