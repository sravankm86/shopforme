# Job 12: add a family member

Scope: job 0 + `model/user-scope.md`.
**Reads:** `model/user-scope.md`. Base: `Users`, scoped `Config`.

Use when adding a family member (chat or matching Settings **Add person**). *(Note: Job 9 is Easy Mode Add Wardrobe Piece; adding a person is Job 12.)*

1. Create one `Users` row: `Name`, immutable unique `User key`, `Active = true`. Never reuse or edit a `User key`.
2. Create solely owned `Config` rows for `person_name`, `relationship`, `managed_by` (if parent manages child), `home_location`, `units`, `person_reference_photos` (Value `ai`, no attachments), `outfit_repeat_cap_overall` = `5`, and `outfit_repeat_cap_exempt_categories` = `["Shoes"]`.
3. Do not copy another member's wardrobe, looks, sizes, brands, photos, or rules.
4. Confirm the new person appears in the family picker and that Settings re-scopes with zero cross-person leakage.

Deactivate a person by setting `Users.Active = false` after confirmation. Never delete the `Users` row or their history.

Verify: Fresh-read the new `Users` row (`User key`, `Active`) and scoped `Config` keys; report planned/written/verified counts.
