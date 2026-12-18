# Rule framework

How a person's rules are stored, read and applied. The values (which rules,
which limits) live in the person's base; this file is only the method.

## Three layers of knowledge, and why

| Layer | Question it answers | Where it lives |
| --- | --- | --- |
| Taxonomy | Which words are allowed? (occasions, weather bands, layers, statuses) | `Terms` table; examples in `taxonomy.md` |
| Ontology | Which things exist and how do they relate? (piece, look, scenario, gap, pick, rule, decision) | `ontology.md`, `schema/wardrobe-base.schema.json` |
| Rules | What must, may or should be true of those things? | `Rules` table; shared defaults in `rules.md` |
| Styling preferences | What styling does the person prefer in a scenario, garment-category relationship and weather mode? | `Styling Preferences` table; `styling-preferences.md` |

Keeping them apart means a new word (say a new occasion) is one Terms record,
not a code change, and a rule can point at a term without restating it.

## The Rule record

One rule per record in `Rules`. Read applicable active practical Must/Limit requirements. Proposed or Prefer styling rules remain historical and are not taste-ranking inputs; model/taste.md is authoritative.

| Field | Meaning |
| --- | --- |
| Rule ID | Stable slug (`home-shorts`). Never reused. |
| Statement | The rule in one plain sentence. |
| Strength | `Must`, `Limit` or `Prefer` (below). |
| Scope | What it is checked against: `Piece`, `Look`, `Look set` (all looks together), `Gap`, `Pick`, `Wardrobe sync`, `Interface`, `Agent`. |
| Category | Grouping only: Weather, Layer, Repeat, Composition, Fabric, Occasion, Wardrobe data, Shopping, Interface, Process. |
| Occasions, Weather bands | Where it applies. Weather bands are Hot or Cold; normalize legacy Pleasant/Cool to Cold. Empty means everywhere. |
| Scenarios, Pieces | Links when the rule is about specific ones. |
| Condition / Requirement | The IF and the THEN, in plain words. |
| Parameters | JSON for numbers and lists a program can read. |
| Source | `Person stated` or `Agent inferred`. |
| Source quote, Source date | The person's exact words and when. |
| Status | `Active`, `Proposed`, `Superseded`, `Retired`. |
| Supersedes | The older rule this replaces. |

## Strength and precedence

1. **Protection.** Authorization, scoped ownership, factual/eligibility gates, history and Locked records never silently yield. Keep and report pre-existing violations. Only a person's explicit authorized unlock/exception permits the documented R-L5 actions.
2. **Explicit current instruction.** Capture an explicitly authorized supersession or scoped one-off exception before use. Quantity requests do not waive rules; ambiguous or conflicting Musts require clarification.
3. **Must and shared hard constraints.** All applicable constraints pass for new/changed looks.
4. **Limit.** Count live/Locked uses first, only fill available capacity; hard limits outrank requested quantity, targets and coverage. State feasibility before writing and record supported gaps.
5. **Prefer.** Preserve history; rank eligible outfits by model/taste.md, coverage only as tie-breaker. See execution-contract.md.

Ties: a narrower rule (linked to a piece or scenario) beats a broader one; a
newer rule beats an older one of the same strength. A person's rule beats a
shared default in `rules.md` when it is stricter or more specific.

Never create inferred taste Rules. Contextual preferences and feedback remain on the original outfit, piece or pick; clearly expressed styling preferences are also captured as scoped evidence in Styling Preferences, never a hard rule. Preserve existing Proposed rules without applying them as style preferences.

## Checking a look

1. Find the look's occasion and Hot/Cold mode. Treat absent optional layers as valid; superseded legacy layer mandates never override the binary model.
2. Collect the rules whose Occasions and Weather bands are empty or include
   them, plus rules linked to its scenario or its pieces.
3. Check every Must. Any failure: drop or rebuild the look.
4. Check Limits across all live looks, counting Locked looks first.
5. Among looks that pass, rank by model/taste.md (Locked and Rejected outfits and their notes, piece notes).
6. If nothing passes, don't force one: record a Gap (see `rules.md`, R-L10).

## Changing rules

- New rule from the person: add scoped Rule with quote, date and parameter JSON before using it. Do not silently resolve contradictory rules; explicit authorization to supersede is required.
- Changed rule: add a new record, link it in Supersedes, set the old one to
  `Superseded`. Never edit away the old words.
- Log the change in `Decisions` (Kind `Rule set`).
- An answer to a Question that settles an inferred rule: set the rule to
  `Active`, Source stays `Agent inferred`, add their words to Source quote,
  and mark the Question `Answered`.

## Decisions and Questions

- `Decisions` is append-only. One row per thing the person decided (accepted,
  rejected or edited a look; liked or passed a pick; added or removed a piece;
  set a rule; answered a question), with their reason. A later explicit judgment wins; outfit flags and single note are authoritative current state.
- `Questions` holds what an agent asked and is still waiting for. Read it
  before asking anything, so the person is never asked twice.

## Scope across the family

Apply `user-scope.md` on every rule read and write: include exactly [current user ID], never blank, multi-user or another user's records; use same-owner IDs for superseding. Preserve explicit practical Must/Limit requirements; taste.md supersedes Prefer styling scores. Rules are never shared. If the same rule applies to multiple people, create independently attributable records for each, not one shared record.
