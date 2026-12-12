# Jobs

Each job reads Config first. Each ends by updating the rows it touched.

## 1. Wardrobe sync

**When:** daily, or when asked.

1. Search email since "Email sync last checked" for orders, shipments, returns and refunds from the brands in the Brands table and other stores the person uses.
2. Add new items as Unconfirmed. Mark returned or refunded items. Follow the Airtable-wins rule in AGENTS.md.
3. Update "Email sync last checked".

## 2. Outfits and gaps

**When:** after a wardrobe or scenario change.

1. For each scenario, build outfits from Kept and Unconfirmed items.
2. Where a scenario lacks a good outfit, add or update a Gap with the missing piece and size.

## 3. Picks

**When:** a gap is Open, a favourite brand sends a deal email, the person names a site to scan, or the person asks.

1. Search favourite brands first, then close matches.
2. Respect Budget Rules and the quality preferences doc. Use the Sizes table for children.
3. Add 2 to 3 picks per gap to the Shopping Shortlist, with price, link, image and one line on why.
4. Set the gap to Picks ready.

## 4. Decisions

The person swipes on the page. A like is a shortlist decision only. It never buys anything. Record Decision, pass reason and date.
