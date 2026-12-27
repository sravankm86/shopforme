# Using the stylist from any assistant

The stylist is a context source and a system of record. Your assistant (Muse, Claude, ChatGPT or any other that takes a
custom connector) does the thinking on its own budget; the stylist makes no AI calls for these tools. It only checks and
stores what the assistant sends.

## Connect

1. In the assistant, add a custom connector with the address `https://<your stylist>/api/mcp`.
2. Sign in with the Google account you use for the stylist, pick the profile and press Allow. Anyone allowed into the stylist can connect; taking them off its sign-in list ends their access.

## Tools

| Tool | What it does |
| --- | --- |
| `get_profile` | Name, home, sizes, brands (favourite or avoid, per item type), budgets, occasions |
| `get_style_guide` | Their own rules, what the stylist has learned about their taste, the outfit rules, the allowed item fields |
| `list_outfits`, `get_outfit` | Outfits, kept or not, with photos |
| `list_wardrobe`, `list_shop` | Items they own, and items they are thinking of buying |
| `list_inspirations` | Outfit photos they love: the bar to aim for |
| `add_item` | Save one item with the details you filled in (read the product page yourself) |
| `add_outfit` | Save an outfit for one occasion from item ids |
| `list_photo_fixes`, `set_collage_photo` | Fix the photo collages use for an item: see [clean-photos.md](clean-photos.md) |
| `get_tryon_kit`, `save_tryon` | Make an outfit's try-on photos yourself with the app's exact prompt and photos: see [tryon.md](tryon.md) |
| `list_app_actions`, `use_app` | Everything else the app does: edit, hide, keep, show again, occasions, settings, brands, budgets, learnings |

Nothing can be deleted from the assistant: hiding is the way to remove, and it can be undone. New outfits are saved but not
kept until the person says so. No app action started from the assistant runs the stylist's own AI (no try-on, no automatic
outfits): the assistant does that work itself.

## Operating the app

1. Call `list_app_actions` for the actions and their fields.
2. Call `use_app` with `method`, `path` and `body`, for example `PATCH /api/outfits/<id>` with `{"isLocked": true}` to keep an outfit, or `{"isRejected": true}` to hide it.
3. Ask the person before you hide or change something they didn't ask about.

## Adding an item well

1. Open the product page yourself. Fill in name, category, layer, colour, size, weather (Hot, Cold or All), price and currency, and the link.
2. For `image_url`, pick the clearest photo of the item alone (see the clean photo rules in [clean-photos.md](clean-photos.md)).
3. Check the brands in `get_profile`: don't suggest a brand they avoid for that item type.

## Styling an outfit well

1. Read `get_style_guide` and `list_inspirations` first, then the occasion's kept outfits.
2. Use as many owned items as you can; an item to buy only when nothing owned reaches the bar.
3. Follow the outfit rules in the style guide. If `add_outfit` says a rule is broken, fix the outfit and try again.
