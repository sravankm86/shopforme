# Job 0: start of every session

**Reads:** `model/execution-contract.md`, `model/user-scope.md`, `schema/CHANGES.md`.
*Conditional reads (load only when the job needs them):* `model/taste.md` + `model/styling-preferences.md` for styling/outfit/feedback/shopping jobs (`02`, `03`, `04`, `05`, `07`, `10`, `11`); `model/gaps.md` for wardrobe-analysis/discovery/import jobs (`02`, `03`, `06`) or explicit Insights requests.

1. **Resolve base & user:** Use the shared family base from the agent's exact configured base ID (never fuzzy name, legacy base ID, or cached IDs). Confirm `Users` table exists and resolve the explicitly requested member by exact `Name` or immutable `User key` (`Active = true`; ask if missing/ambiguous; never infer from logged-in collaborator).
2. **Version check:** Compare global `Config.schema_version` (`Users` blank) with `Current version` in `schema/CHANGES.md`. If missing or unequal, stop and report both versions and exact divergence.
3. **Load scoped context** (use `fields[]` projections to skip heavy lookup/inverse columns when reading via API):
   - `Terms` in scope (`Users` contains current user OR blank, not `Retired`), grouped by `Facet` (`Category` is the closed 9-value taxonomy in `model/taxonomy.md`).
   - `Rules` solely owned by current user (`Status` `Active`/`Proposed`; practical `Must`/`Limit` only—taste comes from `model/taste.md`, not legacy `Prefer` rules).
   - Scoped `Config` repeat caps (`outfit_repeat_cap_overall`, `outfit_repeat_cap_exempt_categories`) and each active `Dressing Scenarios` `Repeat cap`. All limits, repeat counts, `No.`, locks, and rejections are single-user only.
   - Check in-scope `Questions` (`Status = Open`) before asking anything. Find tables/fields by name; stop if required schema is missing.
4. **Enforce scope & capture:** Follow `model/user-scope.md` and `model/execution-contract.md` on every read/write (`Users` + `Scoped key` on creates; preserve `Users` on updates; re-read ownership & `Locked` before writes; unknown nonblank `Status` = ineligible; capture lasting instructions before use; `#N` is person-local). When the user gives feedback, run job 5 in the same turn.
5. **Conditional reconciliations:**
   - On styling/feedback jobs, reconcile solely owned styling notes into `Styling Preferences` per `model/styling-preferences.md` (preserve exact notes/judgments; never convert to `Must`/`Limit`).
   - On wardrobe-analysis/discovery/import jobs (`02`, `03`, `06`) or after confirmed acquisitions, observe/resolve Insights per `model/gaps.md`.

Verify: Job 0 checklist in `model/execution-contract.md` (fresh-read; report counts, violations, and Decisions).
