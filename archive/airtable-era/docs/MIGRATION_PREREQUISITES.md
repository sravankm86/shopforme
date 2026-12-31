# Migration Prerequisites Checklist (User Action Items)

Complete these 6 free-tier setup steps (~15–20 minutes total). Save the resulting values into `web/.env.local` (for local Mac testing) and into **Vercel → Project Settings → Environment Variables** (for production). **Never commit `.env.local` or any secrets to GitHub.**

---

## 1. Neon Postgres (Database — \$0/mo)
1. Sign up at [neon.tech](https://neon.tech) (Sign in with GitHub or Google).
2. Create a new project named **`shopforme`** (Postgres 16+, region closest to you, e.g., `aws-us-west-2` or `aws-us-east-2`).
3. Copy the **Pooled connection string** (`DATABASE_URL`).
4. In Neon **SQL Editor**, paste and run [`schema/postgres.sql`](../schema/postgres.sql) to create all 7 core tables, 17 ENUMs, `v_outfits_classified`, and Row-Level Security policies.

## 2. Cloudflare R2 (Private Photo Storage — \$0/mo up to 10 GB)
1. Sign up/log in at [dash.cloudflare.com](https://dash.cloudflare.com) → **R2 Object Storage**.
2. Create a **private** bucket named **`shopforme-media`** (do **not** enable public bucket access).
3. Copy your **Account ID** (`R2_ACCOUNT_ID`).
4. Go to **R2 → Manage R2 API Tokens → Create API Token** with **Object Read & Write** scoped only to `shopforme-media`, and copy:
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME=shopforme-media`

## 3. Google Sign-In OAuth (Family Login — \$0/mo)
1. Open [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) (any personal Google account; no paid billing required).
2. Configure **OAuth consent screen** → External (or Testing mode with just your family emails as test users), App name **`ShopForMe`**.
3. Create **Credentials → OAuth client ID → Web application**:
   - **Authorized redirect URIs:**
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<your-vercel-domain>.vercel.app/api/auth/callback/google` *(add once Vercel gives you your URL)*
4. Copy:
   - `AUTH_GOOGLE_ID` (Client ID)
   - `AUTH_GOOGLE_SECRET` (Client Secret)
5. Generate `AUTH_SECRET` in terminal: `openssl rand -base64 32`
6. Set `ALLOWED_EMAILS` to a comma-separated list of your family’s Google email addresses.

## 4. Google Gemini API Key (Models + Search + Nano Banana Try-On)
1. Open [aistudio.google.com/apikey](https://aistudio.google.com/apikey) → **Create API key**.
2. Attach a billing card with a low monthly budget alert (e.g., **\$10/mo** alert — typical family usage is ~\$1.50–\$3.50/mo, and Nano Banana try-on image generation requires billing enabled).
3. Copy `GOOGLE_GENERATIVE_AI_API_KEY`.

## 5. Vercel (Web App & PWA Hosting — \$0/mo Hobby)
1. Sign up at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project** → import **`sravankm86/shopforme`**.
3. Set **Root Directory** to **`web`** (critical — the Next.js app lives in `web/`).
4. Paste all environment variables from `web/.env.example` into **Project Settings → Environment Variables**, then deploy.
5. Add your resulting `https://<app>.vercel.app/api/auth/callback/google` URI back into Google OAuth (Step 3).

## 6. Inngest (Background Agent Harness — \$0/mo up to 50k steps)
1. Sign up at [inngest.com](https://www.inngest.com) with GitHub.
2. Use the **Vercel integration** (1 click in Inngest dashboard) — it automatically syncs `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, and registers `/api/inngest` on every deploy.
3. *(Locally on Mac: you don't even need Inngest keys — just run `npx inngest-cli@latest dev` alongside `npm run dev`!)*

---

## Optional (Phase 3/4 Polish)
- **Web Push keys (iPhone Home Screen notifications):** run `npx web-push generate-vapid-keys` and set `NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY`.
- **Apple Shortcut intake token (for sharing Zara/Safari links from iPhone):** run `openssl rand -hex 24` and set `SHORTCUT_INTAKE_TOKEN`.
- **Airtable PAT (already configured):** Keep your existing `AIRTABLE_TOKEN` handy for Phase 2's idempotent ETL (`python3 setup/migrate_to_postgres.py --base <BASE_ID> --apply`).
