# Job 0: start of every session

Do this once per session, before any other job. Reads only.

1. Ask the person which base to use if they haven't said. Find it by name.
2. Read the base's schema. Find tables and fields **by name** (names in
   `schema/wardrobe-base.schema.json`). Never reuse ids from another base or
   from this repo.
3. Load, and keep for the session:
   - `Terms`: every term not Retired, grouped by Facet. These are the only
     values you may write into select fields. Use Aliases to map the person's
     words ("park play") to a term.
   - `Rules`: every rule with Status Active or Proposed. Treat Proposed as
     Prefer (see `model/rule-framework.md`).
   - `Questions` with Status Open. Don't ask any of these again unless the job
     needs the answer now; if it does, ask that exact question.
   - `Decisions` from the last 60 days, newest first.
   - `Config`, `Sizes`, `Brands`, `Budget Rules`.
   - `Dressing Scenarios` with Scenario status Active or Planned.
4. Load pieces and looks only when the job needs them:
   - Pieces: `My Wardrobe` where Status is Kept (or empty).
   - Live looks: `Outfits` where Reject, Retired are unticked and Shopping
     picks is empty.
5. If a required table is missing, stop and tell the person which one; offer
   `jobs/setup-base.md` to add it. Don't invent a substitute.

## While you work

- Speak in the person's terms: occasion and weather-band names from Terms,
  look numbers as `#N`.
- When the person tells you something lasting (a like, a dislike, a rule, a
  correction), follow `jobs/05-record-feedback.md` in the same turn.
