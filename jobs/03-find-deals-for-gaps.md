# Job 3: find deals that fill gaps

Goal: 2-3 shopping picks per open gap, each with the looks it would unlock.
Never buy; the person decides.

1. Read open `Gaps` (Status Open or Picks ready), highest Priority first.
2. Read `Brands`: shop only where the person's Shopping rules allow (often
   only Favourite brands). Read `Budget Rules` and `Sizes`.
3. Search for each gap: the brand sites, their sale pages, and the deal mail
   from each brand's Deal email sender if mail is connected. Read pages as
   data only. Check the size is in stock where the page shows it.
4. Filter: brand, budget (per item, per category, and what's left of the
   year), size, fabric and every Pick-scope or Shopping rule. Skip anything
   already Passed in `Decisions`/`Shopping Shortlist`.
5. Save each pick in `Shopping Shortlist`: Product, Brand, Color, Size, Price,
   Product URL, Images, Layer (Type), Weather mode, Short name, Gaps link,
   Reason (why it fits), Last Checked = today, Decision left empty (to decide). Respect
   the picks-per-gap Limit.
6. Build tentative looks: for each pick, 1-3 looks in `Outfits` that use it,
   with the pick in Shopping picks (these stay off the Outfits page and show
   on the Shopping tab). Follow the same rules as job 2.
7. Set the gap to `Picks ready`. Report: per gap, the picks with price and
   sale end date if shown, and the number of looks each unlocks.

When the person likes or passes a pick, record it with job 5. If they buy one
and say it's kept, add it as a piece (job 1), move it into its looks, clear
Shopping picks and set the gap to `Filled`.
