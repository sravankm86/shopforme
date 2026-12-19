# Job 0: start of every session

**Reads:** `CORE_CONTRACT.md`, `schema/CHANGES.md` (Airtable bases: `schema/airtable-mapping.md` §3).
*Conditional reads (load only when the job needs them):* `model/taste.md` + `model/styling-preferences.md` for styling/outfit/feedback/shopping jobs (`02`, `03`, `04`, `05`, `07`, `10`, `11`); `model/gaps.md` for wardrobe-analysis/discovery/import jobs (`02`, `03`, `06`) or explicit Insights requests.

1. **Resolve tenant & user:** Connect to the exact configured store (Airtable base ID or Postgres `household_id`) and resolve the active member (`is_active = true`) by exact `Name` or immutable `user_key`. Ask if missing or ambiguous.
2. **Version check (Airtable):** Compare global `Config.schema_version` (`Users` blank) with `Current version` in `schema/CHANGES.md`; stop on mismatch.
3. **Load scoped context** (use `fields[]` projection on Airtable or scoped SQL queries via `validation/ops.py` to avoid unused columns/attachments):
   - Active user scenarios (`Dressing Scenarios` / `scenarios`) and active taxonomy aliases (`Terms` on Airtable; built-in enums on Postgres).
   - Solely owned active/proposed `Rules` (`Must`/`Limit`) and repeat-cap settings (`outfit_repeat_cap_overall`, `outfit_repeat_cap_exempt_categories`, per-scenario `Repeat cap`).
   - Open `Questions` in scope before asking the user anything.
4. **Apply `CORE_CONTRACT.md`:** Enforce single-owner scope, `Locked` protection, and capture-before-use on all writes. Run Job 5 in the same turn if the user gives feedback.
5. **Conditional reconciliations:** On styling/feedback jobs reconcile notes into `Styling Preferences` (`model/styling-preferences.md`); on analysis/discovery/import jobs (`02`, `03`, `06`) observe/resolve Insights (`model/gaps.md`).

Verify: Job 0 checklist in `CORE_CONTRACT.md` §5.
