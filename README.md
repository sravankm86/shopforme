# shopforme

A private family stylist: a wardrobe, outfits for each occasion and weather, a shop list, and try-on photos.

- **The app:** `web/` (Next.js on Vercel, Neon Postgres with Drizzle, Cloudflare R2 for photos, Inngest for background
  jobs, Gemini for text and search, Meta Muse for try-on and clean photos).
- **The database:** `schema/postgres.sql`, with every change since in `schema/migrations/` (applied by hand, additive).
- **AI evals:** `web/evals/` (offline, on invented data; run by `.github/workflows/ai-evals.yml`). Guide: `web/evals/EVALS.md`.
- **Assistants (Muse, Claude and others):** `docs/assistant/` explains the connector at `/api/mcp`.
- **Testing:** `docs/QA_TEST_GUIDE.md`. **Design:** `docs/DESIGN_LANGUAGE.md`.
- **History:** `archive/airtable-era/` holds the Airtable version this app replaced.

Never put personal names, IDs, sizes, numbers or photos in this repo: it is public.

## Run it

```
cd web
npm ci
npm test
npx tsc --noEmit -p .
npm run dev
```
