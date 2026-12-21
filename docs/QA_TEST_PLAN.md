# ShopForMe QA Test Plan (Agent & Human Guide)

This guide enables any QA engineer or AI agent unfamiliar with ShopForMe to verify every user-facing workflow, AI job, and health endpoint end-to-end.

## Core Rules & Safety

1. **Use a dedicated QA profile** (switch via the top-left avatar -> **People** -> QA profile) before creating, retiring, or running paid AI jobs. Never delete or mutate real household members' items unless explicitly asked.
2. **No hard delete:** ShopForMe uses **Hide** (for outfits and Shop/watched items) and **Retire** (for owned wardrobe items). Hidden or retired entries must never appear in the active grids.
3. **Design principles to verify on every screen:**
   - **No AI verdicts** (no "Buy" / "No buy" recommendations on Shop items).
   - **No gaps** UI anywhere.
   - Copy says **items**, never "pieces".
   - Clean responsive layout at both **mobile (~390x844)** and **desktop (~1280x800)** viewports with zero horizontal overflow, console errors, or failed 5xx network requests.

---

## 1. Health & Admin Checks (Read-Only)

1. Open `/api/health`:
   - Confirm HTTP 200, `schemaReady: true`, all tables/views healthy, and `writeFailures.totalFailures === 0`.
2. Open `/api/metrics?view=cost` and `/api/metrics/scorecard`:
   - Confirm HTTP 200 with valid JSON and no SQL errors.
3. Open `/admin`:
   - Confirm page loads cleanly without JS/console errors, showing proposed eval cases with Approve/Reject controls and weekly count.

---

## 2. Outfits Tab

1. **Grid & Ordering:**
   - Confirm outfits are sorted **newest first** (highest outfit number at the top-left of the grid).
   - Confirm no hidden, retired, broken, or watchlist (tentative) outfits appear in the main grid.
   - Confirm kept/locked outfits display a heart indicator on the grid tile.
2. **Search, Weather & Occasion Filters:**
   - Toggle **Hot** (sun) and **Cold** (snow) weather chips; verify only weather-matching outfits appear.
   - Tap an occasion chip (and **More** overflow menu if >4 occasions exist); verify count matches displayed tiles.
   - Type a keyword in Search (item name, color, brand, or outfit name); verify live filtering and clearing.
3. **Outfit Viewer:**
   - Tap an outfit tile to open the full-screen viewer.
   - Swipe/click through slides: latest try-on(s), collage, and individual item slides (clicking an item opens its item viewer).
   - Confirm **More** menu -> **Copy link** copies `/?outfit=<id>` and shows `"Link copied"` toast.
   - Confirm opening `/?outfit=<id>` deep-links directly to that outfit viewer.
4. **Keep, Note & Hide:**
   - Tap **Keep** (heart): toggles immediately; kept state persists across reload.
   - Tap **Note**: add/edit styling note -> Save -> blue dot appears on Note action.
   - Tap **Hide**: pick a reason and submit -> sheet and viewer close **immediately**, `"Outfit hidden"` toast with **Undo** appears instantly (not delayed by network). Click **Undo** to restore and verify the outfit reappears cleanly.

---

## 3. Manual Outfit Create & Edit

1. Tap **Add** on the Outfits tab to open **New outfit** (or **Edit** inside an outfit viewer).
2. Pick items in **Top**, **Bottom**, **Shoes**, **Layer**, and **Extras** slots.
3. Verify any weather/occasion mismatch displays a clear non-blocking warning (human stays in full control and can still save).
4. Toggle **Try-on** off (to test without paid AI generation) and save -> confirm new outfit appears at the **top** of the Outfits grid.
5. Edit the test outfit, then **Hide** it to leave the QA profile clean.

---

## 4. Wardrobe Tab & Item Lifecycle

1. **Grid & Filters:**
   - Confirm only active owned/ordered items appear (no hidden/archived/watchlist items).
   - Verify Search, Weather chips, and Category filter chips work cleanly.
   - Confirm items without a photo show a clean name placeholder plus quick camera icon to add a photo.
2. **Item Viewer & Edit:**
   - Open an owned item -> verify details (brand, size, color, weather, category, layer) and linked outfits row.
   - Tap **Edit** -> modify a non-destructive field (e.g. color or note) -> Save -> verify persistence and revert.
