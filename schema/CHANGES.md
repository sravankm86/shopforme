# Schema changes

Current version: 4.25

Job 0 reads only this file to check a base. When you change the repo in a way existing bases must follow, raise the version here and in `wardrobe-base.schema.json`, and add what changed, newest first.

The single global Airtable `Config.schema_version` is the authoritative applied schema version and the only compatibility gate. If an existing global `Config.repo_version` row is present, keep it equal to the verified applied `schema_version` when completing an upgrade (informational mirror only). Preserve historical migration notes and do not advance either value before verification.

## 4.25
- Settings is a dedicated Interface page (`dist/settings-element.tsx`). Family wardrobe (`dist/element.tsx`) keeps Outfits, Wardrobe and Shopping. Shopping tabs are Insights (open-count badge), Watchlist, Discovery. Insights leave the bottom tab bar. Do not bundle Settings into `dist/element.tsx`. Both bundles stay under 98 KB.
- Dressing Scenarios gain Icon, Brief, Weather band (Hot/Cold/Both, default Both; Cool maps to Cold), Target outfits (default 15 until set), Repeat cap (default 3 until set), Active, Sort order, Archived. Archive only; never delete. Outfits header icons follow Sort order and hide inactive or archived scenarios. Outfit target remains a legacy alias.
- Scoped Config keys `outfit_repeat_cap_overall` (default 5 when unset) and `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when unset; `[]` means nothing is exempt). Exempt categories ignore overall and per-scenario caps. Remove hard-coded shoe exemptions from generation and audit.
- Existing Family - Wardrobe base: add the new Dressing Scenarios fields; seed each person's Config caps; seed Target outfits 15, Repeat cap 3, Active true and Sort order on existing scenarios when blank; publish Family wardrobe and the new Settings page. Retire or repurpose any old standalone Insights page after Insights is verified inside Shopping. Advance applied/mirror versions only after verification.

---

For versions 3.0–4.24, see [CHANGELOG_ARCHIVE.md](CHANGELOG_ARCHIVE.md) (read only when upgrading an older base).
