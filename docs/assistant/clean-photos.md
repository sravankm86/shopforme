# Clean collage photos (a skill for any assistant)

Collages show each item on its own. Each item needs one clean photo for that. Run this from any assistant connected to the
stylist (see [README.md](README.md)). It uses the assistant's own budget; the stylist makes no AI calls.

## What a clean photo is

- The one item alone and whole: no person, no body part, no mannequin, no other clothing.
- Not a close-up of the fabric.
- A plain or simple background. A flat lay, a hanger shot or a ghost-mannequin shot is clean.
- A small watermark or label in a corner is fine.
- The item's real colour. A made photo whose colour differs from the catalog is not clean.

## Steps

1. Call `list_photo_fixes`. Each item comes with why it needs work, its photos (`made: true` means the stylist made it) and its catalog link.
2. For each item, look at its photos. If one is clean, call `set_collage_photo` with `item_id` and that `photo_id`. Done.
3. If none is clean, open the catalog link and look at the product's photos. If one is clean, call `set_collage_photo` with `item_id` and `image_url` set to that photo's direct address (a JPEG, PNG or WebP link).
4. If there is still none and you can make images, make one: the exact item, whole, centred, facing the front, as a flat lay on a plain light grey background, with its exact colour, pattern, buttons and logos. Use it only if you can give it as a public https link; otherwise skip the item and say so.
5. When done, say how many items you fixed and list the ones you skipped and why.

## Limits

- `image_url` must be a public https address the stylist can download. A picture shown only inside the chat cannot be saved.
- Setting a collage photo keeps the item's other photos. It replaces an old outline if the item had one.
