# shopforme

Plain-language instructions for an AI agent that keeps a wardrobe up to date, builds outfits and finds the best buys to fill gaps. Any agent can follow them.

One copy of these instructions serves many people. Each person has their own Airtable base and their own Google Drive docs. Nothing personal lives here.

## Read in this order

1. [AGENTS.md](AGENTS.md): what the agent does and the rules it follows
2. [instructions/data-model.md](instructions/data-model.md): what each Airtable table is for
3. [instructions/daily-loop.md](instructions/daily-loop.md): the jobs and when each runs
4. [instructions/swipe-page.md](instructions/swipe-page.md): the web page for daily decisions

## Where things live

| What | Where |
| --- | --- |
| Instructions | This repo |
| Structured data (wardrobe, outfits, scenarios, gaps, picks, brands, budget, sizes) | The person's Airtable base |
| Unstructured context (quality preferences) | A Google Drive doc, linked from the base's Config table |

The `legacy/` folder holds the earlier ChatGPT setup notes. They are kept for reference only.
