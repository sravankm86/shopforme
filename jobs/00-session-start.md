# Job 0: start of every session

**Reads:** `model/execution-contract.md`, `model/user-scope.md`, `model/styling-preferences.md`, `schema/CHANGES.md`, `model/taste.md` for outfit jobs; `model/gaps.md` for all jobs reading My Wardrobe.

1. Resolve the shared family base from the **exact base ID in this agent's
   deployment configuration** (the user supplies it once). Do not choose a
   base by fuzzy name or reuse a legacy ID, table ID, record ID or cached
   context. Confirm the base has a Users table and resolve the explicitly
   requested member by exact Name or immutable User key. Ask if missing or
   ambiguous; never infer from the logged-in collaborator. Require Active=true;
   for migrated members confirm the scoped Config migration_validation record
   documents cutover approval. Legacy per-person bases are read-only migration
   sources; never write to them, including if access to the shared base fails.
2. Read the single **global** Config row `schema_version` (Users blank) and
   compare with Current version in schema/CHANGES.md. If missing or unequal,
   stop and report both versions and exact divergence (including missing CHANGES entry); follow setup-base on staging, never in-place upgrade a legacy base.
3. Load Terms in scope (Users contains the current user OR blank, not Retired),
   grouped by Facet (garment Category is the closed shared nine-value taxonomy, never extended by scoped Terms), resolving scoped overrides and conflicts as specified in
   model/user-scope.md. Load only Rules with Users exactly [current user ID] and Status Active or
   Proposed (never blank/shared). Outfits, Budget Rules and Styling Preferences also require exactly
   the current user.
   Use active practical Must/Limit requirements; normalize legacy Pleasant/Cool to Cold, never use them as additional modes; taste is learned dynamically per model/taste.md, never inferred from stored Prefer styling rules. Read scoped Config `outfit_repeat_cap_overall` and `outfit_repeat_cap_exempt_categories` plus each scenario Repeat cap. All limits,
   repeat counts, look numbers, locked checks and rejection histories are
   current-user only.
4. Before asking anything, check in-scope Questions (Status Open). Find fields
   and tables by name. If a required table or scope field is missing, stop.
5. For each job, scope every read, traversal, lookup and aggregate; all creates
   set Users explicitly and Scoped key; updates preserve Users unless expressly
   authorized. Re-read ownership and Locked before writes. Never alter a
   global or multi-user row incidentally. See model/user-scope.md.

Capture lasting instructions in scoped Rule/Styling Preference/Term/Config/Size/Decision or the shared repo before use, with exact words/date and supersession. Check conflicting rules and unknown statuses, and apply execution-contract.md preflight and audit. An unknown nonblank status is ineligible. When the person gives feedback, follow job 5 in the same turn. Use
their in-scope terms; #N is person-local and an ambiguous lookup must stop.

6. Reconcile directly expressed, solely owned styling notes into Styling Preferences per model/styling-preferences.md. Preserve exact source notes and judgments, leave unknown scope blank, deduplicate and audit; read active scoped context before using taste. Do not convert notes into Must/Limit.

7. Whenever a job reads My Wardrobe, read model/gaps.md and relevant scoped Gaps, Sizes, Outfits, Terms, Dressing Scenarios, Rules, Decisions and Questions. Observe supported needs, deduplicate, preserve user edits and rejected/closed history, and write evidence and batch Decisions as specified. Recheck active insights after confirmed acquisitions, including manual UI additions discovered on the next run. Do not manufacture an insight or block otherwise valid work for unknown evidence.

## Verify before reporting
Mandatory: apply the Job 0 checklist in [model/execution-contract.md](../model/execution-contract.md). Fresh-read affected scoped records and protected baseline, report actual planned/written/verified counts, violations (zero or exact list), unresolved exceptions and where lasting decisions were captured. Failed/unavailable checks are incomplete, never reported as done.
