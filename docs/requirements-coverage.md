# Constitution coverage and acceptance checklist

All 11 constitution sections are represented below. Coverage means an explicit operating instruction and review criterion, not an implemented feature or a completed acceptance test. Source and reconciliation rules: [functional specification](functional-spec.md). Task mechanics: [Airtable runbook](airtable-tasks.md), [scanning handoff](chatgpt-work-handoff.md), and [CHATGPT.md](../CHATGPT.md).

| Constitution section | Instruction | Acceptance evidence | Current readiness |
| --- | --- | --- | --- |
| 1 Purpose | F01, F05, F11 | Ranked outfit-enabling recommendations minimize unnecessary buying and respect verified annual budget | Instructions complete; budget mapping and ranking execution pending |
| 2 Success metrics | F02 | Correct acceptance exclusions; timestamped 30-day eligibility and retention; returns/rejections fail retention; denominators/unknowns disclosed; distinct outfit value | Event model, metric calculation and real cohorts pending |
| 3 Source of truth | F03 | Current Airtable reads; no hardcoded personal defaults; scoped preference/config change persisted and read back; no private Git data | Schema/sample reads verified; config persistence untested |
| 4 Shared model | F04 | All 11 logical roles mapped or explicitly identified as gaps; candidate-to-multiple-slot relationships; reuse existing schema before additive proposal | Seven baseline tables verified; missing roles require mapping/design |
| 5 Decision principles | F05 | Owned-first target looks, missing slots, multi-outfit benefits, exceptional products, duplicate/rejection checks, quality/value analysis; no sale-only recommendations; acceptance/purchase/retention separate | Manual runbook available; durable outfit-first ranking not implemented |
| 6 Integrations | F06 | Bounded permitted Firecrawl extraction with provenance/freshness; actual references supplied for labeled faithful AI previews; live visualization/config limits consulted | Tools discovered; extraction, previews and write-back not run |
| 7 Coordination | F07 | Current state/dependencies checked; deduplication, links, manual decisions preserved; authorized writes verified; partial outcomes disclosed | Instructions present; end-to-end multi-workflow execution untested |
| 8 Learning | F08 | All feedback types have dated evidence; explicit/inferred preferences separate; history preserved; meaningful reason for reconsideration | Style DNA exists; structured event/evidence mapping missing |
| 9 Integrity | F09 | No invented facts/ownership/actions; confirmed purchase only; original photos/history retained; limits and current authorization enforced | Read-only preparation respected; mutation recovery untested |
| 10 Working style | F10 | Concise decision-focused output, real imagery where available, minimal questions, completed authorized work; no unrelated spending/schedules | Behavioral instructions present; evaluate per task |
| 11 Objective | F11 | Final output answers what to buy, enabled outfits and evidence of continued desirability; acceptance/retention remain primary | Product objective documented; outcome measurement pending |

## Review procedure

On constitution changes, read the current source and compare every paragraph with F01–F11, including changed budget, metric and safety clauses. Update this matrix, task mechanics, entry-point loading lists and backlog together. Inspect existing schema before declaring a mapping available. Validate internal Markdown links and review the full diff for private data, invented defaults and conflicting instructions. Require concrete task evidence before changing readiness from pending to verified. Do not interpret this checklist as permission to create tables, scan, spend, schedule or write operational records.

## Required scenarios before claiming end-to-end functionality

- Existing garments satisfy a scenario: recommend no purchase and show owned references.
- One candidate fills several outfit slots: count distinct enabled looks and avoid double-counting bundle benefits.
- Exceptional product inspires a new look: disclose all missing garments and total budget implications.
- Annual allowance is exhausted or uncertain: do not label an unaffordable/unknown bundle affordable; show alternatives or the missing fact.
- Accepted suggestion is not purchased; purchased item is later returned: maintain separate decision/ownership events and correct retention outcome.
- Unreviewed/deferred suggestions, zero denominators, missing follow-up and insufficiently aged cohorts: calculate/report exclusions and unknowns honestly.
- Explicit feedback contradicts inference or a rejected product reappears: preserve evidence and explain any reconsideration.
- Requested preview lacks a reference or visualization setting: disclose missing input; never claim a reference was used without supplying it.
- Concurrent edits, ambiguous write timeout, duplicate identity or source failure: preserve unrelated state, reconcile before retry, never infer stock/deletion.
- Read-only task with write-capable tools: no record/schema mutation, scan spending or schedules.

These are acceptance scenarios for future authorized execution, not tests that have already passed.
