# Schema changes

Current version: 3.2

Job 0 reads only this file to check a base. When you change the repo in a way
existing bases must follow, raise the version here and in
`wardrobe-base.schema.json`, and add what changed, newest first.

## 3.2
- Add Outfits field `Last updated by` to record the agent name/ID for agent writes or `Manual` for person edits. Any `Manual`/`User` value protects the look from agent changes; `Human override` remains the hard lock.
- Outfits v2 writes `Manual` and sets `Human override` when a person saves an outfit edit.

## 3.1
- Add Config key schema_version (the schema version this base matches) and last_order_scan (job 6).
- No longer used, ask before deleting: tables Style DNA and Discrepancy Log; Dressing Scenarios fields Frequency, Climate, Formality; Outfits fields Rating, Images.
- Weather band ranges are the person's own: keep the Range values already in Terms.

## 3.0
- First version of this schema.
