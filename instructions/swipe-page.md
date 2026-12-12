# Swipe page

A simple mobile web page for daily decisions.

- Shows one card at a time from the Shopping Shortlist where Decision is empty.
- Each card: image, product, brand, price, the gap it fills and one line on why.
- Swipe right = Liked. Swipe left = Passed, with an optional pass reason.
- Writes Decision, pass reason and decided-on date back to Airtable.
- Never buys anything. Buying needs the person's explicit yes in chat.
- One page serves one base. The base ID comes from the page's setup, not this repo.
- Product photos from other sites may not load inside the page; the card links to the product instead.
