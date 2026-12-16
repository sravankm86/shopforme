# Airtable mapping

How [data-model.md](data-model.md) is built in Airtable. The interface finds
tables and fields **by name**, so every base must use exactly these names.
Field ids differ from base to base and never go in this repo.

Legend: **I** = the interface reads or writes it, **R** = required for the
model, **v2** = added in version 2.

## My Wardrobe (Piece)

| Field name | Airtable type | Choices / notes | Flags |
| --- | --- | --- | --- |
| Item | Single line text (primary) | | R I |
| Brand | Single line text | | I |
| Category | Single line text or Single select | any; shorts are found from the name too | I |
| Color | Single line text | | I |
| Size | Single line text | | I |
| Photos | Attachment | first image is used in collages | R I |
| Type | Single select | Base, Warm, Insulation, Shoes | R I v2 |
| Weather mode | Single select | All, Hot, Cold | R I v2 |
| Scenario preference | Multiple select | the person's scenario names | I v2 |
| Status | Single select | Unconfirmed, Kept, Return started, Returned, Worn out, Outgrown, Passed on | R I |
| Short name | Single line text | 2-3 words | R I v2 |
| Collage crop | Single line text | written by the agent | I v2 |
| Collage cutout | Long text | written by the agent | I v2 |
| Purchase Date | Date or text | | I |
| Product URL | URL | | I |
| Notes | Long text | | I |
| Fabric Composition | Long text | needed for Hot | |
| Care Instructions | Long text | | |
| Retailer, Order Number, Price Paid, Status evidence | text / currency | from mail | |
| Outfits | Link to Outfits | inverse of Wardrobe Items | R |
| Outfits 2 | Link to Outfits | inverse of Warm layer (auto-created) | |
| Outfits 3 | Link to Outfits | inverse of Insulation (auto-created) | |

## Outfits (Look)

| Field name | Airtable type | Choices / notes | Flags |
| --- | --- | --- | --- |
| Outfit | Single line text (primary) | optional title | R |
| No. | Autonumber | shown as #N | I v2 |
| Occasion | Single select | the person's scenario names | R I v2 |
| Wardrobe Items | Link to My Wardrobe | Base and Shoes pieces | R I |
| Warm layer | Link to My Wardrobe | | I v2 |
| Insulation | Link to My Wardrobe | | I v2 |
| Shopping picks | Link to Shopping Shortlist | set = tentative | I v2 |
| Good | Checkbox | | I |
| Reject | Checkbox | | I |
| Reject reason | Long text | also the written note | I |
| Locked | Checkbox | | I |
| Human override | Checkbox | set by the page's edit Save; only the person clears it | I v2.1 |
| Retired | Checkbox | | I v2 |
| Dressing Scenarios | Link to Dressing Scenarios | | |
| Rating, Notes, Images | as in v1 | | |

Version 1 fields that may still exist and are no longer used: Scenario (text),
Purpose, Weather, Garment References. Leave them; don't delete.

## Shopping Shortlist (ShoppingPick)

| Field name | Airtable type | Choices / notes | Flags |
| --- | --- | --- | --- |
| Product | Single line text (primary) | | R I |
| Brand, Category, Color, Size | text | | I |
| Price | Currency or text | text works with Currency | I |
| Currency | Single line text | only if Price is text | I |
| Product URL | URL | | I |
| Images | Attachment | | I |
| Reason | Long text | | I |
| Type | Single select | Base, Warm, Insulation, Shoes | I v2 |
| Weather mode | Single select | All, Hot, Cold | I v2 |
| Scenario preference | Multiple select | | v2 |
| Short name | Single line text | | I v2 |
| Collage crop | Single line text | | I v2 |
| Collage cutout | Long text | | I v2 |
| Decision | Single select | Liked, Passed | I |
| Pass reason | Long text | | I |
| Decided on | Date | | I |
| Gaps | Link to Gaps | | |
| Outfits | Link to Outfits | inverse of Shopping picks | I v2 |
| Style Score, Status, Last Checked | as in v1 | | |

## Other tables

| Table | Fields |
| --- | --- |
| Dressing Scenarios | Scenario (primary), Frequency, Climate, Formality, Goals, Constraints, Outfits, Gaps; v2 optional: Target looks (Number) |
| Gaps | Gap (primary), Scenario (link), Missing piece, Priority, Status (Open, Picks ready, Filled, Dropped), Picks (link), Notes; v2 optional: Type, Weather mode; kids: Size needed |
| Config | Key (primary), Value, URL, Notes. Keys in [person-settings](../templates/person-settings.md) |
| Rules, Decisions, Questions, Terms (v3, required) | exact fields in [../schema/wardrobe-base.schema.json](../schema/wardrobe-base.schema.json) |
| Dressing Scenarios (v3 additions) | Occasion, Weather bands, Kind (Standing, Trip, One-off), Start, End, Location, Scenario status (Active, Planned, Past) |
| Style DNA, Brands, Budget Rules, Sizes, Purchase History, Returns & Refunds, Discrepancy Log | as in v1, optional |

## Standing up a new person's base

Version 3: follow [../jobs/setup-base.md](../jobs/setup-base.md), which builds
every table from the schema file. The steps below are the version 2 outline.

1. Create a base named "<Name> - Wardrobe" (or copy an existing base's
   structure without records).
2. Create the tables and fields above with these exact names and types.
   Occasion and Scenario preference get the person's scenario names, which also
   go in Dressing Scenarios.
3. Fill Config with the keys in [person-settings](../templates/person-settings.md).
4. Load pieces from order mail; set Status, Type, Weather mode, Short name.
5. Create an interface with one page, add a custom element on the Outfits
   table, build [../interface](../interface/README.md) into it, and give it
   access to the Outfits, My Wardrobe and Shopping Shortlist tables.
6. Generate looks per [rules.md](rules.md), then let the person review.

## Moving a version 1 base to version 2

Add the v2 fields above (never delete old ones), fill Type, Weather mode and
Short name for every Kept piece, set Occasion on each look, move warm pieces
out of Wardrobe Items into Warm layer (ask first on Locked looks), then build
the interface. See [../docs/v1/migration-v1-to-v2.md](../docs/v1/migration-v1-to-v2.md)
for a worked example.
