# Job 12: add a family member

**Mandatory scope:** Complete job 0 and follow `model/user-scope.md`. Job 9 on this repo is Easy Mode Add Wardrobe Piece; adding a person is this job.

**Reads:** `jobs/setup-base.md`, `model/user-scope.md`. Base: `Users`, scoped `Config`.

Use this when the person asks to add a family member, or when Settings **Add person** needs the matching agent steps.

1. Create one `Users` row: Name, immutable unique `User key`, Active true. Never reuse or edit a User key.
2. Create solely owned Config rows for `person_name`, `relationship`, `managed_by` when a parent manages a child, `home_location`, `units`, `person_reference_photos`, `outfit_repeat_cap_overall` = `5`, and `outfit_repeat_cap_exempt_categories` = `["Shoes"]`.
3. Do not copy another member's wardrobe, looks, sizes, brands, photos or rules.
4. Confirm the new person appears in the family picker and that Settings re-scopes with zero cross-person leakage.

Deactivate a person by setting Users.Active false after confirmation. Never delete the Users row or their history.

## Verify before reporting
Fresh-read the new Users row, User key, Active flag and scoped Config keys. Report planned/written/verified counts.
