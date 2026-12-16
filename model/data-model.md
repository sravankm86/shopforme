# Data model

Database-neutral. Each entity lists its fields with a neutral type. The
machine-readable copy is [data-model.json](data-model.json); the Airtable
names and types are in [airtable-mapping.md](airtable-mapping.md).

Neutral types: `text`, `long_text`, `number`, `integer`, `money` (amount +
currency), `date`, `datetime`, `bool`, `url`, `email`, `enum(...)`,
`set(...)` (many values from a list), `ref(Entity)` (one link),
`refs(Entity)` (many links), `images`, `auto_number`.

One database (one Airtable base) per person. Nothing personal goes into the
shared repo.

## Core entities

### Piece (Airtable: My Wardrobe)

| Field | Type | Req | Notes |
| --- | --- | --- | --- |
| item | text | yes | product name as sold |
| brand | text | | |
| category | text or enum | | Tops, Bottoms, Shorts, Outerwear, Shoes... ([taxonomy](taxonomy.md#2-garment-category-field-category)) |
| color | text | | |
| size | text | | |
| photos | images | | first image drives the collage |
| layer | enum(Base, Warm, Insulation, Shoes) | yes | field name `Type` in Airtable |
| weather_mode | enum(All, Hot, Cold) | yes | |
| scenario_preference | set(Scenario names) | | empty = any (R-S1) |
| status | enum(Unconfirmed, Kept, Return started, Returned, Worn out, Outgrown, Passed on) | yes | only Kept goes in live looks |
| short_name | text | yes | 2-3 words, brand + color + type |
| fabric | text | | fabric composition |
| care | long_text | | |
| retailer | text | | |
| order_number | text | | |
| purchase_date | date | | |
| price_paid | money | | |
| product_url | url | | |
| notes | long_text | | |
| collage_crop | text | | `x,y,w,h;blend;accent` |
| collage_cutout | long_text | | outline path for the cut-out |
| looks | refs(Look) | | inverse of Look.pieces |
| looks_as_warm | refs(Look) | | inverse of Look.warm_layer |
| looks_as_insulation | refs(Look) | | inverse of Look.insulation |

### Look (Airtable: Outfits)

| Field | Type | Req | Notes |
| --- | --- | --- | --- |
| number | auto_number | yes | stable "#N" |
| name | text | | optional; the page shows #N |
| occasion | enum(Scenario names) | yes | one scenario |
| pieces | refs(Piece) | yes | Base and Shoes pieces |
| warm_layer | refs(Piece) | | Warm pieces |
| insulation | refs(Piece) | | Insulation pieces |
| shopping_picks | refs(ShoppingPick) | | set = tentative look |
| scenario | ref(Scenario) | | link to the scenario row |
| good | bool | | model look |
| locked | bool | | never changed by the agent |
| human_override | bool | | set when a person saves an edit; only the person clears it (R-L11) |
| reject | bool | | hidden |
| reject_reason | long_text | | also holds written notes |
| retired | bool | | hidden, kept |
| rating | enum | | legacy |
| notes | long_text | | |
| images | images | | optional photo of the look worn |

Derived, never stored: look_mode, fits_band(band), base_kind, look_kind
(Live/Tentative/Broken). See [ontology.md](ontology.md#derived-concepts).

### Scenario (Airtable: Dressing Scenarios)

| Field | Type | Req | Notes |
| --- | --- | --- | --- |
| name | text | yes | canonical or person-specific |
| frequency | text | | how often |
| climate | text | | where and when |
| formality | text | | |
| goals | long_text | | |
| constraints | long_text | | the person's own words; binding (R-S3) |
| target_looks | integer | | how many live looks to keep |
| looks | refs(Look) | | |
| gaps | refs(Gap) | | |

### Gap (Airtable: Gaps)

| Field | Type | Req | Notes |
| --- | --- | --- | --- |
| gap | text | yes | short title |
| scenarios | refs(Scenario) | | |
| missing_piece | long_text | | what to look for |
| layer | enum(Base, Warm, Insulation, Shoes) | | |
| weather_mode | enum(All, Hot, Cold) | | |
| size_needed | text | | for growing kids |
| priority | enum(High, Medium, Low) | | |
| status | enum(Open, Picks ready, Filled, Dropped) | yes | |
| picks | refs(ShoppingPick) | | |
| notes | long_text | | |

### ShoppingPick (Airtable: Shopping Shortlist)

| Field | Type | Req | Notes |
| --- | --- | --- | --- |
| product | text | yes | |
| brand | text | | |
| category | text | | |
| color | text | | |
| size | text | | |
| price | money | | or text + currency |
| product_url | url | | |
| images | images | | |
| layer | enum | | `Type` in Airtable |
| weather_mode | enum | | |
| scenario_preference | set | | |
| short_name | text | | |
| collage_crop | text | | |
| collage_cutout | long_text | | |
| style_score | number | | |
| reason | long_text | | why it fits |
| status | text | | availability as last checked |
| last_checked | date | | |
| gaps | refs(Gap) | | |
| looks | refs(Look) | | tentative looks it unlocks |
| decision | enum(Liked, Passed) | | |
| pass_reason | long_text | | |
| decided_on | date | | |

## Person context entities

| Entity | Airtable table | Fields |
| --- | --- | --- |
| Setting | Config | key (text), value (text), url, notes. Keys in [person-settings](../templates/person-settings.md) |
| Rule | Rules | rule_id, statement, strength enum(Must, Limit, Prefer), scope enum, category enum, occasions, weather_bands, condition, requirement, parameters (json), scenarios refs, pieces refs, source enum(Person stated, Agent inferred), source_quote, source_date, status enum(Active, Proposed, Superseded, Retired), supersedes ref(Rule). See [rule-framework.md](rule-framework.md) |
| Decision | Decisions | decision, date, kind enum, reason (their words), looks/pieces/picks/rules refs, made_by enum(Person, Agent on person's ask), recorded_by (text). Append-only |
| Question | Questions | question, status enum(Open, Answered, Dropped), asked_on, why_it_matters, pieces/looks refs, answer, answered_on |
| Term | Terms | term, facet enum, definition, range, order, icon, aliases, maps_to, retired (bool), source_quote |
| StyleReference | Style DNA | title, image, likes, dislikes, scenarios |
| Brand | Brands | name, tier/fit notes, sizes, avoid (bool) |
| BudgetRule | Budget Rules | category, max price, notes |
| SizeProfile | Sizes | category, size, as of date, notes (kids: update as they grow) |
| Purchase | Purchase History | order, retailer, date, items, amount (optional) |
| Return | Returns & Refunds | order, item, status, refund (optional) |
| Discrepancy | Discrepancy Log | what, source, found on, resolved (bool) |

## Minimal set to run the app

Piece, Look, Scenario, Rule, Decision, Question and Term are required. Gap and ShoppingPick turn on
the Shopping page. The rest are context for the agent.

## Integrity checks (run after any bulk change)

1. Every live look passes the constraints in
   [ontology.md](ontology.md#constraints-what-makes-a-valid-look).
2. No piece is over its repeat limit (R-R1, R-R2).
3. Every Kept piece has layer, weather_mode and short_name.
4. Every Open gap names a scenario and a layer.
5. No Locked look changed since the last check.
6. No Human override look changed, retired or rebuilt by a run, and the repeat
   count put its pieces first (R-L11, R-R6).
