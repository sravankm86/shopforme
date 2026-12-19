# Ontology

The entities, how they relate, and the concepts derived from them. Written as
classes, relationships and constraints so it can be implemented in any store
(Airtable, SQL, a graph, a custom app).

## Classes

| Class | What it is | One record per |
| --- | --- | --- |
| Person | Whose wardrobe this is | Users record (one shared family base) |
| Piece | A garment or pair of shoes the person has or had | physical item |
| Look | A combination of pieces for one scenario (also called outfit) | combination |
| Scenario | A reason to dress, with its own constraints | scenario per person |
| WeatherBand | A feels-like temperature range | band (configuration, not data) |
| Rule | A practical constraint or historical rule record (see rule-framework.md) | rule |
| StylingPreference | Person-expressed soft styling context scoped by Scenario × canonical garment Category × Weather; exact source retained | expressed preference and scope |
| Decision | Something the person decided, with their reason (append-only log) | decision |
| RejectionFeedback | A person's explicit negative judgment of exactly one Piece, Look, or ShoppingPick, with one or more shared reason labels and optional contextual note | current feedback on target; historical events in Decision |
| RejectionReason | Fixed vocabulary: Fit, Fabric, Color, Style, Matching, Other; meanings depend on the target (taxonomy.md §10) | reason label |
| Question | Something an agent asked and is still waiting for | question |
| Term | One allowed value of a facet (the taxonomy, stored as data) | term |
| Gap | Wardrobe Insight: evidence-backed need or risk | gap |
| ShoppingPick | A product on the watchlist; optional gap | product + color + size |
| Brand | A brand the person buys from | brand |
| BudgetRule | A spending limit | rule |
| SizeProfile | The person's current size per shared garment category or broader Size scope | category |
| Setting | A key/value setting for this person (Config) | key + user scope |

## Relationships

```mermaid
erDiagram
    PERSON ||--o{ PIECE : owns
    PERSON ||--o{ SCENARIO : dresses-for
    PERSON ||--o{ RULE : states
    PERSON ||--o{ STYLING_PREFERENCE : expresses
    STYLING_PREFERENCE }o--o| SCENARIO : contextualized-for
    PERSON ||--o{ SETTING : configures
    LOOK }o--|{ PIECE : "base pieces + shoes"
    LOOK }o--o{ PIECE : "warm layer"
    LOOK }o--o{ PIECE : "insulation"
    LOOK }o--|| SCENARIO : "occasion"
    PIECE }o--o{ SCENARIO : "scenario preference"
    LOOK }o--o{ SHOPPING_PICK : "needs (tentative)"
    GAP }o--o{ SCENARIO : "for"
    GAP }o--o{ SHOPPING_PICK : "optional context"
    SHOPPING_PICK }o--o| BRAND : "from"
    PIECE }o--o| BRAND : "from"
```

As triples:

| Subject | Predicate | Object | Cardinality |
| --- | --- | --- | --- |
| Look | hasBasePiece | Piece (Layer Base or Shoes) | 1..n |
| Look | hasWarmLayer | Piece (Layer Warm) | 0..n, usually 0..1 |
| Look | hasInsulation | Piece (Layer Insulation) | 0..n, usually 0..1 |
| Look | hasOccasion | Scenario | exactly 1 |
| Look | needsPick | ShoppingPick | 0..n |
| Piece | preferredFor | Scenario | 0..n (empty = untagged; see R-S1) |
| Piece | hasLayer | Layer | exactly 1 |
| Piece | hasWeatherMode | Hot, Cold or All | exactly 1 |
| Piece | hasStatus | Status | exactly 1 |
| RejectionFeedback | targets | Piece OR Look OR ShoppingPick | exactly 1 |
| RejectionFeedback | expressedBy | Person | exactly 1 |
| RejectionFeedback | hasReason | RejectionReason | 1..6 (legacy unlabeled allowed) |
| RejectionFeedback | hasNote | text | 0..1 |
| Decision | records | RejectionFeedback event | 0..1 |
| Gap | forScenario | Scenario | 0..n (optional) |
| Gap | resolver | WardrobePiece | 0..n |
| Gap | hasPick | ShoppingPick | 0..n (optional) |
| ShoppingPick | unlocks | Look (tentative) | 0..n |
| Rule | appliesTo | Scenario | 0..n (empty = all) |
| StylingPreference | expressedBy | Person | exactly 1 |
| StylingPreference | forScenario | Scenario | 0..1 (blank unknown) |
| StylingPreference | concernsCategory | canonical garment Category | 0..n (multiple = relational context) |
| StylingPreference | forWeather | Hot or Cold | 0..1 (blank unknown) |
| StylingPreference | groundedIn | source note or scoped Decision | exactly 1 evidence event |
| StylingPreference | hasContext | exact quote | exactly 1 |
| Scenario | hasConstraints | text | 0..1 |
| Scenario | hasTargetOutfits | positive integer (default 15) | 0..1; solely owned active Standing scenario |
| Scenario | hasRepeatCap | positive integer (default 3) | 0..1; per-scenario repeat limit |

## Constraints (what makes a valid look)

A look is valid when all of these hold. The ids point to [rules.md](rules.md).

1. It has at least one Base piece and one pair of Shoes, except Home looks,
   which need no shoes (R-L1).
2. Every base piece and shoe is in the base list, every Warm piece in the warm
   list, every Insulation piece in the insulation list (R-L2).
