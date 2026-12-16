# Set up a new base

Builds an empty base with every table and field the jobs need, from
`schema/wardrobe-base.schema.json`. Adding a person's pieces, scenarios and
rules (onboarding) is a separate step.

## Option A: with an Airtable connector (no code)

1. Ask the person for the workspace and the base name ("<Name> - Wardrobe").
   Create the base, or use an empty one they made.
2. For each table in the schema file, in order: create the table with its
   primary field, then its non-link fields. Use the exact names, types,
   descriptions and choices.
3. Then create the link fields (they need both tables to exist).
4. Add the framework Terms in the schema file's `seed.Terms` (Strength,
   statuses, layers, weather bands and modes). Occasions and categories come
   from the person later.
5. Read the base schema back and compare it with the file. Report anything
   missing.

## Option B: with the script

`setup/build_base.py` does the same through the Airtable Web API.

```bash
export AIRTABLE_TOKEN=...   # the person's personal access token, never in chat
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Name - Wardrobe" --dry-run
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Name - Wardrobe"
```

The token needs `schema.bases:write` and `data.records:write`. Run with
`--dry-run` first; it prints every call without making it.

## The interface

Airtable's API can't create interfaces, so this step is by hand or through an
agent with interface tools: follow `interface/outfits-v2-spec.md`.

## Existing base

To bring an existing base up to the schema, use `--base appXXXXXXXXXXXXXX`
instead of `--workspace`: the script only **adds** missing tables and fields.
It never renames or deletes anything.
