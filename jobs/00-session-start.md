# Job 0: start of every session

**Reads:** `model/user-scope.md`, `schema/CHANGES.md`.

1. Resolve the shared family base by name and the explicit current member in
   Users (Name or immutable User key). Ask if missing or ambiguous; never infer
   from the logged-in collaborator. Confirm the user's migration is validated
   and authorized for cutover before any operational write. Legacy bases are
   read-only sources; do not update them to v4.
2. Read the single **global** Config row `schema_version` (Users blank) and
   compare with Current version in schema/CHANGES.md. If missing or unequal,
   stop; follow setup-base on staging, never in-place upgrade a legacy base.
3. Load Terms in scope (Users contains the current user OR blank, not Retired),
   grouped by Facet, resolving scoped overrides and conflicts as specified in
   model/user-scope.md. Load only Rules with Users exactly [current user ID] and Status Active or
   Proposed (never blank/shared). Outfits and Budget Rules also require exactly
   the current user.
   Proposed counts as Prefer. Apply the existing rule hierarchy; all limits,
   repeat counts, look numbers, locked checks and rejection histories are
   current-user only.
4. Before asking anything, check in-scope Questions (Status Open). Find fields
   and tables by name. If a required table or scope field is missing, stop.
5. For each job, scope every read, traversal, lookup and aggregate; all creates
   set Users explicitly and Scoped key; updates preserve Users unless expressly
   authorized. Re-read ownership and Locked before writes. Never alter a
   global or multi-user row incidentally. See model/user-scope.md.

When the person gives lasting feedback, follow job 5 in the same turn. Use
their in-scope terms; #N is person-local and an ambiguous lookup must stop.
