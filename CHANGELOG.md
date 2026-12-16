# Changelog

## 3.0 (December 16, 2026): agent-agnostic

- Any agent works from this repo plus the person's base. New `START_HERE.md`
  (the old one is `docs/v1/start-here.md`).
- `model/rule-framework.md`: rules as records with Strength (Must, Limit,
  Prefer), Scope, Condition, Requirement, Parameters, Source quote and Status;
  precedence Human override > Must > Limit > Prefer.
- New tables: Rules, Decisions (append-only log of what the person decided and
  why), Questions (open questions, so nobody asks twice), Terms (the taxonomy
  as data). Dressing Scenarios gain Occasion, Weather bands, Kind (Standing,
  Trip, One-off), Start, End, Location and Scenario status.
- `jobs/`: one short file per job (session start, add from a link, outfits for
  a scenario, deals for gaps, in-store find, record feedback, build the
  wardrobe from order mail, set up a base).
- `schema/wardrobe-base.schema.json` and `setup/build_base.py`: build a new
  base from the repo.
- `interface/source.tsx` is now the live Outfits v2 code, and
  `interface/outfits-v2-spec.md` describes it.
- Personal names and values removed from the model files; person-specific
  values live only in the base.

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
- `migrations/atharv-v2.md`: moving a version 1 base (now `docs/v1/migration-v1-to-v2.md`).

## 1.x (November 2026)

ChatGPT + Firecrawl + Airtable instruction kit (`docs/`, `prompts/`,
`schema/`).

- Dec 15, 2026: a child's base moved to v2; its scenarios and interface icons were added.
