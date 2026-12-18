# Job 7: generate on-person outfits (optional AI try-on)

**Mandatory scope:** Complete job 0 and follow `model/user-scope.md` for every read, link, lookup, aggregate and write. All new personal rows carry the current Users link; updates preserve scope. Never modify a shared row or another member’s data without explicit authorization.

**Reads:** model/execution-contract.md, model/styling-preferences.md, model/gaps.md, `model/piece-images.md`, `START_HERE.md`, `jobs/00-session-start.md`,
`jobs/02-build-outfits-for-scenario.md` Step 0, practical constraints applicable
to the selected looks, and this job. Base: Config `person_reference_photos`,
`Outfits`, `My Wardrobe`, `Shopping Shortlist`, `Decisions`, `Questions`.
Run standalone for selected existing looks or all live looks, or after job 2
when the person asks for outfit generation with on-person images. This is an
AI visualization, not a photograph of the person actually wearing the outfit.

## 0. Mandatory piece-image precondition

After job 0, complete or verify the current run's Job 2 Step 0 image
preparation (`jobs/02-build-outfits-for-scenario.md`), applying the single
shared readiness policy in `model/piece-images.md`. When running job 7 alone,
perform that phase without composing or modifying outfits. Recheck every
linked wardrobe dependency before rendering and include the image preparation
coverage in the run report. A look containing a non-image-ready piece stays
text-only and flagged; do not render a partial look or invent a substitute.
For Shopping picks, also apply the exact-product gate in Step 1 below.

## 1. Gate on references and exact pieces

- Resolve the current User; only generate for an outfit owned solely by that User. Never use another user's photos. Read scoped applicable Must/Limit Rules for try-on occasions, variant count and rendering direction before preparing or rendering. Skip explicitly excluded occasions with reason; require the person's variant count where specified, and ask rather than infer unclear sleeve/style instructions.
- Locate the single Config row Key `person_reference_photos`, Value `ai`, linked solely to the current User. Never fall back to global or shared reference photos.
  Require at least **three distinct authentic photos** of the current User
  in its Reference photos attachment field. Check that all are accessible,
  clear, recent, and show the same person; collectively include face and
  full-body/proportion information. A generated portrait, stock photo,
  illustration, product photo or duplicate is not a reference.
- If missing, inaccessible, ambiguous or inadequate, generate **nothing**.
  Ask the person to upload suitable photos to that Config row; record the
  open question or blocker in the base. Outfit generation proceeds normally.
- Scope to two eligible sets, both with Reject and Retired false. Include Locked looks only for the derived media fields described below; do not alter their actual outfit.
  - Live owned-only looks: Shopping picks empty, with at least one Wardrobe Items link.
  - Shopping looks: Shopping picks non-empty. These may mix wardrobe pieces and watchlist products. Do not skip a look merely because Shopping picks is set.
- Read each Wardrobe Items, Warm layer and Insulation link and its actual item photos, color, material and details. If any wardrobe garment is not owned/kept (or blank status or confirmed Ordered), is Out of style, not image-ready under `model/piece-images.md`, or cannot be depicted together without misleading substitutions, skip that look and report the reason. Never borrow another person's item. Do not restyle an Out of style piece into a new look.
- For each Shopping picks link, read that Shopping Shortlist row's product photo, color, material and Type. The pick must belong to the current user, still be a visible candidate (not Passed, Archived or Removed) and have a clear product image. Depict that exact product in the layer given by its Type. A passed, archived or photoless pick, or a pick outside the current user's scope, skips the look. A Purchased or Promoting pick that is still linked may be shown from its product photo until transfer removes it.

## 2. Generate the full-outfit image(s) per look

- Read the live outfit's note (the existing note editor's `Reject reason`
  field) and apply it as the person's per-outfit styling direction, e.g.
  shirt untucked or cardigan buttoned. The note overrides general styling
  rules for this look only, while ownership, privacy, scope, image fidelity
  and other mandatory safeguards still apply. It is not a Rule; never add
  it to Rules or promote it to a general preference.
- Use an image generation tool that can take the person's reference images
  and all actual garment images as conditioning inputs. Generate a photorealistic,
  age-appropriate, natural full-body visualization with neutral background,
  recognizable identity and proportions and realistic fit. Do not invent,
  omit, recolor, replace, modify, or add garments/accessories/shoes. Include
  all linked base, warm and insulation elements, plus every Shopping pick in its Type layer, as a coherent, layered ensemble.
  Covered portions may be naturally occluded. Keep the person and shoes fully
  in frame. If multiple items cannot be faithfully worn together, skip.
- For a look with a Warm layer garment (a Warm layer link, or a Shopping pick whose Type is Warm), prefer two images: the full ensemble with the
  warm layer, then the base-layer-only variant (Warm layer removed, everything
  else unchanged, including any Insulation and any non-warm shopping picks). A single full-ensemble image is
  also valid; two images are not mandatory unless explicitly requested.
  No warm garment → one image.
