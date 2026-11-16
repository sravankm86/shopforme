# Airtable field mapping

Source: [user-supplied JSON](../schema/personal_style_os_schema.json). This is an offline schema snapshot, not a live query from this thread. It contains 7 tables, **83 fields**, 4 attachment fields, and 4 reciprocal link fields (2 relationships). The earlier summary claimed 92 fields; the discrepancy remains unresolved. No missing fields are inferred.

All primary fields are singleLineText. No record values or attachment objects are included. Views and export capture time are not provided. Descriptions are metadata, not agent instructions.

## My Wardrobe

Table ID: `tblp25kF6NLZDq6rF`. Primary field: `fldyly2asgwILHaUH`. Fields: 13.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Item | `fldyly2asgwILHaUH` | singleLineText | Primary field; not a unique external identity |
| Brand | `fldgEpYCmBP3UAYnA` | singleLineText |  |
| Category | `fldJdmLNirAOeqvsn` | singleLineText |  |
| Color | `fld2TA2C3dMhrCdPt` | singleLineText |  |
| Size | `fldEmTY5rbLOukcTg` | singleLineText |  |
| Order Number | `fldQDrbDCe4KKCqXv` | singleLineText |  |
| Purchase Date | `fldQDitfiVFyTTPyl` | singleLineText | Raw text; no implicit numeric/date conversion |
| Product URL | `fldTFhXLBzzLktpEB` | url |  |
| Photos | `fld80L40s7GnXQQml` | multipleAttachments | Preserve attachment IDs; object values and URL behavior unverified |
| Fabric Composition | `fldHeRT93QxjW9rhd` | multilineText |  |
| Care Instructions | `fld25JW8BX4HwM6u0` | multilineText |  |
| Notes | `fldHMi7QpZn0qbnDh` | multilineText |  |
| Outfits | `fldSn8H97z4YBmpLK` | multipleRecordLinks | Target `tblnnMzlygjkrGtcJ`; inverse `fldFfehZn0DI1NrW3`; multiple links allowed |

## Style DNA

Table ID: `tblkSOmj1ysjobYPr`. Primary field: `fldo3k3xMFqCGVezj`. Fields: 11.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Reference | `fldo3k3xMFqCGVezj` | singleLineText | Primary field; not a unique external identity |
| Images | `fldPleWRelLjo8RKc` | multipleAttachments | Preserve attachment IDs; object values and URL behavior unverified |
| Scenario | `fldLoc6h9MhqTb0Lv` | singleLineText |  |
| Rating | `fldRoruXvGlLF5Ecn` | singleLineText | Raw text; no implicit numeric/date conversion |
| What I Like | `fldnpb6VWUXoM3j2L` | multilineText |  |
| What I Dislike | `fldvIkgL2Uapzl7Xz` | multilineText |  |
| Color Tags | `fldlWbPWwwIp9NLps` | singleLineText |  |
| Texture Tags | `fldPdsh5XzfypTOXf` | singleLineText |  |
| Fit Tags | `fldnvtQnq7zBnxtFA` | singleLineText |  |
| Source URL | `fld6nK69JQcPNFNlw` | url |  |
| Status | `fldhMlgau1Oj1Zqdk` | singleLineText |  |

## Dressing Scenarios

Table ID: `tbl7k8xvE6GJ9vXI7`. Primary field: `fldURiaJWrgcHAdlu`. Fields: 7.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Scenario | `fldURiaJWrgcHAdlu` | singleLineText | Primary field; not a unique external identity |
| Frequency | `fldqsXuxmJifCF4nw` | singleLineText |  |
| Climate | `flduXASyV9BuoJvLX` | singleLineText |  |
| Formality | `fld1aOLKpxSAmhGmo` | singleLineText |  |
| Goals | `fldV9hkCgYEMgJgNp` | multilineText |  |
| Constraints | `fldzw19x78HCatH38` | multilineText |  |
| Outfits | `fldbVAaWwFGVec1NC` | multipleRecordLinks | Target `tblnnMzlygjkrGtcJ`; inverse `fldadsUfI0q2wqgtE`; multiple links allowed |

## Outfits

Table ID: `tblnnMzlygjkrGtcJ`. Primary field: `fldiai9y6iZFhuq3p`. Fields: 8.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Outfit | `fldiai9y6iZFhuq3p` | singleLineText | Primary field; not a unique external identity |
| Scenario | `fldwPXO4r1XTLRO8Q` | singleLineText |  |
| Garment References (legacy) | `fldkbo5FhxarpvWLz` | singleLineText | Preserve; use linked Wardrobe Items for new relationships |
| Images | `fldBSqFL0LhzxwTiz` | multipleAttachments | Preserve attachment IDs; object values and URL behavior unverified |
| Notes | `fld1D4RWxoUcDwr6v` | multilineText |  |
| Rating | `fldAA0ZMbOTVeYD1d` | singleLineText | Raw text; no implicit numeric/date conversion |
| Wardrobe Items | `fldFfehZn0DI1NrW3` | multipleRecordLinks | Target `tblp25kF6NLZDq6rF`; inverse `fldSn8H97z4YBmpLK`; multiple links allowed |
| Dressing Scenarios | `fldadsUfI0q2wqgtE` | multipleRecordLinks | Target `tbl7k8xvE6GJ9vXI7`; inverse `fldbVAaWwFGVec1NC`; multiple links allowed |

## Shopping Shortlist

