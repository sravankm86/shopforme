# shopforme

A private family stylist: a wardrobe, outfits for each occasion and weather, a shop list, and try-on photos.

- **The app:** `web/` (Next.js on Vercel, Neon Postgres with Drizzle, Cloudflare R2 for photos, Inngest for background
  jobs, Gemini for text and search, Meta Muse for try-on and clean photos).
- **The database:** `schema/postgres.sql`, the whole schema as it stands. Changes are applied by hand; refresh the file after each one.
- **AI evals:** `web/evals/` (offline, on invented data; run by `.github/workflows/ai-evals.yml`). Guide: `web/evals/EVALS.md`.
- **Assistants (Muse, Claude and others):** `docs/assistant/` explains the connector at `/api/mcp`.
- **Testing:** `docs/QA_TEST_GUIDE.md`. **Design:** `docs/DESIGN_LANGUAGE.md`.
- **History:** the Airtable version this app replaced, old eval runs and past database migrations are in Git history (removed Jan 1, 2027).

Never put personal names, IDs, sizes, numbers or photos in this repo: it is public.

## Run it

```
cd web
npm ci
npm test
npx tsc --noEmit -p .
npm run dev
```
