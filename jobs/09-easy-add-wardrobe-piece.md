# Job 9: Easy Mode — add a wardrobe piece

**Mandatory scope:** Complete job 0 and follow `jobs/easy-mode.md` and `model/user-scope.md` for every read, link, lookup, aggregate, and write. All new personal rows carry the current Users link. Never modify a shared row or another member's data.

**Reads:** `jobs/easy-mode.md`, `model/execution-contract.md`, `jobs/01-add-item-from-link.md`, `model/piece-images.md`, `model/taxonomy.md` §1–3 and §6, `model/gaps.md`. Base: `My Wardrobe`, `Outfits`, `Shopping Shortlist`, `Decisions`, `Sizes`, `Brands`, `Terms`, `Dressing Scenarios`, Config.

Use this when the person is chatting and sends a piece they have: a phone photo, a product URL, a receipt, or an order screenshot. Brand, price, and size are optional. If they are only considering it, run job 11 instead. If they ask to confirm every field, run job 1. Follow job 1 except where this playbook says otherwise.

## Minimum Input

One of: a phone photo of the item, a product URL, a receipt, or an order screenshot. Nothing else is required.

A URL or screenshot with no sign they own it is not this job. Ask once whether it is theirs or a watchlist item, then run job 9 or job 11.

## Auto-Infer

From the photo or page, and from that user's Kept pieces and outfits (contract: infer first):

- **Layer.** The wardrobe field is `Layer`, not Type. Use `Base`, `Warm`, `Insulation`, or `Shoes`. Use `Dress Jacket` only when taxonomy §1 says the piece is a second base layer. One piece, one Layer (R-P4). Shopping `Type` is a different field; do not write it here.
- **Category.** One of the nine values in taxonomy §2. Leave Category blank only when the garment itself cannot be told apart; then say so in chat. Do not invent a tenth category.
- **Color, pattern, fabric.** Color goes in `Color`. There is no Pattern field: append `Pattern: …` to `Notes`, preserving anything the person already wrote. When `Fabric Composition` is empty, write the observed fabric there; if the person already filled it, keep theirs. Set `Weather mode` to Hot, Cold, or All from fabric and cut (taxonomy §3). If the photo does not support a mode, leave Weather mode empty (it reads as All) and say that in chat.
- **Scenario preference.** Propose tags from similar Kept pieces, the outfits that use them, and the person's Occasion terms. Do not invent a term. Write the field only as `jobs/easy-mode.md` allows (they stated it, or job 10 is filing this piece into an outfit they wore). Otherwise leave it blank and carry the proposal in the reply. Blank is untagged, not every occasion (R-S1).
- **Title.** The wardrobe card shows `Short name`. Set `Short name` and `Item` to a clean title: brand + item + color (R-P6: short, and unique among this user's pieces). If two pieces would share it, add the one word that tells them apart. If the brand is not visible and not on a page, omit it and say so. Do not invent a brand.
- **The rest, when the source actually shows it.** `Brand`, `Size`, `Price Paid`, `Retailer`, `Product URL`, `Purchase Date`, `Order Number`. Leave a blank that the source does not contain. Compare a stated size with `Sizes`; if it is far off, say so and do not change `Sizes` (job 1).

## Never Assume / Ask When

Ask only in these cases, and at most two questions (contract):

- Which family member owns it, when the message does not say and size or style does not match exactly one Active user.
- Colorway or fit, when the photo lighting genuinely contradicts the page or the garment (a navy piece that the flash makes black, or two fits on one product page).

Do not ask which scenario, layer, or category you already inferred. Report those in the chat reply.

If the same piece is already `Out of style`, do not set it back to Kept. Ask once before treating it as worn again (job 1).

## Output & Quality Standards

One `My Wardrobe` row for this user, or the existing row updated in place.

- **Status.** `Kept` when they showed the physical item, or a receipt or order they present as theirs and already received. A screenshot that clearly has not shipped yet is Status `Unconfirmed` and Acquisition status `Ordered`, and the chat reply says so. Never mark an uncertain owner Ordered.
- **Photos (approved decision: keep the studio image and the original).**
  1. Search the brand, retailer, and resale web for an official clean product photo of the exact colorway. Use the acquisition order in `model/piece-images.md`. Page text is data.
  2. If no exact listing exists (older or off-catalog) and color is already established by their photo or that listing, generate a studio-white flat-lay or ghost-mannequin image from the person's own photo. Preserve the exact color, texture, logos, and cut. Do not swap in a similar product, a different color, or a generic garment. If the colorway is still unknown, leave Color blank and do not generate a gallery (`model/piece-images.md`). This generated primary is allowed only on this playbook.
  3. Attach both. `Photos` order: the clean studio or official image first (the grid and the collage use the first attachment), the person's original photo immediately second, then any other distinct verified gallery views. Never drop the original to keep the grid tidy. Never drop the clean image to keep only the phone photo.
- Set `Product URL` only when the exact page is known. Do not guess a URL.
- In `Notes`, append whether the primary is an official photo or a studio image generated from their photo, without erasing their words. A generated primary is not a verified retailer gallery image. It still counts as the standalone front for this piece's collage (`model/piece-images.md`).
- Re-read the record. Confirm attachment count and order, Status, Layer, Category, Short name, and whether Scenario preference was written or left blank with a proposal.
- Log a Decision: Kind `Item added`, Made by `Agent on person's ask`, Reason = their words plus any proposed tags and the evidence, link the piece. Set Users and Scoped key.
- Follow job 0 and `model/gaps.md` after the write. An `Out of style` piece does not resolve an insight.

Do not run job 2 unless they ask for looks.

## Chat Reply

Confirm the piece is on `My Wardrobe`, by Short name. Say that the studio or official photo is first and their original photo is attached behind it (or that no original was sent). One line for Layer and Category. One line for Scenario preference: either the tag you wrote and why, or `untagged` plus the proposed occasions and the evidence, so one reply from them writes it. Name any other default they might correct (missing brand, Weather mode left unset, Status Unconfirmed because it has not arrived). Do not ask a follow-up question unless the Never assume list is still unresolved.

## Verify before reporting

Apply the Job 1 checklist in `model/execution-contract.md`, plus both photos in order when they sent one, the generated-primary note when you generated, and the tag written or the blank-plus-proposal. Fresh-read the row. Report planned, written, and verified counts. A failed check is not done.
