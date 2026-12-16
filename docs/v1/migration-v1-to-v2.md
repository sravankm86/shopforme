# Moving a child's base to version 2 (worked example)

A worked example of moving a version 1 base (a child's wardrobe) to the v2
model. Nothing is deleted; Locked looks are not changed without the parent's
yes.

## What the base has today (Dec 15, 2026)

- My Wardrobe: 114 pieces, 103 Kept. Category is a single select (Tops,
  Bottoms, Sweaters, Outerwear, One-pieces, Sets, Shoes, Accessories); shorts
  sit under Bottoms.
- Outfits: 97 looks, about half Locked, 4 rejected. Sweaters and cardigans sit
  inside Wardrobe Items on some looks.
- Dressing Scenarios: 8 rows with the parent's own constraints (for example the
  at-home rule: shorts, short-sleeve tee or vest, cotton, no full sleeves).
- Already v2-shaped: Status (incl. Outgrown), Gaps with Size needed and Picks
  ready, Sizes table, Shopping Shortlist with Decision, Config.

## Field changes (add only)

| Table | Add | Filled by |
| --- | --- | --- |
| My Wardrobe | Type | agent from Category (Tops, Bottoms, One-pieces, Sets = Base; Sweaters = Warm; Outerwear = Insulation; Shoes = Shoes; Accessories blank) |
| My Wardrobe | Weather mode | parent (needs fabric knowledge) |
| My Wardrobe | Scenario preference | parent, optional, after scenarios are confirmed |
| My Wardrobe | Short name | agent, parent checks |
| My Wardrobe | Collage crop, Collage cutout | agent |
| Outfits | No., Retired, Warm layer, Insulation, Shopping picks | agent (No. numbers existing looks) |
| Outfits | Occasion | agent from Dressing Scenarios, after scenarios are confirmed |
| Shopping Shortlist | Type, Weather mode, Scenario preference, Short name, Collage crop, Collage cutout, Outfits | agent |
| Config | model_version, person_name, relationship, managed_by, thresholds, limits | agent, parent checks |

## Scenario mapping (confirmed by the parent Dec 15, 2026)

| v1 scenario row | v2 Occasion | Bands it covers |
| --- | --- | --- |
| At home | Home | Hot, Pleasant |
| Hot outing, Warm everyday outing | Casual outing | Hot, Pleasant |
| Hot family visits | Family visit | Hot, Pleasant |
| Hot family events | Family event | Hot, Pleasant |
| Cold house parties / play dates | Play date | Cool, Cold |
| Cold outdoors | Play at park | Cool, Cold |
| Flight day | Travel | any |

The weather word moves out of the scenario name into the weather band, so each
v2 scenario can hold looks for several bands.

## Look changes

- Unlocked looks: move Sweaters out of Wardrobe Items into Warm layer and
  Outerwear into Insulation; set Occasion.
- Locked looks: set Occasion and No. only. Moving a cardigan into Warm layer
  on a Locked look waits for the parent's yes.
- Rejected looks stay hidden; nothing is retired without asking.

## Interface

Install the shared element ([../interface](../interface/README.md)) on a new
page in the child's outfits interface. Leave the old pages until the parent says the new
one works.

## Status (Dec 15, 2026)

Done, add-only (no records or fields deleted, Locked looks only got an Occasion):
- Outfits: new Occasion field, set on all 97 looks using the mapping above.
- My Wardrobe and Shopping Shortlist: new Scenario preference field (left empty).
- My Wardrobe: Type and Short name filled on every kept piece.
- Unlocked looks #94-97: the cardigan moved from Wardrobe Items into Warm layer.
- Config: model_version = 2.0.
- Interface: new "Outfits v2" page running interface/source.tsx; the old pages stay.

Still open for the parent:
- Weather mode on each piece (blank today; blank reads as All).
- Optional Scenario preference on pieces that only suit some scenarios.
- Check the Type guesses on Warm and Insulation pieces.
- Locked looks with a sweater inside Wardrobe Items stay as they are until the parent says to move it into Warm layer.
