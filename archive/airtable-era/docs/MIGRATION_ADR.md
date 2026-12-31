# Migration ADR: Airtable → Hosted Postgres PWA & Managed Agents

**Status:** Locked (Ready for Phase 1)
**Scope:** Strictly private family-only hosted app (near-\$0/mo fixed baseline; skip public sign-ups & billing while keeping clean multi-tenant `household_id` + RLS foundations in Postgres).

## 1. Locked Architecture Decisions

| # | Area | Locked Choice | Rationale |
| --- | --- | --- | --- |
| 1 | **Database** | **Neon Postgres 16+** (`schema/postgres.sql`, 7 core tables + RLS) | \$0/mo free tier, auto-wakes in <1s (no 7-day manual pause), native RLS + `pgvector`, instant DB branching for safe agent tests. |
| 2 | **Private Media** | **Cloudflare R2** (private bucket + short-lived signed URLs) | 10 GB free, \$0 egress for mobile collage scrolling and vision/try-on agents; decouples >1 MB of inline attachment JSON from rows. |
| 3 | **Hosting & App** | **Vercel (Hobby, \$0/mo) + Next.js App Router (TypeScript) + Drizzle ORM** | "One Kitchen" single repo/language/deploy; shares `interface/lib/domain.ts` types across UI, API, and DB; zero 98 KB Airtable ceiling. |
| 4 | **Auth & Family** | **Auth.js (Google Sign-In, \$0)** + strict `ALLOWED_EMAILS` allowlist + in-app **Profile Switcher** | 1-tap login, months-long iPhone PWA session, zero extra auth vendor, parents can manage kids' wardrobes without separate logins. |
| 5 | **Agent Harness** | **Inngest (\$0/mo up to 50k steps) + Vercel AI SDK** inside `web/` | Durable multi-step execution (no Vercel timeouts), \$0 `waitForEvent` pause/resume for Questions Inbox, deterministic TS rule/cap gates, provider-agnostic. |
| 6 | **Starting Models** | **Google Gemini API** (Flash intake, Pro/Gemini 4 styling, Search grounding, Nano Banana try-on) | 1 API key covers all 4 workloads (~\$1.50–\$3.50/mo for a family); swap/mix OpenAI, Grok, or Muse Spark via 1-line model config anytime. |
| 7 | **iPhone/Android PWA** | Standalone mobile-first PWA + **+ Paste Link / Photo Upload** + **Apple Shortcut** + **Web Push** | Works around iOS Safari's lack of Web Share Target; Android gets native Web Share Target; push alerts on finished agent runs & open Questions. |
| 8 | **Repo & Cutover** | `web/` inside `shopforme` repo; idempotent ETL (`setup/migrate_to_postgres.py`); **Email Sync (Job 6) in Phase 5** | Live Airtable (`interface/`, `schema/wardrobe-base.schema.json`) stays 100% untouched during Shadow Test week until final cutover. |

## 2. Execution Phases

- **Phase 1 — Foundation (`web/`):** Neon Postgres running `schema/postgres.sql`, Drizzle ORM + RLS helper, Auth.js Google Sign-In allowlist, R2 signed media URLs, deterministic TS validation port, Inngest + Gemini harness, deployable PWA shell.
- **Phase 2 — Idempotent ETL & Parity (`setup/migrate_to_postgres.py`):** Pull all 15 Airtable tables → collapse into 7 Postgres tables (merging promoted `My Wardrobe` + `Shopping Shortlist` pairs) + copy attachments permanently into R2 `media_assets` + verify count/lock parity.
- **Phase 3 — Mobile-First PWA UI:** Port Outfits, Wardrobe, Shopping (Insights, Watchlist, Discovery), Settings, and new **Questions Inbox** + iPhone Home Screen install polish + Apple Shortcut `/api/intake`.
- **Phase 4 — Embedded Managed Agents:** Wire Jobs 2, 3/4, 5, 7, 9–11 into Inngest workflows with cached `CORE_CONTRACT.md` prompts, deterministic `preflight`/`audit` gates, `activity_log` COGS metering, and Web Push alerts.
- **Phase 5 — Cutover & Enhancements:** Shadow Test week on iPhone → 10-minute final ETL delta → switch daily use to PWA (Airtable read-only 30-day backup) → add Email Order Sync (Job 6) & Android Web Share Target.
