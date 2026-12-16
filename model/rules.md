# Rules

Every rule the app and the agent follow. Each rule has an id so other files,
the interface code and chat can point to it. Rules here are shared by every
person. A person's own rules live in their base, in the Rules table (see
[rule-framework.md](rule-framework.md)); those add to these and win where
stricter or more specific. Numbers below are defaults for a new base.

## Pieces

- **R-P0 Source of truth.** The person's base is the record of what they own.
  Mail is read to add or update pieces; the person marks returns themselves.
- **R-P1 Personal rules first.** A Style Rule or a scenario constraint the
  person stated beats any default here, as long as it is stricter.
- **R-P2 Status gates looks.** Only Kept pieces (or pieces with no status yet)
  go in live looks. Unconfirmed, Return started, Returned, Worn out, Outgrown
  and Passed on never do.
- **R-P3 Never delete history.** Do not delete a piece, look or field unless
  the person asks for that one thing. Change status, or retire, instead.
- **R-P4 One layer per piece.** Each piece has exactly one Layer: Base, Warm,
  Insulation or Shoes. Socks, belts and sunglasses are parked.
- **R-P5 Weather mode.** Hot pieces are breathable (linen, cotton, light knits;
  nothing synthetic on top). Cold pieces are only for cool weather. All works in
  both. Read fabric from the label or product page; when unknown, ask, and keep
  the piece out of Hot until answered.
- **R-P6 Short name.** Every piece has a 2-3 word brand + color + type label,
  unique enough to tell repeated colors apart.

## Looks

- **R-L1 Shape.** A look has base pieces (top + bottom, or a one-piece) and
  shoes. Home looks need no shoes. Warm and Insulation are separate lists.
- **R-L2 Right list.** Base and Shoes pieces go in the look's pieces, Warm
  pieces only in Warm layer, Insulation pieces only in Insulation.
- **R-L3 One scenario.** A look has exactly one Occasion.
- **R-L4 Live vs tentative.** A look with shopping picks is tentative: hidden
  from the Outfits page, shown on the Shopping page under that pick. When the
  pick is bought and Kept, move it into the look and clear the pick.
- **R-L5 Locked.** A Locked look is never changed, retired or rebuilt by the
  agent. Ask first, even for a field fix.
- **R-L6 Good.** A look marked Good is a model for new looks and is kept as is.
- **R-L7 Reject.** A rejected look is hidden and needs a reason. Read the reason,
  fix the cause (or write a Style Rule if the person states one), then build a
  replacement.
- **R-L8 Retire, don't delete.** Retired looks are hidden and kept.
- **R-L9 Stable number.** Each look keeps its No. forever; "#12" in chat means
  No. 12.
- **R-L10 Don't force fit.** If no good look exists for a scenario and band,
  record a Gap instead of building a weak look.
- **R-L11 Human override.** When a person saves their own edit to a look, the
  look's Human override flag is set. Only the person clears it. Until then:
  - an outfit run never changes, retires or rebuilds that look;
  - its pieces count first toward the repeat limits (R-R1, R-R2), scenario
    rules (R-S1) and weather tags (R-W3), and machine-built looks are fitted
    around what is left;
  - if the person's edit itself breaks a limit or rule, keep the look as saved
    and tell the person, rather than changing it.

## Weather

- **R-W1 Bands by feels-like.** Use feels-like temperature, wind chill
  included. Hot over 70°F, Pleasant 60-70, Cool 45-60, Cold under 45. Each
  person can override thresholds in Config.
- **R-W2 Layers by band.** Hot and Pleasant: base only. Cool: base + warm
  layer. Cold: base + warm layer + insulation. Rain or strong wind adds
  insulation (a rain coat is Insulation, All weather) in any band.
- **R-W3 No mixing.** A look never mixes Hot and Cold pieces.
- **R-W4 Base kind.** A look is a Hot base in the Hot band and a Cool base in
  the other bands. Always say "Hot base" or "Cool base" when naming a base.
- **R-W5 Shorts.** Shorts appear outside Home and Workout only in the Hot band.
- **R-W6 Home.** Home is always indoors: only Hot and Pleasant, no layers.
- **R-W7 Removable layers.** In every scenario but Outdoor activity, warm and
  insulation layers come off indoors, so the base alone must work.
- **R-W8 Matching layers.** Every live Cool-base look should have a warm layer
  that goes with it, and in Cold an insulation layer. Missing ones are gaps.

## Scenarios

- **R-S1 Scenario preference.** Empty = the piece can go anywhere. Set = the
  piece must not appear in looks of scenarios outside its list (hard). Being
  tagged is a preference to use it there, which the agent may skip (soft).
  A person's own Rules record on this wins over this default: if their record
  is still Proposed, follow it as Prefer until they confirm
  (rule-framework.md).
- **R-S2 Canonical names.** Use the canonical scenario names from
  [taxonomy.md](taxonomy.md#5-scenario-fields-occasion-on-looks-scenario-preference-on-pieces). A person may add their own scenarios
  (kids: Play date, School); they get the same rules.
- **R-S3 Constraints text.** A scenario's Constraints field holds the person's
  own words for that scenario and binds every look in it.

## Repeats

- **R-R1 Base limit.** A base piece is in at most 2 live looks per scenario and
  4 overall. Aim for 1-2.
- **R-R2 Warm limit.** Same as base: 2 per scenario, 4 overall.
- **R-R3 Unlimited.** Insulation and Shoes have no limit.
- **R-R4 Picks count as alternatives.** Tentative looks for different picks of
  the same gap don't add up toward a piece's limit; count the most-used pick.
- **R-R5 Over-repeated is a gap.** When the limit forces a scenario short of
  looks, record a Gap for the missing piece rather than breaking the limit.
- **R-R6 Human override counts first.** When counting toward a limit, count
  pieces in Human override looks first (R-L11). If that leaves no room for a
  machine look, rebuild or retire the machine look, never the overridden one.
- A person's own limits live in their Rules table (Strength Limit, numbers in
  Parameters) and replace these defaults.

## Gaps and shopping

- **R-G1 What a gap is.** A missing piece for a scenario and band: no look, a
  Cool-base look without a matching layer, or a piece over its limit.
- **R-G2 Priority.** High when a scenario the person dresses for weekly has
  under 2 live looks in a band they will face soon.
- **R-G3 Picks.** Up to 3 open picks per gap, each linked to the tentative looks
  it unlocks. Prefer picks that unlock the most looks across scenarios.
- **R-G4 Picks follow the person's rules.** Brand, budget, size, fabric and
  style rules apply to picks before they are shown.
- **R-G5 Decide.** Liked picks wait for the person to buy. Passed picks need a
  reason and are not offered again. Never buy without the person's yes.
- **R-G6 Fill.** When a bought piece is Kept, mark the gap Filled and move the
  pick into its looks.

## Agent behavior

- **R-A1 Ask first** before anything that deletes, retires a Locked, Good or
  Human override look, spends money or sends a message.
- **R-A2 Say where facts come from.** Mail, product page, the person's words,
  or inferred.
- **R-A3 Written feedback.** The person reviews looks by scrolling and writing
  notes, not swiping.
- **R-A4 Capture rules in the person's words.** When the person states a rule,
  add it to the Rules table with Source quote = their words and the date, and
  log it in Decisions.
- **R-A5 No secrets in the repo.** Base ids, order email, sizes and anything
  personal live in the person's Config table, never in this repo.
- **R-A6 The person's save wins.** A run starts from the person's saved edits
  (Human override looks), then fills the rest. It never clears the flag.
