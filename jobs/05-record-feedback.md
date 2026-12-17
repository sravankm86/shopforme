# Job 5: record feedback, rules and answers

**Mandatory scope:** Complete job 0 and follow `model/user-scope.md` for every read, link, lookup, aggregate and write. All new personal rows carry the current Users link; updates preserve scope. Never modify a shared row or another member’s data without explicit authorization.

**Reads:** `model/rule-framework.md` sections The Rule record, Changing rules,
only when you write a Rule.
Base: `Decisions`, `Rules`, `Questions`, and the look or pick it is about.

Run this whenever the person says what they think, in any job. The goal is
that no agent ever has to ask again.

| They say | Write |
| --- | --- |
| They love a look and want it frozen | Decision (Accept look) with their reason; tick Locked on the look |
| They dislike a look | Decision (Reject look) with their reason; tick Reject, fill Reject reason |
| They edit a look themselves | Set `Last updated by` to `Manual`; log Decision (Edit look) if they said why. This does not lock it unless they also choose Lock. |
| A lasting rule or preference ("no white shoes in the rain") | Rule, Source `Person stated`, Source quote = their exact words, date; plus Decision (Rule set) |
| A change to an existing rule | New Rule that Supersedes the old; old one Status `Superseded`; Decision (Rule set) |
| Like or pass on a pick | Decision (Pick liked / Pick passed) with reason; set the pick's Decision and Pass reason |
| An answer to an open question | Question: Answer (their words), Answered on, Status `Answered`; then make the Rule, Decision or field change it settles |
| Something you inferred and want to confirm | Rule with Source `Agent inferred`, Status `Proposed`; Question with Why it matters |

Rules for writing:

- Outfits and Rules are single-owner: Users must be exactly the current user. Never share, reassign or supersede another person's Rule. A rule that applies to several family members requires a separate row for each.

- Outfit write attribution: every agent-created or agent-updated look gets `Last updated by` = that agent's exact name/ID in the same write. Never use a shared generic label. `Manual` means a person last edited it; this is attribution only, not a lock. Only `Locked` protects a look from agent changes.

- Quote them. Paraphrase only in Statement, never in Source quote or Reason.
- One rule per record. Fill Strength, Scope, Occasions, Weather bands, and
  Parameters for numbers.
- Decisions are append-only: never edit or delete an old row.
- Don't save guesses as their words. Don't save anything about their health,
  money or other people beyond what the wardrobe needs.
- Say back in a few words what you recorded ("Got it: no white shoes in the rain").
