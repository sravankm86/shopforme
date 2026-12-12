# Airtable schema audit supplied by the user

## Subsequent JSON export

The user subsequently supplied [schema JSON](../schema/personal_style_os_schema.json) with every exported table/field ID. See [full mapping](airtable-field-mapping.md). Offline checks found **83 fields**, not the 92 claimed below. All 7 primary-field references and 4 reciprocal link-field references resolve. The original report below is retained as historical evidence; its missing-ID limitation is superseded by the JSON, but its total is not reconciled. No live record or attachment read has occurred here.

Base: Personal Style OS (`appjH0Lt1KJNX7vlx`). Recorded November 15, 2026 from the user's pasted read-only audit performed through Airtable in another chat. This thread did not independently query Airtable. The report says only schema/configuration was read: no records, attachments, private values, or mutations.

## Reported totals and limits

7 tables, 92 fields, 4 attachment fields; all seven primary fields are text. The pasted report lists only the 13 My Wardrobe fields in full, one table ID, and no field IDs. The complete 92-field inventory, other table IDs, link configuration IDs, select options, formulas, views, and attachment object structures are not supplied. Do not reconstruct missing metadata from names.

## My Wardrobe

Table ID: `tblp25kF6NLZDq6rF`.

| Field | Reported type |
| --- | --- |
| Item (primary) | singleLineText |
| Brand | singleLineText |
| Category | singleLineText |
| Color | singleLineText |
| Size | singleLineText |
| Order Number | singleLineText |
| Purchase Date | singleLineText |
| Product URL | url |
| Photos | multipleAttachments |
| Fabric Composition | multilineText |
| Care Instructions | multilineText |
| Notes | multilineText |
| Outfits | multipleRecordLinks |

## Relationships

Two bidirectional many-to-many relationships are reported, using multipleRecordLinks with inverse fields:

| Source | Target | Inverse field |
| --- | --- | --- |
| My Wardrobe.Outfits | Outfits | Wardrobe Items |
| Dressing Scenarios.Outfits | Outfits | Dressing Scenarios |

Outfits is the relationship hub between owned garments and scenarios. `Garment References (legacy)` reportedly directs use of linked `Wardrobe Items`; retain the legacy field and inspect its content before any migration. No other cross-table links were found. Purchase History, Returns & Refunds, Shopping Shortlist, and Style DNA have no linked-record fields. Style DNA.Scenario is text, not a scenario link.

## Attachments

| Table | Field | Reported type |
| --- | --- | --- |
| My Wardrobe | Photos | multipleAttachments |
| Style DNA | Images | multipleAttachments |
| Outfits | Images | multipleAttachments |
| Shopping Shortlist | Images | multipleAttachments |

Purchase History, Returns & Refunds, and Dressing Scenarios have no attachment fields. Multiple-attachment field types do not establish actual object shape, populated values, URL longevity, or image ownership. Style DNA images must not be treated as owned garments.

## Text fields and implementation consequences

The report identifies Price, Rating, Purchase Date and Last Checked as singleLineText, without supplying every table association. Do not assume native dates or numbers. Preserve raw text and leave ambiguous dates/currencies unparsed. Never coerce unknown or malformed values to zero, the current date, or unavailable stock.

For later migration, propose parallel typed fields rather than converting fields in place. First inspect formats and formulas, report parse ambiguities, agree locale/currency/timezone, preserve originals, dry-run and reconcile counts, then obtain explicit approval. Any new purchase/return/wardrobe links require evidence-backed matching; item names or order numbers alone may be ambiguous.

## Next metadata request

From the working Airtable chat, obtain a schema-only inventory for all seven tables: table IDs; each field's ID, name, type, options and description; primary field IDs; linked table and inverse field IDs; computed fields and relevant view metadata if supported. No private record values are needed for this step. Report unsupported metadata explicitly. Attachment sample reads and record-level validation remain separate, minimal authorized operations.
