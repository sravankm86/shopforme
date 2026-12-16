# Person settings (Config table)

Everything specific to one person lives in their own base: settings in the
Config table, their rules in the Rules table (limits too, from version 3:
the limit keys below are only read when the Rules table has no Limit rule).
Nothing here is filled in; copy the keys into the person's Config table.

| Key | Example value | Used for |
| --- | --- | --- |
| person_name | the person's first name | how the agent addresses or names them |
| model_version | 2.0 | which version of this repo the base follows |
| relationship | self / child / partner | who manages the wardrobe |
| managed_by | the parent's name | for a child's base |
| order_email | the inbox that receives order mail | where the agent reads purchases (the address stays in the base, never in the repo) |
| order_senders | retailer names or domains to read | narrows the mail search |
| last_order_scan | a date | where the next order scan (job 6) starts |
| home_location | city | weather lookups |
| units | F or C | temperature units |
| band_hot_min | 70 | Hot band starts above this feels-like |
| band_pleasant_min | 60 | Pleasant band lower bound |
| band_cool_min | 45 | Cool band lower bound; below is Cold |
| limit_base_per_scenario | 2 | R-R1 |
| limit_base_overall | 4 | R-R1 |
| limit_warm_per_scenario | 2 | R-R2 |
| limit_warm_overall | 4 | R-R2 |
| target_looks_default | 10 | live looks to aim for per scenario (a scenario's Target looks wins) |
| scenarios | Home, Office, ... | the scenario names in use, in display order |
| size_tops, size_bottoms, size_shoes | M, 32x30, 10.5 | shopping; kids also keep a Sizes table with dates |
| budget_note | free text | shopping (details in Budget Rules) |
| interface_url | the interface page link | where the person opens the app |
| notes | free text | anything else |

Defaults: when a key is missing, the agent uses the value in
[../model/rules.md](../model/rules.md) and
[../model/data-model.json](../model/data-model.json).

## Personal rules

Add rules to the Style Rules table, one per row, in the person's own words,
with Kind (Hard or Preference), the scenarios it applies to, the source and the
date. Examples of the kind of rule that belongs there, not in this repo:
"half-sleeve tees only for workout", "no collar shirt under an overshirt",
"at home: shorts and a short-sleeve tee, cotton".