3. **Retire & Undo Lifecycle (QA item only):**
   - Open a test item -> tap **Retire** -> pick a reason (e.g. `Returned`) -> confirm warning shows how many outfits will be removed -> submit.
   - Verify item disappears from Wardrobe AND linked outfits disappear from Outfits.
   - Click **Undo** on `"Item retired"` toast -> verify item and linked outfits restore cleanly.

---

## 5. Shop (Watchlist) Tab

1. Confirm only active watched items (`stage = 'watchlist'`, not hidden) appear, with product photos and price / was-price (strikethrough when on sale).
2. Toggle **New** and **Kept** filter chips.
3. Open a watched item:
   - Confirm **no AI verdict** (no Buy / No buy badge).
   - Swipe slides: product photo + up to 2 generated outfits pairing the watched item with owned items.
   - Tap **Keep** (heart): verify immediate `"Kept"` toast; tap again -> `"No longer kept"` toast.
   - Tap **Hide**: pick reason -> submit -> verify `"Item hidden"` toast appears **immediately**; inspect `/api/wardrobe?ui=2` and confirm BOTH the item and its 2 tentative outfits are excluded. Click **Undo** to confirm both restore.
   - Optional: Tap **To wardrobe** on a test watched item -> verify `"Added to wardrobe"` toast and item moves to Wardrobe tab.

---

## 6. AI Flows (Run on a QA Profile)

1. **Easy Add by Photo:**
   - Tap **Add** on Wardrobe or Shop -> attach a garment photo -> press send.
   - Verify upload succeeds via `/api/media/upload` (HTTP 201, no R2 CORS or `"Failed to fetch"` error), intake job completes, and Confirm Item form opens with AI-filled fields and photo attached.
   - Confirm **Notes** is empty (never `"Added via Easy Add"`).
   - Confirm **Size** is prefilled from the profile's saved sizes when the input didn't state a size, and no `"What size do you need?"` prompt appears when saved size exists.
2. **Easy Add by Product Link:**
   - Paste a live product URL (e.g. a jacket on sale) -> press send.
   - Verify product **photo** is downloaded into private R2 and displayed, current **price** and **was-price** are populated, **Notes** is empty, and **Size** is prefilled (matching store size range when available).
3. **Generate Outfits with Note & Anchor:**
   - Open **Generate outfits** -> choose Occasion, Weather, an Anchor item, count `3`, and a concrete note (e.g. `"Pair it with dark denim. Layers must come off easily indoors."`).
   - Verify loom indicator renders while running, new outfits land at the **top** of the grid, every outfit follows the note (dark denim + easy-off layers), and if repeat caps limit the result to fewer than requested, a toast states `"Made 2 of 3. Your repeat limits stopped the third."`.
4. **Find Items (Shopping Discovery):**
   - Open **Find items** -> pick Category (e.g. `Sweaters`), Brand, Budget, Occasion, Weather -> submit.
   - Verify returned picks match the profile's **audience/gender** (e.g. no girls' items for a boy profile), obey active `must` policies (e.g. no pullovers when easy-off layers are required), are **in stock**, show live verified **price / was-price**, and include product **photos**.
5. **Watchlist Outfits & Must-Policy Blocking:**
   - Add a compliant watched item -> verify it automatically gets its 2 best outfits (ignoring repeat caps).
   - Add a watched item that breaks an active `must` policy (e.g. a half-zip pullover on a profile requiring easy-off layers) -> verify the Shop item viewer shows the one-line rule explanation (e.g. `"Can't style this within your rules: it's a pullover."`) in place of outfits.
6. **Virtual Try-On & Fix:**
   - Open an outfit -> tap **Try on** -> **Fix** with a specific note (e.g. `"Leave the cardigan open so the shirt shows"`).
   - Verify the resulting image is **3:4 portrait** (never 16:9 landscape), follows the fix note, and appears **first** (primary thumbnail in the viewer and on the Outfits grid tile).

---

## 7. Settings, People & Tasks

1. Open top-left avatar -> **People** -> verify profile switching resets filters and reloads cleanly.
2. Open **Questions** -> verify open questions can be answered or dismissed.
3. Open **Settings** -> verify profile sizes, brands, budgets, occasions, policies, reference photos (upload works via `/api/media/upload`), and **Tasks** (worker connection check + retry/cancel controls).
