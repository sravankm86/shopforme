# Try-on (a skill for any assistant)

The person can see an outfit on themselves. The assistant makes the photos with its own image model; the stylist runs no
AI for this. The prompt and photos come from the same code as the app's own try-on, so nothing is lost.

## Steps

1. Call `get_tryon_kit` with the outfit's id. It returns one entry per photo: `Base` (without the warm layer) and, for an
   outfit with a warm layer, `Warm` (with it). Each entry has the exact `prompt` and the `images` in order: the person's
   reference photos first, then each item's photo, then the last redo when there is one. Each image has a `role` and a `label`.
2. For each entry, send the prompt with the images, in that order, to an image model that can keep a face from reference
   photos. Don't reword the prompt. If you think something in it is wrong, ask the person first.
3. Check the result before you show it:
   - The face is the same person as the reference photos, facing the camera.
   - Every listed item is there, in its real colour and pattern, and nothing else was added.
   - The `Warm` photo shows the warm layer; the `Base` photo does not.
   - The whole body is in the photo.
   If one fails, make it again once, saying what to fix.
4. Show the photos to the person. Only when they agree, call `save_tryon` with the outfit id and each photo as a public
   https image address, with its layer. A layer you leave out keeps its current photo.

## Redo with a note

When the person says what to change, make the photo again with the same prompt plus one line at the end:
`FIX INSTRUCTIONS (Apply the feedback to this variant wherever relevant. Keep the required garments and layer for this variant unchanged): <their note>`.
Their note is also kept by the app the next time the kit is built.

## Limits

- `save_tryon` needs a public https address for each photo. A picture shown only inside the chat can't be saved.
- Hidden outfits have no kit.