- Vary rendering across a batch: rotate facial expressions and make very
  slight hairstyle tweaks (parting, fringe, tousle). Keep the person clearly
  recognizable and age-appropriate.
- Check the result against each source image: face/proportions, garment colors,
  patterns, logos, length, layers and all pieces. If not sufficiently faithful,
  retry or skip. Never use a hypothetical person or indicative collage.
- Keep image private in this base, label as AI in the UI, not proof of actual fit
  or a real photo. No personal references or generated portraits in GitHub, chat
  memory, public storage or another user’s scope.

## 3. Save derived media, not the outfit

- Compute the signature from the actual current linked record IDs, not names,
  and the look's current note. The existing interface's outfit note
  uses the `Reject reason` field; for a non-rejected look it is styling
  context. On a Rejected look the same note explains feedback, and that look is not rendered. Do not use the separate legacy `Notes` field.
  Looks with no Shopping picks keep the existing signature.
  `v2:` + compact JSON of four entries: the three unique, lexicographically
  sorted ID arrays (Wardrobe Items, Warm layer, Insulation, including empty
  arrays), then the note hash. Hash the exact stored note text (no trimming,
  case folding or normalization) with FNV-1a 64-bit over UTF-8 bytes:
  start at 14695981039346656037, XOR each byte then multiply by 1099511628211
  modulo 2^64; use 16 lowercase hexadecimal digits. Missing or empty note
  uses the empty string instead of a hash.
  Example without a note: `v2:[["recA","recB"],["recC"],[],""]`.
  A legacy v1 signature (three ID arrays and no note hash) is current only when Shopping picks is empty AND the note is empty AND those three arrays match. Do not regenerate a valid v1 or v2 image on a look with no shopping picks merely to change the prefix.
  Looks with one or more Shopping picks use `v3:` + compact JSON of five entries: the same three wardrobe ID arrays, then the unique lexicographically sorted Shopping picks IDs, then the note hash.
  Example: `v3:[["recA","recB"],["recC"],[],["recP"],""]`.
  A v1 or v2 signature does not match a look that has shopping picks. Adding, removing or swapping a Shopping picks link changes the v3 signature and makes the previous image stale, the same way a wardrobe-link change does. Write v3 only when Shopping picks is non-empty. Write v2 for every other successful generation. Never write v1.
- At the start of every try-on run, scan the selected User's eligible live and shopping looks
  (including Locked looks for derived media only), recompute signatures and
  queue only missing, stale or invalid image sets. A stored v2 signature is
  current only if Shopping picks is empty and it exactly matches. A stored v3 signature is
  current only if Shopping picks is non-empty and it exactly matches. A legacy v1 signature is current only
  if Shopping picks is empty AND the note is empty AND its three ID arrays match the current v1
  component signature; otherwise it is stale. Keep valid legacy images
  with no note and no shopping picks, and do not regenerate just to upgrade the signature. Note additions,
  edits and clearing a previously hashed note trigger regeneration, as do
  wardrobe-component edits and Shopping picks edits. An explicit request to refresh a valid image remains
  supported; never regenerate unaffected looks merely because a batch runs.
  A look whose Accept look Decision says the On-person image is the person's authentic worn photo (Easy Mode job 10) is not a refresh candidate. Do not replace that photo with an AI try-on unless the person asks for one.
- Re-read the record and verify the recomputed signature (v3 when Shopping picks is non-empty, otherwise v2, including the note)
  and eligibility immediately before writing; if it changed since the
  rendering was generated, do not save a stale rendering. On-person image holds one attachment (full ensemble), or optionally two
  for looks with a warm garment (with-warm first, base-only second). On-person image signature is the
  signature string; On-person image generated by is your exact agent name/ID.
  Save together if possible; if upload is separate, set signature only after
  verifying the complete ordered attachment set. Verify the intended image count (one, or two for a Warm-layer look) and
  matching signature after writing. Do not remove any legacy image or wardrobe photo. A replacement
  of this derived image is allowed only on requested refresh, stale signature or invalid attachment count. A valid single image for a
  Warm-layer look is not an incorrect count.
- This is the only Locked exception: derived image, signature and image attribution
  only. Do not change any original outfit fields, garment or scenario links,
  Reject, Retired, Locked or Last updated by. Do not modify existing Outfit records
  except these three fields; the scoped piece-media preparation authorized by
  Job 2 Step 0 is separate and never changes the outfit itself. If secure attachment upload or image generation
  is unavailable, report and leave the image fields unchanged. No public upload
  workaround. If only the initial upload succeeded, leave signature unset and
  report it; do not present it as valid.
- Interface shows the AI try-on image(s) first, then the flat-lay collage, on both the Outfits page and Shopping outfit cards, only
  when there is one attachment, or two for a look with a warm garment, and the
  signature is current: v3 when Shopping picks is non-empty, otherwise the v2/v1 check above. Show each available valid image; do not hide a warm-layer
  look's single valid image. Warm-layer variant precedes base-only. No placeholder when prerequisites
  are missing. Shopping list cards use that same square: product photos, then each suggestion's warm-integrated collage, then that outfit's try-on, with the same scroll-snap and passive dots as Wardrobe and Outfits, no arrow buttons, and no caption under the slides. Outfit cards on the Outfits tab still show the AI try-on first, then the flat-lay, with the same AI badge. Record batch outcome and skipped reasons in Decisions (Note),
  and report counts with a link to the interface. Do not store private images in
  the decision itself.

