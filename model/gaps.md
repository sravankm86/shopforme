# Wardrobe Insights (physical table: Gaps)

An insight is an evidence-backed observation about a need, not a shopping list item. Read this whenever a job reads My Wardrobe (including jobs 1–11); follow job 0 and user-scope.md. Only one exact current User owns each insight. Do not infer a gap from another person, or treat an existing recommendation as evidence of need. Styling Preferences (model/styling-preferences.md) are soft evidence, never eligibility constraints or proof of an inventory gap.

## Observe and persist

Inspect eligible wardrobe pieces, current Sizes, all scoped Outfits with notes, active Dressing Scenarios, Terms, limits and existing Gaps, Decisions and Questions. Eligible pieces are Kept/blank and confirmed Ordered. Out of style pieces are not usable coverage and are not resolvers; they are negative taste evidence in taste.md. Count distinct live compositions (non-retired, non-rejected, no shopping picks), across all three layer links. Distinguish Ordered planned pieces from usable received pieces. Identify:

- Pieces at/near actual scoped repeat limits, or single points of failure (e.g. one shoe serves many looks; quantify usage and eligible alternatives).
- Size-outgrowth risk: compare item size against the current applicable size/measurement and dated progression. State uncertainty; do not infer actual outgrowth from age alone.
- Thin/empty occasion × Hot/Cold cells relative to relevant caps or targets; unmet active scenario goals with no credible looks.
- Layer scarcity that actually prevents a credible composition or scenario goal. Cold has optional Warm and Insulation: mere absence is not a gap.
- Explicit wear/condition signals from notes; quote relevant evidence, do not invent condition from a picture.

Store Gap (concise issue, about two short lines), Suggested solution (one brief actionable next step; do not assume a purchase is required), Evidence (dated facts/counts, source record IDs, uncertainty), Category (one of the nine shared garment categories in taxonomy.md, or blank), Layer, Occasions, Weather bands (Hot/Cold), Priority (High/Medium/Low based on urgency and consequences), Insight status = Open, Source = Agent-identified, Users = [current User], Scoped key and Observation key. Scope may be broad; leave unknown facets blank. Notes belong to the person. Existing legacy Missing piece/Size needed/Scenario/Picks/Status remain historical context, not the new lifecycle.

Observation key is compact JSON of [observation kind, stable subject identity, canonical scope] (sort scope values; not title, date or count). Compare same-owner keys and semantically equivalent legacy/manual insights before creating. On re-observation of Open/Accepted, refresh factual Evidence only (and fill a missing verified key); preserve person edits to issue, solution, priority, scope, Notes and status. On explicit review request, refresh obsolete agent descriptions and suggested solutions within that scope, retaining person Notes and recording the reason in linked Decisions. No duplicate merely because counts or wording changed. Log new insight batches in Decisions (Bulk action, Agent inferred, link Insights and source Pieces/Looks where applicable). Record observations only when supported; missing evidence means ask or report uncertainty, not manufacture a gap.

## Lifecycle

Canonical field is Insight status: Open (default), Accepted, Rejected, Closed. Open and Accepted remain active; leaving as is keeps Open. Accept prioritizes it; reject dismisses it. Only the person accepts/rejects; capture optional rejection reason in Notes and linked Decisions. A rejected observation must not be recreated unless evidence materially changes (e.g. verified size transition, threshold crossing, loss of an alternative; not merely a new date or trivial count). Explain the change in new Evidence and link the historical rejected record in Decision. Explicit reopen is allowed on request. Closed and Rejected remain history.

The person may edit issue, suggested solution, scope, priority or Notes; their words win. Manual addition sets Source = Manual, Open, one owner, and a stable manual Observation key; user-reported evidence may be recorded as such. Do not infer Source or verified Evidence for legacy rows; retain old context internally. The normal interface card shows the issue and brief solution, not raw evidence, legacy context, or Notes. Keep evidence available for agent reasoning and review.

## Resolution

After a confirmed piece enters My Wardrobe (job 1/6, watchlist purchase, manual addition), check active insights against the exact applicable piece category, layer, size, occasion/weather and evidence of the actual need. An Out of style piece does not resolve an insight and does not keep one closed. If a Closed insight's only resolver is later Out of style and the need is unmet again, record a new insight on the next wardrobe-reading job. Do not mark that insight Rejected, and do not count the out-of-style piece as current coverage. Recheck on the next wardrobe-reading job for direct interface edits. For purchase resolution, close only when the piece addresses the observation; category similarity alone is insufficient. During a requested relevance review, also close demonstrably obsolete or duplicate insights, record the closure reason and surviving insight where applicable, and do not invent a resolver or treat closure as person rejection. Confirmed Ordered can resolve a purchase need when the order itself suffices; label as planned, do not assert received/fit/condition. Do not auto-close rejected insights. If ambiguous, ask via scoped Questions, avoid duplicates. Re-read scope/status; set Closed, link exact Resolver pieces, append factual resolution to Evidence and record linked Decision. Preserve Notes, title and history. A new insight after closure requires a genuinely new need.

## Discovery

Jobs 3 and 8 read active insights explicitly. Coverage weights Accepted and Manual above merely Open and accounts for priority, evidence and actual candidate fit. A rejected/closed insight supplies no active coverage bonus. No gap forces a piece onto the watchlist or overrides practical gates, taste or credible outfit quality. Insights are not Rules. No automatic purchase or message.

## Pre-flight shortfalls / freshness
Use execution-contract.md's per-role, per-occasion and overall remaining-capacity arithmetic and actual compliant candidates; label upper bounds. Untagged inventory is a tagging need, not necessarily a shopping need. Check Unconfirmed inventory before recommending purchases. Recompute current capacity when tags/caps/inventory/targets change; preserve personal judgments and avoid automatic shopping signals merely from repeated pieces.
