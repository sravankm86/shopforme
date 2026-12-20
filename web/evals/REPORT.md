# AI features: eval report (2026-12-20, free tier)

All numbers come from the synthetic toddler wardrobe in `fixtures/` (54 pieces, 4 occasions). Costs are paid-tier list prices
(ai.google.dev pricing page, read 2026-12-20) applied to measured tokens, thinking tokens included. "Est." marks costs for models this
free-tier key cannot call (2.5 models are refused for new keys; Pro has no free quota), extrapolated from measured token counts.

## Status in production (read-only check, 2026-12-20)
- All 5 AI runs since Dec 19 are still `queued`; the Inngest worker never picks them up (`/api/inngest` answers 401). Infra, not AI code.
- Shipped defaults would fail once the worker runs: `gemini-2.5-flash` / `gemini-2.5-pro` are refused for new keys, and
  `gemini-2.5-flash-image-preview` no longer exists.
- Logged tokens left out thinking tokens (`@ai-sdk/google` 1.x reports `candidatesTokenCount` only), so the cost shown in Settings understated spend.

## Results

| Feature | Version / model | Quality | Cost per call |
| --- | --- | --- | --- |
| Easy Add | v1 / 2.5 Flash (shipped) | refused for new keys | ~$0.003 est. |
| | v1 / 3.1 Flash-Lite | 98.3% fields; copied an injected size; blank currency crashed the job | $0.0003 |
| | **v2 / 3.1 Flash-Lite** | **99.4% fields, 0 invented values** | **$0.0004** |
| Build outfits | v1 / 2.5 Pro (shipped) | refused for new keys | ~$0.05 est. (+ repair call) |
| | v1 / 3 Flash | 90-100% first-pass valid; copied a wrong ID | $0.017 |
| | v1 / 3.1 Flash-Lite | 95% first-pass valid; copied a wrong ID | $0.0038 |
| | v2 / 3 Flash | 100% first-pass valid, 100% taste hard-pass | $0.015 |
| | **v2 / 3.1 Flash-Lite** | **100% first-pass valid, 5 looks/run, 100% taste hard-pass, 92.5% clean** | **$0.0008** |
| Judge watchlist | v1 / 2.5 Pro (shipped) | refused for new keys | ~$0.04 est. |
| | v1 / 3.1 Flash-Lite | 68.8% agreement, 75% No buy on duplicates | $0.0025 |
| | **v2 / 3.1 Flash-Lite** | **80-94% agreement across runs, 100% No buy on duplicates, looks 90-100% valid** | **$0.0005** |
| Discover shopping | v1 and v2 | not testable: Google Search has no free quota | v2 est. $0.06-0.09 (search fee dominates) |
| Try-on | shipped id | model id no longer exists | 3.1 Flash Image $0.045 (0.5K) - $0.067 (1K) |

Watchlist misses left are cases where the label itself is debatable (rain boots, a second white sneaker, a grey fleece against a
"warm coat" gap, medium-wash jeans against a "dark jeans" gap). Sravan's labels in the "Stylist evals: watchlist labels" sheet replace mine.
The outfit taste checks pass for every model, so they don't separate models on looks; a pairwise judge or a human spot-check is the next step there.

## What changed (v2)
- Short codes (p7, s2) instead of UUIDs, decoded in code: ~9x fewer input tokens, no ID-copy errors.
- Build outfits: catalog prefiltered per occasion in code (tags, weather, remaining repeat capacity), explicit outfit formula,
  deterministic set/one-piece repair, no second repair call. New shape guard rejects two tops, missing bottom, padded sets, two shoes.
- Judge watchlist: check fields (duplicate, budget, policy, gap) before the verdict; owned pieces of the same kind listed first;
  open gaps matched to the candidate's category in code; look pieces listed per occasion.
- Easy Add: rules for price units, sale prices, layers and weather; page text treated as data; brand hints from the wardrobe;
  Product JSON-LD read from the page; "null" strings and blank currency cleaned.
- Discover shopping: one grounded call with JSON output, grounding redirects resolved, picks kept only when the link lands on the
  brand's product page; page title and price snapshotted at check time.

## Further cost ideas (not yet built)
1. Skip the model when code can answer: shop pages with complete Product JSON-LD need no Easy Add call; exact duplicates
   (dedupe match, or same kind and colour) get an instant No buy.
2. Batch API (50% off) for jobs nobody waits on, like a nightly shopping or outfit refresh.
3. Put stable text first (rules, then the wardrobe catalog) so Gemini's implicit caching discounts repeat calls.
4. Cache shopping searches per gap for a few days; the search fee ($14 per 1,000 queries) is most of a discovery run.
5. Try-on at 0.5K for previews and only when the outfit's pieces change (the signature already exists).
6. A daily spend cap per household, read from the activity log, now that logged tokens are accurate.
