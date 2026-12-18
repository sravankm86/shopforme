# Job 10: Easy Mode — add an existing outfit

**Mandatory scope:** Complete job 0 and follow `jobs/easy-mode.md` and `model/user-scope.md` for every read, link, lookup, aggregate, and write. The outfit has exactly one owner, the current user. Never modify a shared row or another member's data.

**Reads:** `jobs/easy-mode.md`, `model/execution-contract.md`, `jobs/09-easy-add-wardrobe-piece.md`, `jobs/02-build-outfits-for-scenario.md` (image readiness, collage, `No.`), `jobs/07-generate-on-person-images.md` (signature only), `model/piece-images.md`, `model/taxonomy.md` §4–7, `model/rules.md` (Looks, Weather), `model/taste.md`, `model/gaps.md`, `validation/audit.py` when Python is available. Base: `My Wardrobe`, `Outfits`, `Dressing Scenarios`, `Terms`, `Decisions`, Config `home_location`.

Use this when the person sends a photo of themselves wearing an outfit, or a short list of pieces they wore. Scenario is optional. This is a look they already wore, not a request to invent looks (that is job 2).

## Minimum Input

A photo of the person wearing the outfit, or a short text list of the pieces they wore. Nothing else is required.

## Auto-Infer

Dedup first (contract). Then:

- **Pieces.** Match each visible or named piece to this user's `My Wardrobe` rows with Status Kept or blank. Skip Status `Out of style`, Returned, Passed on, Outgrown, and a Kept piece with Reject set, unless they explicitly pointed at that row. Confirmed Ordered pieces match only when they named that incoming piece.
- **Missing piece (approved decision).** If a visible or named piece is not in `My Wardrobe` at all, do not drop it and do not stop. Run job 9 on that piece: studio image first, original or crop second, Layer and Category inferred, Status Kept. Set that new piece's `Scenario preference` to this outfit's Occasion only. Link the new row. A crop from the outfit photo is the original for job 9 when they did not send a separate item photo. Do not retag an existing piece to make the audit pass.
- **Scenario.** Infer Occasion from the photo or list and from similar outfits and Standing scenarios. Use one of the person's existing Occasion terms (R-L3, R-S2). Do not invent a term.
- **Weather.** Outfits have no weather field. Infer Hot or Cold from the photo, the setting, and the pieces' Weather mode (taxonomy §4). Link the Active Standing `Dressing Scenarios` row for that occasion when one exists. Do not overwrite Weather bands that are already set. If you create a scenario because none exists, set Kind `Standing`, Scenario status `Active`, Occasion, and Weather bands to the inferred mode, and say so.
- **Outfit number.** Allocate the next unused `No.` across this user's whole outfit history, including rejected and retired. Recheck before writing. Never use a base-wide autonumber (job 2).
- **Name.** Set `Outfit` to `<Occasion> <No.>`.
- **Collage.** Put Base, Dress Jacket, and Shoes in `Wardrobe Items`, Warm pieces in `Warm layer`, Insulation in `Insulation` (R-L2). The interface builds one warm-integrated square from those links and each piece's first photo; Insulation stays out of that square. Do not store a separate collage attachment on the outfit. Home looks need no shoes (R-L1). Do not invent a shoe that was not visible or named.
- **Caps.** This is one look they already wore, not a batch. Read remaining uses before writing (`model/execution-contract.md`). If this look passes a Limit, still save it, tell them the number, and do not edit other looks to make room (R-L11). Run `validation/audit.py` on a normalized snapshot when Python is available; say so when it is not. Do not claim the audit ran without its output.
- Each linked piece must be image-ready under `model/piece-images.md`, including a job 9 studio primary. If one is not, say the look is text-only. Do not build a partial collage and do not substitute a different garment.

## Never Assume / Ask When

Ask only in these cases, and at most two questions (contract):

- Which family member, when the photo or the list does not make the wearer one Active user.
- Two or more Kept pieces genuinely cannot be told apart and the difference matters (three white tees, and fit or brand would change the link).
- The only match is `Out of style` (or otherwise retired) and they did not name that row. Ask once: use that row, or add the piece again as Kept. Do not silently create a second Kept copy of an Out of style piece, and do not silently drop the garment.

Do not ask the scenario or the weather when you inferred them. Report both in the chat reply.

## Output & Quality Standards

One `Outfits` row, owned by this user, linked to every piece in the outfit, including pieces job 9 just added.

- **Locked by default (approved decision).** Set `Locked` true, `Reject` false, `Retired` false. That is the accepted look. `Outfits` has no Status field; do not write one. This lock records the outfit they presented. It does not lock any other look, and it does not let a later agent edit this one (R-L5). Set `Last updated by` to your exact agent name or id.
- **Try-on image.** When they sent a real photo of themselves in the outfit, attach that photo as the single `On-person image`. Do not generate a second frame, and do not replace it with an AI try-on. Write the current job 7 signature (`v2`, Shopping picks empty, including the note hash) and set `On-person image generated by` to your exact agent name or id, so the card shows the photo instead of hiding it as stale. A Warm-layer look may keep this single photo (job 7). Log the Decision with the words "Authentic worn photo attached as On-person image" so job 7 does not replace it later. In chat, call it their photo. The card badge still says AI, because the interface marks every `On-person image` that way; do not "fix" that by generating a new portrait.
- If they sent only a text list, leave `On-person image` empty. Do not run job 7 unless they ask.
- Leave Shopping picks empty. This is a live look, not a watchlist look.
- Re-read the row: links, `No.`, Locked, Reject, photo order, signature.
- Log a Decision: Kind `Accept look`, Made by `Person`, Recorded by your agent id, Reason = their words plus the authentic-photo sentence when you attached one. Link the outfit. Piece rows job 9 created keep their own `Item added` Decisions.
- Follow job 0 and `model/gaps.md`. Do not restyle an `Out of style` piece into a different look.

## Chat Reply

Confirm the saved outfit as `#N` and Locked. List the matched pieces by Short name, then the inferred Occasion and Hot or Cold in one line. In the same reply, name every piece job 9 added to `My Wardrobe`, the tag written on it (this outfit's Occasion), and that the studio photo and the original or crop are both attached. Name any existing piece left untagged, and the one proposed tag, so one reply from them writes it. If their worn photo is the try-on, say that. Name any default they might correct in one line, including a cap this look exceeds. Do not call a pending suggestion a locked look, and do not claim an AI try-on when the attachment is their photo.

## Verify before reporting

Apply the Job 2 checklist in `model/execution-contract.md`. Fresh-read the outfit, the new pieces, and the Locked baseline of every other look (unchanged). Report planned, written, and verified counts, audit violations (zero or the exact list, including pre-existing untagged pieces), and where the Accept look Decision was written. A failed or skipped audit is not a clean done.
