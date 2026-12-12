# Historical catalog and integration findings

This document preserves user-reported context from an earlier workspace. No underlying prototype, supplier research, or generated evidence was recovered in this checkout. These reports are not current verification.

## Reported prototype

TypeScript modules reportedly handled public-feed and JSON-LD/ProductGroup normalization, decimal-safe prices, per-variant observations, atomic local JSON persistence, single-writer locking, robots checks and source-access holds. Audit, refresh and Theory-proof scripts reportedly existed; type checking and 11 tests passed at that time.

Reported files included `src/catalog/{model,sources,shopify,structured,store,http,access}.ts`, `scripts/{audit,refresh,theory-proof}.ts`, `tests/{catalog,structured}.test.ts`, and `docs/{catalog-feasibility,milestones,source-selection}.md` plus `docs/source-matrix.csv`. Generated evidence was reportedly Git-ignored and may have existed only in the old snapshot.

Historical commands were `npm ci`, `npm run typecheck`, `npm test`, `npm run catalog:audit`, and `npm run catalog:theory-proof -- --from-evidence`. They cannot be run in this checkout without a recovered implementation and package manifest. Inspect scripts and permissions first if recovered.

## Reported observations — October 31, 2026

Network access reportedly worked after environment publication; all nine retailers' published sitemap locations were accessible. Wax London, Corridor NYC and Todd Snyder initially exposed public feeds. Accessible feeds and sitemaps did not establish unattended extraction permission or complete men's catalog coverage. Terms review led to ingestion holds. Two sampled Magnanni pages lacked usable product/price metadata; Nordstrom's homepage returned a non-product shell.

A bounded Theory proof reportedly normalized [Morvek Zip Jacket in Leather](https://www.theory.com/men/mens-outerwear/morvek-zip-jacket-in-leather/F0170411_001.html), black, at **historical USD 995.00**, with six SKU-level price/availability observations and source image URLs. Size labels, exact quantities, reference price and fabric percentages remained unknown. Replaying saved evidence reportedly avoided duplicates. None of these are current price/stock claims.

Only one brand was verified; the original requirement of real normalized products from at least two brands was **not passed**.

## Source-by-source historical restrictions

| Target | Historical finding, requiring current review |
| --- | --- |
| Wax London | Personal access allowed; copying/downloading restrictions left durable automation unresolved |
| Corridor NYC | Terms restricted crawling/scraping |
| Todd Snyder | Terms required authorization for automated/AI extraction |
| PAIGE | Extraction/monitoring restrictions |
| AG Jeans | Extraction/monitoring restrictions |
| Theory | Bounded personal-shopping page proof worked; recurring/full-catalog scope unestablished |
| Magnanni | No complete working product-data integration established |
| Nordstrom | No complete working product-data integration established |
| Bloomingdale's | Data-mining/extraction restrictions |

Consult current documentation before new collection. Do not bypass authentication or anti-bot controls. Supplier materials, if recovered, described candidates and questionnaires, not verified contracts or coverage.

## Future catalog contract

Capture retailer/brand, original product and variant IDs, URL, name, description/category/material, source image URLs and permitted storage references, currency/current price, separate compare-at price, raw color/size labels, source-reported availability, first seen/last checked, source and verification timestamps, and historical observations where available. Unknowns remain unknown. Separate offers by retailer; cross-retailer matches require evidence. A failed source request must not delete catalog records or imply sold out.

## Firecrawl — inactive

Earlier configuration reportedly named `FIRECRAWL_API_KEY` for `api.firecrawl.dev`. Codex credit checks and one scrape request returned HTTP 401, “Unauthorized: Invalid token,” despite a ready binding. A successful dashboard scrape established dashboard functionality, not working Codex authentication. The delivery/authentication issue was unresolved and credits have expired. Do not retry, purchase credits, request renewal, or enable it for current work.
