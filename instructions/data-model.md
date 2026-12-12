# Data model

Each person's Airtable base has these tables. Names can differ slightly; match by purpose.

| Table | Purpose | Key fields |
| --- | --- | --- |
| My Wardrobe | Items bought and their status | Item, brand, category, size, colour, price, order date, Status (Kept, Returned, Return started, Unconfirmed) where the base has it, photo, product link |
| Dressing Scenarios | Occasions the person enters | Name, climate (season or temperature range), formality, goals, constraints |
| Outfits | Combinations of owned items | Wardrobe items, scenarios, images, rating (Love, OK, No), Good (tick if liked), Reject (tick if strongly disliked), Reject reason |
| Style DNA | Inspiration and likes or dislikes | Reference image, what I like, what I dislike, scenario |
| Gaps | Missing pieces per scenario | Scenario, missing piece, size needed, priority, Status (Open, Picks ready, Filled, Dropped), picks |
| Shopping Shortlist | Candidate products | Product, brand, price, link, image, gap, Decision (Liked, Passed), pass reason, decided on |
| Brands | Favourite brands and where to find deals | Brand, favourite, website, deal email sender, source (Stated or Inferred) |
| Budget Rules | Spending limits | Rule, limit, period, notes |
| Sizes | Current sizes (mainly for children) | Category, size, source |
| Purchase History, Returns & Refunds | Transactions, when kept separately | Order, date, amount, status |
| Discrepancy Log | Conflicts between email and Airtable | What, email date, row date, resolution |
| Config | Settings and links | Key, value, URL |

## Outfit review states

The person reviews outfits and marks each one in one of three ways:

- **Good** ticked: they like it.
- **Reject** ticked: they strongly dislike it, with the reason in Reject reason.
- **Neither** ticked: okay-ish, no strong opinion.

Good and Reject are never both ticked. Only the person ticks them.

## Dressing scenarios

Make one scenario per real situation. Its climate and constraints decide what fits. When two scenarios dress the same way, for example indoors at a set temperature whatever the season, merge them into one instead of splitting by weather.

## Wardrobe photos

The first photo of a wardrobe item is the one collages show, so it must show only the item.

- Pick the retailer's product-only image: a flat lay, a hanger shot, or the item on a plain background.
- Never use a model or lifestyle shot as the first photo when the product page has a product-only one.
- Keep other photos after it. If no product-only image exists, keep what is there and say so.
- Use only images from the retailer's own product page. Never post the person's own photos anywhere public.

## Config keys

| Key | Meaning |
| --- | --- |
| Quality preferences doc | URL of the Drive doc on fabrics, fit, care and what to avoid |
| Picks per gap max | Most picks to offer for one gap (default 3) |
| Email sync last checked | Date emails were last read into the wardrobe |
| Swipe page | URL of the person's swipe page |
