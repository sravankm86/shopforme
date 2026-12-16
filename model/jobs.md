# Jobs

Every job the app lets a person do, and who does it: the person on a page, or
the agent in chat. Ids are for reference in chat and in the backlog.

## Getting dressed

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J1 | See looks for what I'm doing today | Outfits page | pick a scenario, then a weather band |
| J2 | See what to add when it's cool or cold | Outfits page | Cool shows the warm layer, Cold adds insulation, each folds |
| J3 | Refer to a look by number | Outfits page, chat | "#12" |
| J4 | See which pieces make a look | Outfits page | tap the collage for short names |
| J5 | Plan a trip or a week by weather | Outfits page, chat | set the band once; ask the agent for a packing list |

## Reviewing looks

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J6 | Keep a look I like | Outfits page | 👍 Good |
| J7 | Protect a look from changes | Outfits page | 🔒 Locked |
| J7a | Edit a look myself and have my edit win | Outfits page | ✏️ edit, Save sets Human override; later runs fit around it (R-L11) |
| J8 | Reject a look and say why | Outfits page | 👎 asks for the reason, then hides it |
| J9 | Leave a note on a look | Outfits page | 💬 |
| J10 | Get rejected looks rebuilt | chat | agent reads reasons, fixes, rebuilds (R-L7) |
| J11 | Retire looks without losing them | chat | agent sets Retired |

## Managing the wardrobe

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J12 | Add a piece by hand | Wardrobe page | form with photo, type, weather mode, scenarios |
| J13 | Add recent purchases from mail | chat | agent reads order mail, leaves out returns and other people's orders, adds pieces ([job 6](../jobs/06-build-wardrobe-from-orders.md)) |
| J14 | Mark a return or a piece I no longer wear | Wardrobe page or base | change Status; the piece leaves looks |
| J15 | Say where a piece may be worn | Wardrobe page | Scenario preference |
| J16 | Fix a piece's details | Wardrobe page | edit |
| J17 | Get photos and cut-outs for collages | chat | agent finds the product photo, writes crop and cut-out |

## Rules and scenarios

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J18 | Tell the agent how I dress for a scenario | chat | saved to that scenario's Constraints |
| J19 | Add a personal rule | chat | saved to Rules in my words, logged in Decisions |
| J20 | Add or rename a scenario | chat | agent updates Occasion, Scenario preference and Dressing Scenarios |
| J21 | Change weather thresholds or repeat limits | chat | saved in Config |

## Gaps and shopping

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J22 | See what's missing | Shopping page, chat | gaps with priority |
| J23 | See picks and the looks each would unlock | Shopping page | pick card with its tentative looks |
| J24 | Like or pass on a pick, with a reason | Shopping page | Decision, Pass reason |
| J25 | Buy a liked pick | chat | agent prepares the order; the person says yes before any payment |
| J26 | Turn a bought pick into live looks | chat | once Kept, agent moves it into looks, gap Filled |

## Keeping things right

| Id | Job | Where | How |
| --- | --- | --- | --- |
| J27 | Check the wardrobe for mistakes | chat | agent runs the integrity checks in data-model.md and logs mismatches |
| J28 | Move a person to a new version | chat | agent follows airtable-mapping.md and a migration file |
| J29 | Set up a new person | chat | agent follows airtable-mapping.md, "Standing up a new person's base" |