## 4. Supported private attachment routes

Check upload capability before generating a batch. These routes all use the
same gates, quality review, signature, attribution and read-back in steps 1–3.
They are transport alternatives, not alternative image generation methods.

- Prefer an authenticated direct Airtable attachment upload from a private
  execution environment (see https://airtable.com/developers/web/api/upload-attachment).
  Use a narrowly scoped credential supplied by that environment's secret
  manager, never in chat, repo, Config or a client-side custom element. Send
  the bytes directly to Airtable; respect the endpoint's current file limits.
  Verify the returned attachment ID and final attachment set. If the
  endpoint appends on refresh, preserve the previous attachment until the new
  upload succeeds and is verified, then retain only the verified replacement set in the expected order
  in this derived field. Never change other attachment fields.
- Alternatively use the signed-in Airtable attachment picker (local file
  upload) in a private session, or an authenticated custom element's
  `uploadAttachmentBlobsToRecordAsync` with native file objects and
  permission checks. The latter requires an implemented upload control;
  the existing carousel is display-only. If a person must upload files,
  the agent must match each file to its verified outfit and signature and
  complete the same validation and attribution; never infer that an arbitrary
  uploaded image is a faithful try-on.
- If neither route is available, stop before batch generation, explain the
  access limitation, and record it in Decisions. Never publish or relay
  portraits through publicly accessible links to work around the connector.

The interface needs no changes when switching routes: it reads the same
derived fields. Test the first eligible look end-to-end before the rest of
a batch, including the collage/try-on switch, and report whether live UI
verification was possible. No placeholder or dummy portrait in live records.

### Direct API helper (private execution environment)

`setup/upload_tryon.py` provides the direct, single-look upload and verifies
the resulting attachment and metadata. It accepts a live look or a shopping look. A shopping look must keep its Shopping picks, and each pick must be in scope, still a visible candidate, and have a product photo. The signature passed in must be v3 when picks are present and v2 otherwise. It currently supports **one attachment
only**: use it for single-image looks, including warm-layer looks when one
image is intended. For two-image looks, use a supported private route that
can upload and verify the complete ordered set;
do not run the singleton helper twice. Use Python 3.10+ (standard library).
Before any batch, resolve the base, read session rules, visually confirm
reference photos and garment images, and check the actual rendering. Never
attest quality if likeness is inadequate or the person has rejected it.

One-time setup:
1. Create a personal access token at https://airtable.com/create/tokens, with
   scopes `data.records:read`, `data.records:write`, `schema.bases:read`,
   and access only to the intended wardrobe base(s).
2. Set `AIRTABLE_TOKEN` using the private execution environment's secret
   manager. Do not store the token or photos in this repo or supply it in
   chat. A connector login is not an API token; if the runtime cannot securely
   receive the credential, report that blocker and use a private runtime that can.
3. Run read-only preflight:
   `python setup/upload_tryon.py --base BASE_ID --user USER_RECORD_ID --check`.
   A success proves read access, schema and reference attachment count, not
   write permission; verify the photo content independently.
4. Run a single **quality-approved** look. Pass the current `--user USER_RECORD_ID`, exact look record ID, reviewed
   current signature (v2, or v3 when the look has Shopping picks, including the note), occasion, all currently reviewed reference attachment IDs
   (repeat `--reference-id`), agent attribution, local PNG/JPEG filename and
   `--quality-and-rules-reviewed`. Consult `--help` for flags. The agent
   must check practical constraints, note and scope before attesting. Only
   pass `--refresh` when expressly requested to replace a valid image.
   Keep the image in private local scratch, at most 5 MB; never upload
   publicly for compression or transport.
5. Verify the first look's carousel in the signed-in interface before
   repeating. If the helper reports a failed/uncertain write or concurrency
   issue, re-read the record and resolve it before attempting another upload;
   never blindly retry the POST or set an unverified signature.

Run offline tests with `python -m unittest discover -s setup -p test_upload_tryon.py`.
They use a fake base, no credentials or private portraits. The API and
interface still need a real approved look for end-to-end verification.

Follow job 0 and model/gaps.md for evidence-backed wardrobe Insights; read active/history Gaps, update evidence without overwriting user edits and check actual resolution after confirmed acquisitions.

## Verify before reporting
Mandatory: apply the Job 7 checklist in [model/execution-contract.md](../model/execution-contract.md). Fresh-read affected scoped records and protected baseline, report actual planned/written/verified counts, violations (zero or exact list), unresolved exceptions and where lasting decisions were captured. Failed/unavailable checks are incomplete, never reported as done.
