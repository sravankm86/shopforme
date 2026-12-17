# Family wardrobe v4: staged rollout

Use a fresh base, never a copy/in-place mutation of a legacy base. Build schema
from schema/wardrobe-base.schema.json; create inactive Users and union source
select choices without making those choices global rules. Set global Config
schema_version=4.0 and repo_version=4.0; preserve each source's values as
personal legacy.schema_version / legacy.repo_version for audit.

## Schema decisions
| Table | Users scope | Other changes |
| --- | --- | --- |
| Users | Identity | Name, immutable User key, Active (cutover flag); Config remains canonical for settings |
| My Wardrobe | Usually personal, share physical pieces explicitly | Legacy fabric/care/date retained |
| Outfits | Exactly one owner; never shared | No. writable, preserve old numbers; retain legacy rating, good, text layers, photos; recompute derived Look |
| Dressing Scenarios | Personal or family-wide explicitly | Retain legacy frequency/climate/formality/style |
| Rules | Exactly one owner; never shared | Do not merge differing preferences |
| Terms | Normally global framework; individually imported vocabulary | Preserve person-specific aliases, ranges, retirement; reconcile before sharing |
| Decisions | Personal or explicitly shared | Preserve reasons/links |
| Questions | Personal or explicitly shared | Preserve history |
| Gaps | Personal or explicitly shared | Preserve link to scenario |
| Config | Mixed; only versions global by default | Key + Users; private references on exact one-user row |
| Shopping Shortlist | Personal or shared only on explicit request | Retain legacy raw price/date for lossless conversion |
| Brands | Shared catalog possible; imported scope personal | Favourite and evidence differ between people |
| Budget Rules | Exactly one owner; never shared | Do not pool budgets automatically |
| Sizes | Personal | Never infer one person's size from another |

All thirteen non-Users tables gain Users, Scoped key, Migration key.
No source fields removed. Auto-created reverse links are storage projections;
transfer canonical forward links and verify inverses. The optional Look lookup
must be rebuilt against the new link (not copied as source IDs). Legacy fields
are retained but not business policy. Incompatible text dates/prices require
explicit review before activation. Stable record IDs are remapped; valid
try-on signatures are recomputed from the remapped garment IDs; stale signatures
stay stale. Attachments are private signed Airtable URL transfers with readback,
not public hosting. Do not migrate credentials.

## Run
Set AIRTABLE_TOKEN through the private runtime secret manager. Build fresh
staging schema using setup/build_base.py (or connector). Populate Users with
Active false; create the two global version keys. With source still untouched:
```sh
python setup/migrate_family.py --source SOURCE --target TARGET --user USER
python setup/migrate_family.py --source SOURCE --target TARGET --user USER --apply --confirm-target TARGET
```
Dry-run first. Each invocation migrates one member only; run sequentially.
For uncertain writes read staging Migration keys, compare with the source and
resume manually only after verifying missing vs existing. Never blindly retry.
The script verifies every forward link and attachment filename, size, MIME
and ordered list, all scalar values and per-user live/locked/rejected counts.
Also spot-check actual images and link targets in the signed-in UI. Validate
the new interface as specified before activating a user. Take a source snapshot
again immediately before cutover; if changed, reconcile separately and verify.
Keep old bases unchanged; communicate read-only freeze, do not change permission
settings without authorization. Do not merge this PR or change active jobs
until pilot passes.

## Confirmed decisions and remaining questions
- Outfits, Rules and Budget Rules are single-owner only; any identical content
  for multiple people is represented by separate records.
- One family-member picker across Outfits, Wardrobe and Shopping is approved;
  it is display scope, not security isolation. Family-only access is approved.
- Which Terms and Brands should become family-wide? Preserve personal imports
  until explicitly reviewed.
- Confirm whether identity table should duplicate settings; recommend no
  duplication (Config key+user is canonical).
