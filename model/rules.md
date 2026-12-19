# Shared rules

The rules the shared base follows separately for each user. Each has an id so jobs, the interface code and
chat can point to it. A person's own rules, limits and numbers live in their
scoped Rules and Terms tables ([rule-framework.md](rule-framework.md)); they
add to these and win where stricter or more specific. This file holds no
numbers or preferences of any one person.

Taste ranking is exclusively `model/taste.md`; shopping lifecycle is exclusively `model/watchlist.md`. These practical constraints do not supply taste. Styling Preferences are contextual soft evidence scoped by scenario, category and weather (model/styling-preferences.md); they never waive these gates.

## Pieces

- **R-P1 The base is the record.** The person's base says what they own. Mail
  and product pages are read to add or update pieces.
- **R-P2 Status gates looks.** Kept/blank pieces and confirmed Ordered acquisitions are eligible; Ordered is planned wardrobe, clearly labelled. Out of style is owned history and is not eligible. Other Unconfirmed pieces are not eligible.
- **R-P2a Piece rejection.** Marking a kept piece out of style sets Status `Out of style`, Reject, Rejection reasons and an optional Reject reason. The person does this from the piece detail Status control. The wardrobe card has no thumbs-down. Choosing Out of style opens the shared rejection sheet. The piece leaves the default wardrobe and stays under the Out of style filter. Undo restores Status Kept and clears Reject and Rejection reasons; the note stays. Do not rewrite existing looks. A Reject flag on a piece that is still Kept is older feedback: exclude it from new agent looks, and leave it in the active wardrobe until the person marks it Out of style. Use taxonomy.md §10 and job 5.
- **R-P3 Never delete history.** Don't delete a piece, look or field unless
  the person asks for that one thing. Change the status, or retire, instead.
- **R-P4 One layer per piece.** Each piece has exactly one Layer.
- **R-P5 Weather mode from facts.** Read fabric from the label or product
  page. The person's Rules say which fabrics count as Hot. When fabric is
  unknown, ask, and keep the piece out of Hot looks until answered.
- **R-P6 Short name.** Every piece has a 2-3 word brand + color + type label,
  unique enough to tell repeated colors apart.

## Looks

- **R-L1 Shape.** A look has base pieces (top and bottom, or a one-piece) and
  shoes. Home looks need no shoes. Warm and Insulation are separate lists.
- **R-L2 Right list.** Base, Dress Jacket and Shoes go in Wardrobe Items, Warm
  pieces in Warm layer, Insulation pieces in Insulation.
- **R-L3 One occasion.** A look has exactly one Occasion.
- **R-L4 Live vs tentative.** A look with shopping picks is tentative: hidden
  from the Outfits tab, shown on the Shopping tab. When a watchlisted piece is purchased, follow watchlist.md: transfer only Locked looks, substituting the exact garment; multi-pick looks stay tentative until all dependencies are acquired.
- **R-L5 Locked.** A Locked look means the person loves it and wants it frozen.
  Agents never edit, replace, rebuild or retire it. Only the person unlocks it.
  Job 7 may attach/update only its three independently attributed derived-image
  fields on a locked look; never alter composition, feedback, lock, status or
  original `Last updated by`. Purchase transfer may substitute the exact purchased
  source, per watchlist.md, and still must not redesign the look.
  Easy Mode job 10 may set Locked when the person presents an outfit they already
  wore. That records their accept of that look. It does not let an agent lock a
  look the agent composed. Job 11 leaves suggestions unlocked.
- **R-L6 Reject.** Reject is the thumbs-down feedback signal: the person does
  not like the look. Require at least one of the six Rejection reasons for new rejection (taxonomy.md §10), with an optional contextual note. Keep the reason, hide it from active looks, and avoid
  repeating the rejected combination, irrespective of occasion, name or retirement.
  Compare exact linked piece IDs and near-identical core combinations against
  the recorded reason before proposing a variant. Reject and Locked are mutually exclusive, both false means pending. Keep one contextual note regardless of judgment.
- **R-L7 Last updated by.** Audit attribution only: exact agent name/ID or
  `Manual`. It never expresses feedback and never substitutes for Locked.
  `Manual` records who last edited the look; it is not itself a lock.
- **R-L8 Retire, don't delete.** Retired looks are hidden and kept.
- **R-L9 Stable number.** Each look keeps its No.; "#12" in chat means No. 12.
- **R-L10 Don't force fit.** If no good look exists for an occasion and band,
  record a Gap instead of building a weak look.
- **R-L11 Locked looks count first.** A Locked look's pieces count first
  toward limits and rules, and machine looks fit around them. If a Locked look
  breaks a rule, keep it and tell the person. Bases from before 3.3 may have a
  `Human override` field: it no longer protects a look, so leave it as is.

## Weather

- **R-W1 Binary modes by feels-like.** Hot or Cold; use scoped Terms ranges
  and the forecast (including wind chill). Pleasant and Cool normalize to Cold.
