# Job 2: build looks for a scenario (everyday or custom)

**Reads:** `model/rules.md` sections Looks, Weather, Occasions, Limits;
`model/rule-framework.md` section Checking a look. For a trip with no
forecast, `model/taxonomy.md` section 4 (Weather band).
Base: `Dressing Scenarios`, owned pieces, live looks for the occasion
(including Human override and Rejected ones), `Gaps`, Config `home_location`.

The person asks for looks for an occasion, or for a custom scenario ("our trip
to X from 3 to 9 March", "a wedding on Saturday").

## 1. Pin down the scenario

- Everyday: match it to an Active Standing scenario.
- Custom: create a `Dressing Scenarios` record with Kind `Trip` or `One-off`,
  Occasion (a Term), Start, End, Location and Scenario status `Planned`. Look
  up the forecast for the place and dates and set Weather bands from the
  bands' Range in Terms (use feels-like). With no forecast yet, use climate
  averages (taxonomy.md, Weather band) and say so. Ask only what you can't
  look up.
- One scenario has one Occasion. A trip that mixes occasions (days out plus a
  dressy dinner) gets one scenario per occasion, same dates and place.
  If it's unclear which occasion a part belongs to, ask once.
- If the place is where the person lives, it's not a trip: use the Standing
  scenarios. Config key `home_location` holds where they live; if it's
  missing, ask and save it.
  Put the person's own words for it in Goals or Constraints.

## 2. Gather what binds the looks

- Rules that apply (see Checking a look): those for this
  occasion and these bands, those linked to the scenario or to pieces.
- The scenario's Goals and Constraints text.
- Live looks for the same occasion (to reuse and to count repeats).
- Looks with Human override: never change them; count them first.
- Rejected looks and their reasons: never rebuild the same combination; avoid
  what the reasons point to.

## 3. Build

For each band, combine owned pieces into looks per `model/rules.md` (shape,
layers by band, no mixing Hot and Cold pieces) and the person's Rules. Respect
Limits (per piece, per occasion) after counting override looks. Trip and
One-off looks count toward a piece's repeat limits but not toward the
Standing occasion caps, unless the person's Rules say otherwise. If a slot
can't be filled well, record or update a `Gaps` record instead of forcing it.

## 4. Save and show

- Before changing an existing look, skip it if `Human override` is checked or
  `Last updated by` is `Manual` or `User` (case-insensitive). Never clear those
  protections. Existing `Locked` looks are also not changed.
- Save each new look in `Outfits`: name `<Occasion> <n>` (or the trip name),
  pieces in Wardrobe Items, Warm layer, Insulation as the layer says, Occasion,
  Dressing Scenarios link. Set `Last updated by` to your exact agent name/ID
  (not a generic value such as "Agent"). Leave Reject, Good, Locked and Human
  override unticked.
- Whenever an agent changes an existing, unprotected look, set `Last updated by`
  to that agent's exact name/ID in the same Airtable update.
- A person edit is attributed as `Manual` by Outfits v2 and sets
  `Human override`. If either protection signal is present, no agent may
  modify, retire, rebuild or overwrite that look. Only the person may clear
  `Human override`; agents must not change `Last updated by` from Manual/User.
- For a trip, also give a packing list: each piece once, with how many looks
  it is in.
- Show the looks by `#N` with one line each, and point the person to the
  Outfits v2 page. Mention any gaps.
- Feedback that follows goes through job 5.

## When the trip is over

Set Scenario status to `Past`. Keep its looks (tick Retired if the person
wants them off the page).
