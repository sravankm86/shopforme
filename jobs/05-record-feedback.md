# Job 5: record feedback and contextual notes

Scope: job 0 + `model/user-scope.md`.
**Reads:** `model/execution-contract.md`, `model/styling-preferences.md`, `model/taxonomy.md` §10, `model/gaps.md`, `model/taste.md`, `model/watchlist.md`, `model/rule-framework.md` (explicit practical constraints only).
Base: `Outfits`, `Shopping Shortlist`, `My Wardrobe`, `Decisions`, `Questions`, `Rules`, `Styling Preferences`.

For every outfit (owned or watchlist), store one optional judgment and one optional contextual note in `Reject reason` (`Locked=true, Reject=false` = positive; `Reject=true, Locked=false` = negative; both false = pending; never both true). A note alone is context, not a judgment; preserve it across judgment-only changes and edits. Only the person unlocks or changes judgment (unlocking before rejecting requires explicit authorization; Easy Mode job 10 may set `Locked` only on a worn look the person just presented).

- Lock or reject only on explicit user choice; log a scoped Decision with exact words and link to target, preserving prior Decisions. Unlock/unreject returns to pending.
- Composition edits: `Manual` for person, exact agent ID for agents. Never edit a locked composition except watchlist purchase transfer (`model/watchlist.md`).
- Keep the exact outfit note as look-local styling direction, not a Rule; capture clearly expressed styling preferences into `Styling Preferences` per `model/styling-preferences.md`. Note or `Shopping picks` edits invalidate try-on signatures (`model/piece-images.md`).
- Watchlist item notes go verbatim in `Shopping Shortlist.Notes`. Explicit item Like/Pass writes `Decision`, `Rejection reasons`, optional `Pass reason`, `Decided on`, and `Status` per `model/watchlist.md` (independent of outfit feedback and `Recommendation`). If a newly locked suggestion has confirmed purchased dependencies, run `model/watchlist.md` promotion.
- Explicit lasting practical constraints (budget, fit, hard limits) go in `Rules` with quote/date/supersession before use. Never turn contextual notes, taste, or single judgments into Rules.
- Answer open `Questions` and append `Decisions` (never overwrite). Separate mechanical completions from preference guesses; obtain explicit enumerated approval per `model/execution-contract.md`.
- For Insights (`Gaps`), follow `model/gaps.md`: preserve user words, link a scoped Decision on Accept/Reject/Edit/manual add/reopen, never change insight judgments on inference alone.

## Shared rejection feedback

Use the six labels in `model/taxonomy.md` §10 (multi-select; ≥1 required for new rejections; note optional including `Other`; preserve unlabeled history):
- **Piece (`My Wardrobe`):** Kept → `Status = Out of style`, `Reject = true`, `Rejection reasons`, optional `Reject reason` (leave purchase facts, tags, images, existing outfits untouched). Undo restores `Kept`, clears `Reject`/`Rejection reasons`, keeps note.
- **Look (`Outfits`):** Requires unlocked; set `Reject = true`, `Rejection reasons`, preserve contextual note unless edited.
- **Watchlist item (`Shopping Shortlist`):** Set `Decision = Passed`, `Rejection reasons`, optional `Pass reason`, `Decided on`, `Status` per `model/watchlist.md`. Liking after passing clears active rejection labels.

Log an owner-scoped Decision linked to the exact target for every rejection, edit, or undo. Ask via Question before changing feedback on a shared/global or ambiguously owned target. Never cascade rejection or convert it into a Rule. Capture/reconcile `Styling Preferences` from notes or direct statements in the same turn (`model/styling-preferences.md`); rejection labels alone do not imply a preference.

Verify: Job 5 checklist in `model/execution-contract.md` (fresh-read; report counts, violations, and Decisions).
