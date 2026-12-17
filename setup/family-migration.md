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
| Gaps (Insights) | Personal only | Preserve legacy context and link to scenario; resolve ambiguous owner before 4.3 |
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
explicit review before activation. Preserve the exact original string in its
Legacy field; leave the typed field empty when precision, currency or meaning
is ambiguous. Do not invent a day or convert currency. The Shopping page falls
back to Legacy Price if typed Price is empty. Agents must treat unconverted raw
values as evidence, not as numeric budget inputs. Stable record IDs are remapped; valid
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
settings without authorization. Merge the reviewed v4 release only after pilot
passes and the source is rechecked. Set the authorized users Active and retain
per-user migration_validation notes in Config.

## Agent cutover checklist
1. Pause schedules and stop ongoing legacy jobs; do not change legacy data.
2. Grant each existing integration access to the shared base, preferably scoped
   to that base only. Update any configured base ID, cached table/record IDs,
   local exports and hardcoded prompts. Recreate IDs by resolving schema names.
3. Every agent reads the current default branch START_HERE and job 0 at each
   session, then the requested job. Configure the exact shared base ID and
   explicit user separately from repo (deployment-specific; no personal
   identifiers in source control). For schedules, choose one exact user per run.
4. Each agent does a read-only smoke test (schema 4.0, Users row, Active,
   scoped live / Locked / rejected counts) before re-enabling writes.
5. After all agents pass, remove old-base access from their dedicated tokens /
   integrations where supported. Keep historical bases intact; don't sever
   unrelated integrations. Never fall back to an old base if the new one fails.

## Confirmed decisions and remaining questions
- Outfits, Rules and Budget Rules are single-owner only; any identical content
  for multiple people is represented by separate records.
- One family-member picker across Outfits, Wardrobe and Shopping is approved;
  it is display scope, not security isolation. Family-only access is approved.
- Which Terms and Brands should become family-wide? Preserve personal imports
  until explicitly reviewed.
- Confirm whether identity table should duplicate settings; recommend no
  duplication (Config key+user is canonical).

For a new deployment using 4.2 or later, finish the historical family migration first, then apply the binary weather normalization and verify the published interface as described in schema/CHANGES.md before advancing the global schema_version.

For 4.3, migrate legacy Gaps to the Insight status field and install the Insights page per schema/CHANGES.md before advancing the version.
