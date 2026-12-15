# Wardrobe OS v2: the model

Version 2.0, December 15, 2026. This folder is the source of truth for how the
wardrobe and outfit workflow works, for any person and any agent.

## Three layers

| Layer | Holds | Shared or per person |
| --- | --- | --- |
| GitHub (this repo) | The model, the rules, the jobs, the interface code | Shared by everyone |
| Airtable (one base per person) | That person's pieces, looks, scenarios, gaps, picks, sizes, rules and settings | Per person |
| Interface (Airtable interface today) | The pages the person uses every day | Same code on every base |

Nothing personal lives in this repo. Anything about one person (their
scenarios, their constraints, their sizes, their brands, their thresholds) lives
in their own base. The model is storage-neutral: Airtable is the first
implementation, and [data-model.md](data-model.md) is written so another
database or a custom app can implement the same thing.

## Reading order

1. [taxonomy.md](taxonomy.md): the controlled vocabularies (what kinds of
   things exist and what they are called).
2. [facets.md](facets.md): the properties used to filter and reason (layer,
   weather mode, scenario preference, occasion, weather band, status).
3. [ontology.md](ontology.md): the entities, how they relate, and the
   derived concepts (live look, tentative look, hot base, cool base).
4. [rules.md](rules.md): every rule an agent or the app must follow.
5. [data-model.md](data-model.md) and [data-model.json](data-model.json): the
   database-neutral data model.
6. [airtable-mapping.md](airtable-mapping.md): how the model maps to Airtable,
   and how to stand up a new person's base.
7. [jobs.md](jobs.md): every job the app lets a person do.
8. [../interface/README.md](../interface/README.md): the interface spec and the
   code.
9. [../templates/person-settings.md](../templates/person-settings.md): the
   per-person settings pattern.

## For agents

Before any work for a person:

1. Read this folder.
2. Read the person's settings (their base's Config table) and their own rules
   (Style Rules table and each scenario's Constraints).
3. Read the live schema of their base. Find tables and fields by the names in
   [airtable-mapping.md](airtable-mapping.md); never reuse another person's IDs.
4. Follow [rules.md](rules.md). A person's own rule wins over a default here
   when they conflict, except the safety rules (never buy, return, message or
   delete without their yes).

## Who runs on this version

Find a base by its name. Base ids stay out of this repo.

| Person | Base | Status |
| --- | --- | --- |
| Sravan | Sravan - Wardrobe | On v2 |
| Atharv | Atharv - Wardrobe | Moving to v2, see [../migrations/atharv-v2.md](../migrations/atharv-v2.md) |
| Wife | not created yet | App or Airtable interface to be decided |

## Older documents

Everything under `docs/`, `prompts/` and `schema/` is version 1 (ChatGPT +
Firecrawl + Airtable instruction kit). It is kept for history. Where it
conflicts with this folder, this folder wins.
