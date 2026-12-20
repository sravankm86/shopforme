# AI evals

**Full guide for running, reading and extending the evals: [EVALS.md](EVALS.md).**

Offline evals for the app's Gemini features, run on an invented toddler wardrobe (`fixtures/`), never on household data.

- `run.ts <plan.json>`: runs each entry in the plan and writes `results/<stamp>-<label>.json` plus one line per run in `results/SUMMARY.md`.
- `variants.ts`: the feature implementations under test. `v1` is what shipped before this work.
- `checks.ts`: deterministic taste checks built from the user's outfit feedback.
- CI: `.github/workflows/ai-evals.yml` runs the plan on every push that changes `plan.json` on a `claude/**` branch, using the `GEMINI_API_KEY` repository secret, and commits results back.

Quality bars (agreed 2026-12-20):

| Feature | Bar |
| --- | --- |
| Easy Add | >=95% field accuracy, zero invented size/price |
| Build outfits | >=90% first-pass rule pass, >=3 new looks per run when the wardrobe allows, >=80% taste pass |
| Judge watchlist | >=85% agreement with labels, 100% No buy on clear duplicates |
| Discover shopping | >=90% of picks link to the real product page at the right price, none made up |
| Try-on | image returned >=95% of the time (quality judged by a person) |

Costs are estimates from `src/lib/ai/gemini.ts` PRICES (paid tier, read 2026-12-20) and count thinking tokens, which the shipped token log left out.