3. Its base and shoes are compatible with the selected Hot or Cold mode (R-W3); optional removable layers are checked independently.
4. Every piece allows the look's Occasion through its Scenario preference
   (R-S1).
5. Every piece is Kept, unless the look is tentative and the missing piece is
   a shopping pick (R-L4).
6. No piece goes past the person's limits (R-R1 to R-R3).
7. It follows every Rule and scenario constraint the person stated (R-S2).

## Derived concepts

| Concept | Rule |
| --- | --- |
| Look mode | Eligible for Hot if no Cold base/shoe; eligible for Cold if no Hot base/shoe. All-season bases are eligible for both; mixed exclusive tags are invalid. |
| Fits band | see [taxonomy.md](taxonomy.md#4-weather-band) |
| Base kind | Hot base in Hot mode, Cold base in Cold mode |
| Live look | not retired, not rejected, no picks, all pieces Kept/blank or confirmed Ordered. Out of style is not live |
| Tentative look | has one or more watchlist picks |
| Broken look | a linked piece is no longer Kept, including Out of style. Leave the look; do not restyle that piece into a new one |
| Piece usage | number of live looks that use the piece, per scenario and overall |
| Repeated piece (Explore) | Piece used in more than two distinct active owned outfit records in the selected occasion; count each outfit ID once across all three layer links and weather modes. Group by canonical garment category. This is descriptive usage, not wear history, a negative rating or a styling cap. |
| Layer coverage | For each Cold look, report linked Warm and Insulation individually; either may be absent without a gap. |
| Pick value | distinct Locked outfits a watchlist item enables. Shopping shows each stored Scenario preference as its icon plus the count of available outfits for that scenario (Locked + Pending), including 0. Rejected outfits are omitted from that count and from the card carousel. Pending stays in the scenario count and in taste scoring. Multi-pick looks are conditional. Item Liked/Passed is a separate product decision on the watchlist row and is not this count |
| Gap | evidence-backed repeat/size/coverage/layer/condition need, not an absent optional layer; see model/gaps.md |

## Inference the agent may make, and what it may not

May infer and write (the person can change it): Layer from category, Short
name, collage crop and cutout, Occasion of a new look, gap rows, picks.

Must not infer as fact: Weather mode from a product photo, fit, size, whether a
piece was kept or returned, or any style preference. Ask, or read it from mail
or the product page and say where it came from. Explicit styling notes can be recorded as StylingPreference context, not inferred facts, hard Rules or global taste. See styling-preferences.md.

## Scenario = occasion x Hot/Cold mode(s), optionally a trip

`Target outfits` (legacy alias: `Outfit target`) is an optional positive whole-number goal (default 15 when unset) on the person's active Standing scenario; `Repeat cap` (default 3) is its per-scenario piece repeat limit. Explore compares `Target outfits` with distinct active owned Locked looks across weather modes. It is neither an outfit-generation quota nor a hard cap.

A Scenario has:

- **Occasion** (a Term), **Icon**, **Brief** (plus legacy Goals/Constraints), and **Sort order**,
- **Weather band** (`Hot`, `Cold`, or `Both`; plus legacy multi-select `Weather bands`),
- **Kind**: `Standing` (everyday), `Trip`, or `One-off` (with **Start**, **End**, and **Location** for trips/one-offs),
- Lifecycle: **Active**, **Archived** (archive only, never delete), and **Scenario status** (`Active`, `Planned`, `Past`).

So "our trip to the coast next week" becomes a Trip scenario with an occasion,
the bands the forecast gives, the dates and the place. Its looks are built
from the same pieces under the same rules as everyday looks.

## Rule, Decision, Question, Term

```mermaid
erDiagram
    RULE }o--o{ SCENARIO : "applies to"
    RULE }o--o{ PIECE : "about"
    RULE |o--o| RULE : supersedes
    DECISION }o--o{ LOOK : about
    DECISION }o--o{ PIECE : about
    DECISION }o--o{ SHOPPING_PICK : about
    DECISION }o--o{ RULE : "set or changed"
    QUESTION }o--o{ PIECE : about
    QUESTION }o--o{ LOOK : about
    TERM ||--o{ PIECE : "tags (by value)"
    TERM ||--o{ LOOK : "tags (by value)"
```

Terms tag records by value (select fields use the term's text), not by link,
so the everyday tables stay simple. The Terms table is where an agent checks
what a value means and whether it is still in use (`Retired`, `Maps to`).

## Multi-user scope

A Users link on every non-Users table determines applicability. For Outfits, Rules, Budget Rules, Gaps and Styling Preferences it is exactly one owner; blank and multiple are invalid. For other tables, blank is global and multiple is explicitly shared. The portable edge is User ↔ record; Airtable IDs are storage-specific. All business constraints are evaluated for one resolved user, not the whole family. See `user-scope.md`.


## Watchlist provenance

Wardrobe.Watchlist source identifies the original product. Outfits.Watchlist origins retains dependency history after purchase transfer. Shopping picks identifies currently unpurchased dependencies; Wardrobe Items, Warm layer and Insulation identify wardrobe pieces. One contextual outfit note and optional exclusive Locked/Reject judgment form the taste signals (model/taste.md). See model/watchlist.md for recommendation and promotion.

## Rejection boundaries

Feedback is stored on the relevant record, with scoped Decisions for history. Rejection is distinct from acquisition status, objective size, recommendation, and context notes. Rejecting a look does not reject its components; rejecting a piece or watchlist product does not reject or unlock a look. Only an explicit human judgment creates or changes feedback. See taxonomy.md §10 and job 5.
