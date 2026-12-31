# Start here (any agent)

This repo holds the **shared method, canonical ontology, and validation tools** for ShopForMe. The deployed app uses Neon Postgres as its sole live data store. All personal data lives in that scoped database. Airtable is a historical migration source only: do not read or write it for live jobs, even if older job files mention it. Use the authenticated app/API or authorized scoped Postgres access; stop if unavailable. **Never put personal names, IDs, sizes, numbers, or photos in this repo.**

## Fast bootstrap (2 reads total)
1. Read [`CORE_CONTRACT.md`](CORE_CONTRACT.md) (privacy, user scope, lock protection, precedence, verification).
2. Run [`jobs/00-session-start.md`](jobs/00-session-start.md) (resolve user & load scoped context), then open **only the one job file** that fits and its listed **Reads**.

*Dev/migration files (`model/ontology.md`, `schema/`, `setup/`, `interface/`) are only for setup, schema upgrades, or code changes.*

| The person says | Job |
| --- | --- |
| Chat: photo, link, receipt, or order screenshot of a piece they have | `jobs/09-easy-add-wardrobe-piece.md` (`jobs/easy-mode.md`) |
| Chat: photo of an outfit they wore, or short list of those pieces | `jobs/10-easy-add-existing-outfit.md` (`jobs/easy-mode.md`) |
| Chat: "watch this" / product URL, screenshot, or brand + item to track | `jobs/11-easy-add-shopping-watchlist.md` (`jobs/easy-mode.md`) |
| "Scan my email for what I bought" / "Import my retailer order history" | `jobs/06-build-wardrobe-from-orders.md` |
| "Add this, and confirm each field" / careful one-piece add | `jobs/01-add-item-from-link.md` |
| "Outfits for our trip to X" / "looks for a wedding" | `jobs/02-build-outfits-for-scenario.md` |
| "Generate try-on images for my outfits" | `jobs/07-generate-on-person-images.md` |
| "Find shopping opportunities" / "Check deals" / "Check my favourite brands" | `jobs/03-discover-shopping.md` |
| "Should I buy this?" / "Evaluate my watchlist" | `jobs/04-judge-a-possible-buy.md` |
| "I don't like #12 because...", any rule, or "Show/update my insights" | `jobs/05-record-feedback.md` (+ `model/gaps.md` for insights) |
| "Add a family member" / Settings add person | `jobs/12-add-person.md` |
| "Set up a new base" | `jobs/setup-base.md` |

Interface forms = Manual Mode. Casual chat adds = Easy Mode (`jobs/easy-mode.md` + `09`–`11`); bare "add this" is Job 9, not Job 1; "Should I buy this?" stays Job 4.

## Repo map

```
START_HERE.md           this router
CORE_CONTRACT.md        unified mandatory contract (scope, precedence, facts, checklists)
jobs/                   one file per job (00 session start, 01–12, easy-mode.md, setup-base.md)
model/
  taxonomy.md           controlled vocabularies (layers, 9 categories, weather, statuses, §10 rejections)
  rules.md              rule framework, precedence and shared constraints
  taste.md              outfit taste ranking and rejection evidence
  discovery-scoring.md  Job 3 product discovery gates and scoring rubric
  styling-preferences.md  scoped expressed aesthetic context
  watchlist.md          shopping watchlist, recommendation and purchase transfer
  piece-images.md       product gallery acquisition, image readiness & try-on signatures
  gaps.md               wardrobe Insights observation and resolution
  ontology.md           storage-agnostic domain ontology (entities, invariants, lifecycles)
validation/             deterministic audit.py and backend-agnostic ops.py (capacity, preflight, dedupe, export-check)
schema/                 postgres.sql (canonical 7-table 3NF), airtable-mapping.md, wardrobe-base.schema.json (v4.25), CHANGES.md
setup/                  Airtable provisioning, _airtable.py, try-on upload, and migrate_to_postgres.py ETL
interface/              Airtable custom elements (source.tsx, settings.tsx), shared lib/domain.ts DTOs, and tests
web/                    Next.js App Router PWA + Drizzle (Neon) + R2 + Auth.js + Inngest + Gemini harness
web/evals/              offline evals for the AI features; how to run them: web/evals/EVALS.md
docs/                   MIGRATION_ADR.md (locked architecture) and MIGRATION_PREREQUISITES.md (account setup)
```
