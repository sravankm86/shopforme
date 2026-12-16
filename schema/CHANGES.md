# Schema changes

Current version: 3.4

Job 0 reads only this file to check a base. When you change the repo in a way
existing bases must follow, raise the version here and in
`wardrobe-base.schema.json`, and add what changed, newest first.

## 3.4
- Outfits v2 takes its occasion chips from Terms (Facet Occasion): active terms in Order, with their Icon; a retired term with Maps to shows under its replacement. Give the page's custom element read access to Terms (Term, Facet, Order, Icon, Maps to, Retired) and rebuild it from `interface/source.tsx`.
- Give each active Occasion term an Order and an Icon. Occasion names stay the person's own; nothing about them goes in the code.

## 3.3
- Separate outfit feedback from audit attribution: `Reject` is the thumbs-down signal; `Locked` means loved and frozen. Remove `Good` from the schema; a lock is the positive signal and hard protection.
- `Last updated by` is audit-only (`Manual` or exact agent name/ID), never a feedback or protection signal.
- `Human override` is legacy: leave the field as is; it no longer protects a look. Only `Locked` does.
- Keep the legacy Airtable `Good` field untouched until the person explicitly approves deleting it; agents and the interface must stop reading or writing it.

## 3.2
- Add Outfits field `Last updated by` to record the agent name/ID for agent writes or `Manual` for person edits. Any `Manual`/`User` value protects the look from agent changes; `Human override` remains the hard lock.
- Outfits v2 writes `Manual` and sets `Human override` when a person saves an outfit edit.

## 3.1
- Add Config key schema_version (the schema version this base matches) and last_order_scan (job 6).
- No longer used, ask before deleting: tables Style DNA and Discrepancy Log; Dressing Scenarios fields Frequency, Climate, Formality; Outfits fields Rating, Images.
- Weather band ranges are the person's own: keep the Range values already in Terms.

## 3.0
- First version of this schema.
