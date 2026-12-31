# Outfit audit

Run `python validation/audit.py /private/snapshot.json` before and after Job 2/4. The input is generated from fresh scoped Airtable reads, not committed to GitHub. Preflight: simulate the authorized candidate batch in looks, preserve the actual before_looks; post-flight: use fresh actual looks plus the same before_looks. No network/API credentials or writes. Exit 0 = these deterministic checks passed, 1 = violations (including pre-existing), 2 = incomplete/invalid input. A pass is not a full styling or image audit; perform manual_checks_required and job checklist separately. Existing violations are reported, never silently repaired. Do not claim it ran without output.

Normalize actual field IDs to:
- user_id: one resolved active user ID.
- pieces: all applicable wardrobe piece records, with id, owners (list; empty global), status (empty for blank), acquisition, rejected (bool), layer (canonical Layer), tags (actual occasion choices), optionally physical_id for exact watchlist-origin matching. Include historical records referenced by rejected looks.
- looks and before_looks: all solely owned outfit records including history; each with id, owners, occasion, scenario_kind (Standing/Trip/One-off), locked, rejected, retired booleans, groups (base, warm, insulation arrays of IDs from Wardrobe Items, Warm layer, Insulation), shopping_picks (IDs), protected (canonical dictionary of all remaining editable original fields including name, No., notes, judgment reasons, links, attribution; exclude only separately authorized derived image metadata). Include invalid owner records only when already returned by scoped reads, never query another user's data.
- changed_ids: expected created or edited outfit IDs (synthetic candidate IDs at preflight); do not invent or omit expected writes.
- limits: effective current per-layer cap object {per_occasion: integer or null, overall: integer or null, optional by_occasion mapping}; null means use the resolved overall Config cap, not a category exemption. Resolve stricter piece/scenario-specific constraints manually as well. Never fabricate limits.
- pieces[].category: stored garment Category. Repeat-cap exemptions match this value.
- repeat_caps: `{overall, exempt_categories, exempt_key_present}`. Read scoped Config `outfit_repeat_cap_overall` (default 5 when unset) and `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only when the key is unset; `[]` means nothing is exempt). Exempt categories ignore both overall and per-scenario caps. Do not hard-code a shoe exemption.
- occasion_caps: standing occasion cap integer or null (explicit none); targets: desired locked-outfit target integer or null, separate from limits.
- blank_exceptions: piece ID → durable evidence ID for explicit unrestricted/legacy exception, verified by agent; never set for a missing tag alone.
- occasion_aliases: optional canonical mapping from applicable scoped retired terms.

Read all historical rejected looks, including tentative and retired. Exact physical composition comparison is role-aware; source identities must be normalized from verified links, and near-rejected cores, other Must/Limit conditions and conditional multi-pick promotion still require human/agent evidence review. The capacity output is an upper bound per eligible piece, not achievable outfit count. For per-role sums and actual fitting candidate combinations follow execution-contract.md. Preserve all existing Locked fields; this validator does not authorize exceptions or transfers.

Run synthetic tests: `python -m unittest discover -s validation -p 'test_*.py'`.