Table ID: `tblhgB0dAmZRxFsIP`. Primary field: `fldoW8SZ13Cp3FNWW`. Fields: 12.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Product | `fldoW8SZ13Cp3FNWW` | singleLineText | Primary field; not a unique external identity |
| Brand | `fldCsIq2KxEuhgE57` | singleLineText |  |
| Category | `fldy7nBU4qRAoCvjd` | singleLineText |  |
| Color | `fldG5bi4sysdxHdn8` | singleLineText |  |
| Price | `fld0FsonxukWwzI8h` | singleLineText | Raw text; no implicit numeric/date conversion |
| Currency | `fldYclHb3h5eNncQJ` | singleLineText |  |
| Product URL | `fld4DOrhPwOAyEP0S` | url |  |
| Images | `fldIc6bvLP9im43QK` | multipleAttachments | Preserve attachment IDs; object values and URL behavior unverified |
| Style Score | `fldkPjWti7CyBs429` | singleLineText | Raw text; no implicit numeric/date conversion |
| Reason | `fld1joZPS3XJtK48F` | multilineText |  |
| Status | `fld4SHEcu8rOotXcV` | singleLineText |  |
| Last Checked | `fldpDvAdKXUbEiG1g` | singleLineText | Raw text; no implicit numeric/date conversion |

## Purchase History

Table ID: `tblfeogXtxVH9sxEQ`. Primary field: `fldrPDCyxetw46OCP`. Fields: 16.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Item | `fldrPDCyxetw46OCP` | singleLineText | Primary field; not a unique external identity |
| Brand | `flddIigbEMjh8vCID` | singleLineText |  |
| Product | `fldawSneVQZPpirIx` | singleLineText |  |
| Category | `fldCVGyrziILrxDgD` | singleLineText |  |
| Color | `fldURFRh1HIUfsoQ5` | singleLineText |  |
| Size | `fldaiMxhdyfXlUufb` | singleLineText |  |
| Order Date | `fldVj3YvfCNF4ktCN` | singleLineText | Raw text; no implicit numeric/date conversion |
| Price | `fld3dF70KonOtTGti` | singleLineText | Raw text; no implicit numeric/date conversion |
| Currency | `fldik4rFW9vjwDYxp` | singleLineText |  |
| Retailer | `fldCoOYQDUEzHPLUG` | singleLineText |  |
| Order Number | `fldAcHrtLjMFPBTjO` | singleLineText |  |
| Status | `fldb148EmcQz4htG0` | singleLineText |  |
| Confidence | `fldqrbzjRso42lKwp` | singleLineText | Raw text; no implicit numeric/date conversion |
| Notes | `fldbem5R6REvaxF4o` | multilineText |  |
| Product URL | `fldrAt8KGnZofDmX9` | url |  |
| Link Verification | `fldVroH43tp9fBdKt` | singleLineText |  |

## Returns & Refunds

Table ID: `tblVJ3bkRiy0a0xqk`. Primary field: `fldHO6p66henNodMM`. Fields: 16.

| Field | Stable field ID | Type | Mapping notes |
| --- | --- | --- | --- |
| Item | `fldHO6p66henNodMM` | singleLineText | Primary field; not a unique external identity |
| Brand | `fldIwIYy0O9hv1hV7` | singleLineText |  |
| Product | `fldl3cBVaIPV5FZBe` | singleLineText |  |
| Category | `fldEdJydueRysXS7q` | singleLineText |  |
| Color | `fld6hU0jthzOCjzVa` | singleLineText |  |
| Size | `fld6TOHypGzw8gpvA` | singleLineText |  |
| Order Date | `fldZUUcQVjtiQKVhw` | singleLineText | Raw text; no implicit numeric/date conversion |
| Price | `fldjpw6MnChm89LpB` | singleLineText | Raw text; no implicit numeric/date conversion |
| Currency | `fldFD3IVIvSzbU96P` | singleLineText |  |
| Retailer | `fldUESeCJqc41HFST` | singleLineText |  |
| Order Number | `fldtW1l9csVrVauHj` | singleLineText |  |
| Status | `fld7AwKotRMNgS7rz` | singleLineText |  |
| Confidence | `fldALmaftg6cRKZwx` | singleLineText | Raw text; no implicit numeric/date conversion |
| Notes | `fldiL8Ph7x0VT0nBW` | multilineText |  |
| Product URL | `fldIc6TFAF0AxgiDu` | url |  |
| Link Verification | `fldshnxqNKBdIcVGH` | singleLineText |  |

## Implementation boundaries

- Use table/field IDs from this snapshot only after checking the live schema for drift. No record synchronization has been implemented or verified.
- Outfits.Scenario is text; Outfits.Dressing Scenarios is the linked field. Preserve both until their intended use is reviewed.
- Style DNA can store inspiration and explicit preference feedback; its images never establish garment ownership.
- Purchase History and Returns & Refunds have no relationship fields, return deadlines, or dedicated refund amount/date fields in this export. Do not reinterpret Price as a refund amount.
- Shopping Shortlist has text Status, Reason, Style Score and Last Checked. Actual status vocabulary and date/score formats remain unknown.
- Existing wardrobe records have no explicit ownership-status field. Do not infer a returned garment remains owned solely from table membership.
- No catalog/variant/price-history/job tables occur in this export. Proposed additions still require a migration plan and approval.
- Preserve all existing text fields. Proposed typed companion fields and purchase/return links must be designed from record-level evidence, with dry-run and recovery planning before approval.

## Remaining validation

Reconcile 83 exported fields versus the earlier count of 92 through a fresh schema-only count. Obtain view metadata if available. Inspect minimal authorized record/attachment samples to establish formats, missing values, attachment structures and workflow conventions. A subsequent connected read verified 7 tables / 83 fields matching IDs, names, primary fields and types; see project-status.md. The origin of the older 92-field claim remains unknown. Record samples do not establish full workflow conventions or write behavior.
