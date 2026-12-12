# Jobs

Each job reads Config first. Each ends by updating the rows it touched.

## 1. Wardrobe sync

**When:** daily, or when asked.

1. Search email since "Email sync last checked" for orders, shipments, returns and refunds from the brands in the Brands table and other stores the person uses.
2. Add new items as Unconfirmed. Mark returned or refunded items. Follow the Airtable-wins rule in AGENTS.md.
   When you add an item's photo, follow the photo rule in data-model.md.
3. Update "Email sync last checked".

## 2. Outfits and gaps

**When:** after a wardrobe or scenario change.

1. Read every rejected outfit (Reject ticked) and its reason first. Don't suggest those combinations again, and avoid what the reasons point to (a piece, a colour pairing, a fit, a fabric) in new outfits.
   Then read every Good outfit. Keep them as they are, and use what they share (pieces, pairings, colours, fits) as models for new outfits. Outfits with neither tick are okay-ish: keep them, but change them when that helps coverage or a rule. Never tick Good or Reject yourself.
2. For each scenario, build up to 10 outfits (or the cap the scenario's own goals give, for a scenario worn every day) from Kept and Unconfirmed items. Items can be reused across scenarios. Follow the scenario's goals and the quality preferences doc, and note in the outfit when a piece may be outgrown.
3. Never delete a rejected outfit. It stays as feedback. Replace it with a new outfit if the scenario drops below what's useful.
4. Where a scenario lacks a good outfit, add or update a Gap with the missing piece and size. Don't force an outfit that doesn't fit the scenario.

## 3. Picks

**When:** a gap is Open, a favourite brand sends a deal email, the person names a site to scan, or the person asks.

1. Search favourite brands first, then close matches.
2. Respect Budget Rules and the quality preferences doc. Use the Sizes table for children.
3. Add 2 to 3 picks per gap to the Shopping Shortlist, with price, link, image and one line on why.
4. Set the gap to Picks ready.

## 4. Decisions

The person swipes on the page. A like is a shortlist decision only. It never buys anything. Record Decision, pass reason and date.
