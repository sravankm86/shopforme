# User scope (v4 contract)
One family-only Airtable base. Users is the identity table: immutable unique
User key, display Name, Active. Settings are canonical in Config, not duplicated
on Users. Each other table has Users (link field). For shareable tables, empty = global; one =
personal; several = shared by listed members. **Outfits, Rules, Budget Rules, Styling Preferences and Gaps must
have exactly one User**; neither blank nor multiple is valid. This is application filtering,
not row-level authorization. Never share the base with outsiders.

## Reads and writes
Resolve one active user before any job. For Outfits, Rules, Budget Rules, Styling Preferences and Gaps,
include only rows with Users exactly [current user ID]; exclude and report any
invalid owner count, never silently repair. For other tables include only rows
with blank Users or the current user's record ID. Resolve links against that same scope before use;
a link to an out-of-scope record is an error, not an excuse to read its contents.
Apply to *all* tables including Brands, Terms, Config, decisions and rejected/
retired history. Count unique applicable looks by ID, not across users. A shared
piece counts independently in each user's look history. Never aggregate another
member's budget, rejections, limits or repeat use.

Creates explicitly set Users=[current user ID], except authorized shared/global
writes (explicit [] means everyone). Updates preserve existing scope, including
derived media updates. Before modifying multi-user/global data, ask for explicit
authorization for that scope; do not silently convert it to personal. Read
Locked again immediately before modifying a look. Never modify another user's
row. Outfits, Rules, Budget Rules, Styling Preferences and Gaps (Insights) always have one exact owner; do not create,
share, or reassign these records as a normal edit. If identical content is needed
for another person, create a distinct row for that person. Shared garments or
scenarios can still be linked if applicable. Do not generate a try-on for a row
without one exact owner. Keep practical constraint scope; taste.md governs taste ranking. For watchlist promotion, require solely owned candidate, purchased wardrobe record and outfits; never promote shared/global items implicitly. The exact same-piece purchase substitution is allowed only under watchlist.md.

## Identity and ambiguity
Scoped key is compact JSON `[sorted User keys, primary value]`, Terms use
`[sorted User keys, Facet, Term]`. Empty array is global; use exact stored
strings, not display labels or concatenation with ambiguous separators.
Write it on create and refresh on a primary or scope change. User key is
immutable; user names may change. Key is a lookup aid, not an Airtable unique
constraint. Duplicates within a scope are legitimate in some tables; use
record IDs and ask if ambiguous. For Config, resolve exact single-user key
first, then applicable explicitly shared row, then global; duplicate/conflicting
rows at a precedence level stop. Only schema_version and repo_version are
global system keys. Other keys normally belong to one user. Never default a
person's reference photos to any global/shared row.

For Terms: group by Facet + Term, personal overrides global, shared conflicts
stop; never apply another user's retired alias. Choices in Airtable are union
of allowed user vocabularies, not the policy. For Rules: evaluate only explicitly owned active/proposed rows using original
strengths, never silently override a Must. Generic method lives in the repo,
not blank-Users Rule records. Supersedes links must stay within one owner.

Outfit No. is a writable person-local stable integer; migration preserves it.
Allocate next unused number over all of that person's looks, including rejected
and retired; serialize creation and verify uniqueness per user. ID remains
authoritative. Interface user selection is explicit and persisted on-device;
on switch clear filters, editing state and caches. Generic cross-user rules
live in repo; personal decisions live in scoped Airtable rows.
