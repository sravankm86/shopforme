# Changelog

## 2.1.1 (December 16, 2026)

- `interface/source.tsx` brought up to date with the live page: edit pencil
  that saves a look and sets Human override ("Your edit" badge), Weather row
  first with total counts, Occasion row (renamed from Scenario) counting within
  the chosen weather, tap a chip again to clear it, Home looks follow the
  Pleasant rule in any band, and a Category filter on the Wardrobe tab.
  Tables and fields are still found by name.

## 2.1 (December 15, 2026)

- Human override (R-L11, R-R6, R-A6): a look the person saves gets a Human
  override flag that only the person clears. Outfit runs never change, retire
  or rebuild it, and its pieces count first toward repeat limits, scenario
  rules and weather tags. New field `human_override` (Airtable: Human override
  checkbox on Outfits) and job J7a.

## 2.0 (December 15, 2026)

- New `model/` folder: taxonomy, facets, ontology, rules, data model (Markdown
  and JSON), Airtable mapping, jobs.
- Layered looks: Base, Warm layer, Insulation, Shoes; weather bands by
  feels-like (Hot, Pleasant, Cool, Cold); Weather mode per piece; no mixing of
  Hot and Cold pieces.
- Scenarios as Occasion, with Scenario preference per piece (hard exclusion,
  soft preference).
- Repeat limits, gaps and shopping picks linked to the tentative looks they
  unlock.
- `interface/`: one custom element (Outfits, Wardrobe, Shopping tabs) that finds
  tables and fields by name, so it runs on any base built from the model.
- `templates/person-settings.md`: per-person Config keys.
- `migrations/atharv-v2.md`: moving a version 1 base.

## 1.x (November 2026)

ChatGPT + Firecrawl + Airtable instruction kit (`docs/`, `prompts/`,
`schema/`).

- Dec 15, 2026: Atharv's base moved to v2. Child scenarios confirmed: Home, Casual outing, Family visit, Family event, Play date, Play at park, Travel. Interface icon added for Play at park.
