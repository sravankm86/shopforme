# Facets

A facet is a property used to filter, group or reason about pieces and looks.
For each facet: what it applies to, its values, whether it is stored or
derived, who sets it, and what it means for the rules.

| Facet | Applies to | Values | Cardinality | Stored or derived | Set by |
| --- | --- | --- | --- | --- | --- |
| Layer (Type) | Piece, Pick | Base, Warm, Insulation, Shoes | one | stored | person or agent, person can override |
| Category | Piece, Pick | see taxonomy §2 | one | stored | person or agent |
| Weather mode | Piece, Pick | Hot, Cold, All | one | stored | person (agent may propose from fabric) |
| Scenario preference | Piece, Pick | the person's scenarios | zero or more | stored | person |
| Status | Piece | taxonomy §6 | one | stored | person or agent from order/return mail |
| Occasion | Look | the person's scenarios | exactly one | stored | agent when building, person can change |
| Weather band | Look (view time) | Hot, Pleasant, Cool, Cold | chosen at view time | derived | person picks it on the page |
| Look mode | Look | Hot, Cold, All | one | derived from pieces | nobody |
| Base kind | Look in a band | Hot base, Cool base | one | derived | nobody |
| Review state | Look | New, Good, Rejected, Locked, Human override, Retired | Locked/Human override/Retired override others | stored as flags | person (Retired also agent on the person's word) |
| Look kind | Look | Live, Tentative, Broken | one | derived | nobody |
| Decision | Pick | To decide, Liked, Passed | one | stored | person |
| Gap priority | Gap | High, Medium, Low | one | stored | agent, person can change |
| Gap status | Gap | Open, Picks ready, Filled, Dropped | one | stored | agent, person can change |
| Number | Look | 1, 2, 3 ... | one, never reused | stored (auto) | system |
| Short name | Piece, Pick | "Brand Color Type", 2 to 4 words | one | stored | agent, person can edit |

## Facet semantics

### Layer (Type)

Decides where a piece goes in a look:

- Base pieces go in the look's **pieces** list (the base look, with shoes).
- Shoes go in the look's **pieces** list.
- Warm pieces go in the look's **warm layer** list.
- Insulation pieces go in the look's **insulation** list.

### Weather mode

Decides which bands a piece may appear in:

| Weather mode | Hot band | Pleasant | Cool | Cold |
| --- | --- | --- | --- | --- |
| Hot | yes | no | no | no |
| Cold | no | yes | yes | yes |
| All | yes | yes | yes | yes |

### Scenario preference

A per-piece restriction with soft meaning inside the allowed set:

- **Empty**: no restriction; the piece can be used in any scenario.
- **Set**: the piece must not appear in a look whose Occasion is not in the
  list (hard). Being tagged for a scenario is a preference, not a promise; the
  agent may still leave the piece out of that scenario's looks (soft).

There is no Weather preference facet: Weather mode already restricts weather.

### Occasion

Every look has exactly one Occasion. A piece's Scenario preference must allow
the look's Occasion.

### Weather band

The band is chosen once per planning moment (for example "today" or "this
trip"), so the interface remembers it between visits. A look appears in a band
when:

| Band | Look appears when |
| --- | --- |
| Hot | Look mode is not Cold |
| Pleasant | Look mode is not Hot, and the look has no shorts unless it is Home or Workout |
| Cool | Not Home, look mode is not Hot, no shorts unless Workout, and the look has a warm layer |
| Cold | Same as Cool, and the look has an insulation layer |

Home looks appear only in Hot and Pleasant.

### Look mode (derived)

- Cold if any base piece or shoe is Cold.
- Else Hot if any base piece or shoe is Hot.
- Else All.

A look with both Hot and Cold pieces is invalid (see rules R-W3).

### Base kind (derived)

Hot band: Hot base. Pleasant, Cool and Cold bands: Cool base. With no band
chosen: "Hot or cool base". Always say the kind.

### Look kind (derived)

- **Live**: not retired, not rejected, no shopping picks, and every linked
  piece has Status Kept or empty.
- **Tentative**: has at least one shopping pick. Shown with that pick on the
  Shopping page, never on the Outfits page.
- **Broken**: links a piece whose Status is not Kept or empty. Must be redone
  or retired by the agent (never a Locked look without the person's yes).

### Number

A fixed auto number so the person can say "#12" in conversation. Never reused
or renumbered.
