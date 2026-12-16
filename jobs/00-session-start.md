# Job 0: start of every session

Do this once per session, before any other job. It is short on purpose:
each job lists the rest it needs.

1. **Base.** Ask which base to use if the person hasn't said. Find it by name.
   Find tables and fields by name too, never by an id from another base.
2. **Sync check.** Read Config `schema_version` and the first lines of
   `schema/CHANGES.md` (`Current version`). If they match, go on and read
   nothing else here. If not, before any job:
   - Read the sections of `schema/CHANGES.md` newer than the base's version
     and apply each line: add what's missing (tables, fields, choices, Terms,
     Config keys). Open `schema/wardrobe-base.schema.json` only for the tables
     a change names. With code, `setup/build_base.py --base <id>` adds every
     missing table, field and Term.
   - Never delete, rename or overwrite what the person filled in. Ask before
     deleting anything the schema no longer uses.
   - Set Config `schema_version` to the current version and tell the person
     in a line or two what changed.
3. **Load for the session:**
   - `Terms` not Retired, grouped by Facet. Only these values go into select
     fields. Use Aliases to map the person's words ("gym") to a term.
   - `Rules` with Status Active or Proposed. Proposed counts as Prefer.
4. If a table the job needs is missing, stop, name it, and offer
   `jobs/setup-base.md`. Don't invent a substitute.

## While you work

- Before asking anything, look in `Questions` (Status Open) for the same
  question. Ask it only if the job needs the answer now, in the same words.
- Speak in the person's terms: occasion and weather-band names from Terms,
  looks as `#N`.
- Rule precedence: a look the person saved (Human override) beats every rule,
  then Must, then Limit, then Prefer.
- When the person tells you something lasting (a like, a dislike, a rule, a
  correction), follow `jobs/05-record-feedback.md` in the same turn.
