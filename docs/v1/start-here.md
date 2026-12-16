# Start here: ChatGPT + Firecrawl + Airtable

> **Version 2 (Dec 15, 2026) is the current version.** Start with
> [model/README.md](model/README.md): taxonomy, facets, ontology, rules, a
> database-neutral data model, the Airtable mapping, the jobs list, and the
> shared interface in [interface/](interface/README.md). Each person's own
> context lives in their Airtable base, not here. Where this file conflicts with
> `model/`, `model/` wins; the rest of this file is version 1 history.

Read the [complete functional specification](docs/functional-spec.md) and [constitution coverage checklist](docs/requirements-coverage.md) with CHATGPT.md for every project workflow. These include annual budgets, outfit-first ranking, decision history, metrics and image previews; documentation does not establish implementation.

shopforme is an instruction kit for a personal wardrobe and shopping assistant. ChatGPT coordinates tasks, Firecrawl extracts permitted product-page facts, and Airtable stores your records. There is no application to install or server to start. This repository does not itself connect accounts or run background scans.

“ChatGPT Work” here means the ChatGPT chat/project or work workspace where you use the connected apps. It is not a guarantee of a specific plan or mode. App availability, administrator permissions and supported read/write tools vary by account. Verify the actual tools in the same chat.

## 1. Choose whose base you will use

**Existing Personal Style OS owner:** use base `appjH0Lt1KJNX7vlx` only if you own it or are authorized to operate it. Its exported schema and field mapping are included. Confirm this base in your session configuration.

**Another user:** choose your own base. Never reuse the example base/table/field IDs: duplicating a base produces different IDs. You do not need to fork this repository or edit its source. Fill in the [session configuration template](docs/session-config-template.md) privately and upload it to ChatGPT. Your chosen base must be explicitly configured before record reads or writes.

If you have no base, ask ChatGPT to draft a schema using the roles below. Create it manually or approve a concrete creation plan only if available tools support it. The repository supplies no automatic base installer. An existing base can use different table names: map roles to its actual IDs and supported types rather than rename tables to fit an example.

| Role | Suggested existing table | Needed for |
| --- | --- | --- |
| Owned garments | My Wardrobe | Wardrobe analysis and actual garment photos |
| Inspiration/preferences | Style DNA | Explicit likes/dislikes and inspiration |
| Context | Dressing Scenarios | Climate, formality, goals and constraints |
| Outfit combinations | Outfits | Links to owned garments and scenarios |
| Shopping candidates | Shopping Shortlist | Candidate facts, rationale and decisions |
| Purchases | Purchase History | Actual transactions |
| Returns | Returns & Refunds | Return lifecycle records |

Only map the roles needed for your first task. Missing purchase/return tables do not block wardrobe analysis. Typed fields in your own base need their documented input formats; do not blindly copy this owner's text-field payloads.

## 2. Connect the apps

1. In ChatGPT settings, look for Apps and connect Airtable and Firecrawl if offered. Follow each app's actual authorization flow. Authorize only your intended base/workspace where the flow permits it. Do not paste keys in chat or GitHub. If an app requires a key, enter it only in its secure connection settings.
2. For a managed work workspace, ask your administrator if an app is unavailable or disabled. No repository instruction can install a missing app or grant permissions.
3. Start a chat/project and select the connected apps using the controls available in your interface. A new chat may expose tools missing from an old one; this is a troubleshooting step, not a guarantee. No new cloud computer is needed.
4. GitHub access is optional: use it to load instructions if supported, or use the upload route below. Firecrawl plan/credits are your responsibility; do not purchase/renew anything as part of setup automatically.

UI labels can change. The acceptance test is a real tool operation in that chat, not a connected badge.

## 3. Load the instructions

**GitHub route:** ask the chat to read this repository's main branch, then [CHATGPT.md](CHATGPT.md), your session configuration, the [task runbook](docs/airtable-tasks.md), and the appropriate schema mapping. Have it report which files it actually read.

**Upload route:** open the repository's Code menu and download the ZIP, extract it on your computer, then upload these files to the chat/project:

- CHATGPT.md
- docs/functional-spec.md
- docs/requirements-coverage.md
- Your completed private session configuration
- docs/airtable-tasks.md
- docs/chatgpt-work-handoff.md
- docs/product-brief.md
- docs/catalog-history.md
- For the original owner's base only: docs/airtable-field-mapping.md and schema/personal_style_os_schema.json
- For another base: your own schema-only export/mapping, if available; otherwise discover it read-only through Airtable

Upload individual files if ZIP contents are not readable in your chat. Do not upload credentials or private records into the public repository. Do not assume AGENTS.md is automatically executed by ChatGPT.

## 4. Run the connection check

Paste [the connection-check prompt](prompts/01-check-connections.md). It performs read-only Airtable checks and discovers Firecrawl tools without spending scan credits. A GitHub connection is unnecessary when files are uploaded.

Expected result: confirmed configured base, the live tables/fields needed for the task, actual tool capabilities, loaded instruction files, and precise blockers. No record or schema changes.

## 5. Run your first task

Use [the bounded scan prompt](prompts/02-scan-product.md). Replace every placeholder with a permitted product URL and explicit page/credit or cost limits. One product page is a useful pilot. Leave Airtable unchanged while reviewing the result.

Then use [the save-candidate prompt](prompts/03-save-candidate.md) if you want to authorize one selected candidate to be saved. The plugin must support writes; mapping fields does not create write capability. If write tools are unavailable, obtain a proposed payload for review rather than a false success claim.

For wardrobe-only tasks, skip Firecrawl and ask for a read-only inventory or outfit recommendation from owned garments. A crawler is not needed for every task.

## Success checklist

| Check | Passing evidence |
| --- | --- |
| Instructions loaded | Chat names files it actually read, plus selected configuration |
| Airtable access | Correct configured base and relevant live schema returned |
| Mapping | Actual table/field IDs and types resolved; pagination limits stated |
| Scan | Authorized page returns useful product facts with source URL, timestamps and unknowns |
| Save, if requested | Exact target record returned and read back; unrelated fields preserved |

Do not call setup fully verified while relevant checks are blocked. Repository documentation checks are not an end-to-end plugin test. No end-to-end test with these apps has been performed in this authoring session.

See [troubleshooting](docs/plugin-troubleshooting.md), [detailed handoff](docs/chatgpt-work-handoff.md) and [project status](docs/project-status.md). Recurring monitoring, price-history storage and schema additions are later, separately approved work.