- **R-W2 Optional layers.** Hot shows the base only. Cold shows the compatible
  base and any suitable linked Warm and/or Insulation layers. Add available,
  appropriate removable layers when building Cold outfits; neither layer is
  mandatory, and do not force an unsuitable layer.
- **R-W3 Base compatibility.** Hot looks use Hot/All base pieces and shoes;
  Cold looks use Cold/All base pieces and shoes. Never mix Hot and Cold base
  pieces. All-season bases may serve both; do not duplicate the look.
- **R-W4 Name the base.** Say "Hot base" or "Cold base" in the mode context.
- **R-W5 Removable layers.** In indoor occasions, warm and insulation layers
  come off on arrival, so the base must work alone.
- **R-W6 Matching optional layers.** Missing Warm or Insulation by itself is
  not a gap and does not make a Cold outfit invalid. A specific outdoor
  activity may still require adequate weather protection; flag that separately.

## Occasions

- **R-S1 Scenario preference.** Nonblank owned-piece tags bind all new looks. Blank means untagged, not universal. Only a verified documented pre-tagging legacy exception or explicit person-confirmed unrestricted approval in applicable scoped Rule/Decision allows blank use. New additions without approved tags are ineligible for new owned styling; propose tags individually with evidence, do not infer. Existing outfits stay unchanged unless authorized. Watchlist scenarios are proposed, not automatic owned eligibility. See execution-contract.md.
- **R-S2 The person's words.** Occasion names are the person's Terms. A
  scenario's Constraints text holds their own words and binds every look in it.

## Limits

- **R-R1 Limits are the person's.** How often one piece may repeat, and how
  many looks an occasion holds, come from scoped Config and Dressing Scenarios.
  Read `outfit_repeat_cap_overall` (default `5` when unset) and
  `outfit_repeat_cap_exempt_categories` (JSON list; default `["Shoes"]` only
  when that key is unset; `[]` means nothing is exempt). Per-scenario
  `Repeat cap` defaults to `3` when unset. With none of these readable, ask
  before a large build.
- **R-R2 Exempt categories ignore caps.** A piece whose Category is in the
  resolved exempt list ignores both the overall cap and the per-scenario
  repeat cap. No category is exempt unless it is on that list. Insulation is
  an optional layer, not a repeat-cap exemption.
- **R-R3 Picks are alternatives.** Tentative watchlist suggestions do not consume live outfit caps; check practical feasibility of their eventual combined transfer. Count physical compositions once.
- **R-R5 Balanced coverage.** Rank by taste.md first; underused eligible pieces are a tie-breaker in coverage runs. Count distinct live
  looks across all three garment link fields; not rejected, retired or tentative.
- **R-R4 Over-repeated is a gap.** Before writing, calculate eligible per-role remaining per-occasion/overall capacity and live uses including Locked. State shortfall and its arithmetic before writing, build only compliant looks and record a supported Gap instead of breaking a limit. See execution-contract.md.

## Insights and shopping

- **R-G1 Insights.** Evidence-backed observations, not missing-piece shopping quotas; follow model/gaps.md on every wardrobe-reading job.
- **R-G2 Lifecycle.** One owner; preserve evidence, user edits and history. Open/Accepted feed product discovery; rejected suppression and actual-resolution closure follow gaps.md.
- **R-G3 Product discovery.** Jobs 3/8 use practical pass/fail gates and taste.md ranking, incorporating active insights as coverage. No forced weak picks.
- **R-G4 Recommendation and transfer.** Follow model/watchlist.md. Recommendation is the concise wardrobe-value line and does not depend on outfit Lock/Reject or on the item's Liked/Passed decision. Shopping shows that line on Details, and on the card each stored Scenario preference as its icon plus that scenario's available outfit count (including 0). Item Lock/Pass writes Decision, Rejection reasons, Pass reason, Decided on, and Status as watchlist.md specifies. The interface does not move an item into the wardrobe. Only Locked outfits transfer on a confirmed purchase. Never purchase without explicit authorization. Check insights after confirmed addition.

## Agent behavior

- **R-A1 Ask first** before deleting, retiring a Locked look, spending money or sending a message.
- **R-A2 Say where facts come from:** mail, product page, the person's words,
  or inferred.
- **R-A3 Capture rules in the person's words** (job 5) before use. Follow execution-contract.md for precedence, evidence, proposal hygiene and mandatory fresh audit. Unknown status is ineligible until defined.
- **R-A4 Nothing personal in this repo.** Ids, names, sizes, numbers and
  preferences live in the person's base.

## User boundaries

Follow `user-scope.md`: all caps, repeat limits, locked checks and rejection histories are evaluated within the current user's applicable rows. Outfits, Rules and Budget Rules require exactly one owner, the current User. No sharing or global records in these tables; generic method belongs in this document. Shared items do not pool the users' counts. Taste ranking follows taste.md rather than existing inferred styling rules.
