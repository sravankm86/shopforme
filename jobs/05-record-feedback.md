# Job 5: record feedback and contextual notes

**Mandatory scope:** Complete job 0; use model/user-scope.md.
**Reads:** model/gaps.md, model/taste.md, model/watchlist.md, model/rule-framework.md (explicit practical constraints only).
Base: Outfits, Shopping Shortlist, My Wardrobe, Decisions, Questions, Rules.

For every outfit (owned or watchlist) one optional judgment and one optional contextual note, stored in the existing `Reject reason` field. Locked=true, Reject=false = positive. Reject=true, Locked=false = negative. Both false = pending. Never set both true. A note alone supplies context, not a judgment. Keep note unchanged on a judgment-only change; use exact words when the person edits it. Only the person can unlock or change judgment. For a locked outfit transitioning to rejected, explicit user authorization to remove the lock is required.

- Lock or reject only when the person explicitly chooses it; record scoped Decision with their exact words and link to outfit, preserving older decisions. Unlock/unreject returns to pending, not the opposite verdict.
- When a person edits outfit composition, attribute Manual; agent edits use exact agent ID. Never edit a locked composition except the exact purchase transfer in watchlist.md.
- Keep the note as outfit-local styling direction, not a rule. On a rejected look it contextualizes negative feedback; preserve it even if the user clears the judgment. Note edits make a try-on stale: v2 when Shopping picks is empty, v3 when it is not. Adding, removing or swapping a Shopping pick does the same.
- For a watchlist item's notes, write only the person's exact contextual text in Shopping Shortlist.Notes. When the person explicitly likes or passes on the item itself, write the same Shopping Shortlist fields the Shopping card and Details controls write: Decision Liked or Passed, optional Pass reason, Decided on, and Status, per model/watchlist.md. Do not overwrite that item decision later. It is not outfit taste. A purchase confirmation is a lifecycle action. Locking or rejecting a watchlist look is outfit feedback only and does not change Recommendation or the item decision. If a newly locked suggestion contains confirmed purchased dependencies, apply watchlist.md promotion.
- Explicit lasting practical constraints (budget, fit, hard requirements) may be recorded in Rules with quote/date/supersession. Don't turn contextual notes, inferred taste, or every outfit judgment into a general style rule. Keep past rules and decisions as history.
- Answer open questions in Questions, append Decisions; never overwrite prior decisions. Only the user decides. No personal data in repo.

Follow job 0 and model/gaps.md for evidence-backed wardrobe Insights; read active/history Gaps, update evidence without overwriting user edits and check actual resolution after confirmed acquisitions.

For Insights, show only the current person's Gaps. On explicit Accept/Reject/Edit/manual add/reopen, follow model/gaps.md, preserve user words and link a scoped Decision. Never change an insight judgment merely on agent inference.
