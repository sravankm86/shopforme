# PWA release verification

Use an isolated, clearly named QA profile, three synthetic pieces (shirt, pants, shoes), one test occasion with a target, one manually composed outfit and a synthetic watchlist product. Avoid actual shopping or paid model calls unless expressly authorized. Archive rather than delete the test profiles at the end.

| Area | Verify with live interaction and fresh read-back |
| --- | --- |
| Profile | Create, edit settings and persist after reload (including AI try-on mode Off/On demand); switch profiles; verify data isolation; archive and restore a test profile. |
| Wardrobe | Add and edit a piece, select the occasion, inspect metadata, upload and set primary photo, filter by status/category/occasion, reject with a reason and optional note, restore; read back correct data. Open the image/title (no View button); More opens Edit/Note, ordered Mark received; read-only detail allows photo selection. |
| Outfits | Create and edit composition/title, lock/unlock, ensure locked edits/rejection are blocked, save note, reject with Other and no notes, restore. Verify same outfit card and feedback from main gallery, Explore, piece detail and watchlist detail. Tap media/title on both regular and compact cards, swipe without opening, return to the same scroll position; verify Try on is outlined, Lock/Reject are icon-only, More lists Edit/Note and explains disabled actions. Tap a linked piece in detail. Confirm the try-on sheet without submitting paid jobs unless authorized. |
| Explore | Occasion cards show locked/target; unlocked, watchlist, and repeat-category drilldowns show appropriate records. A repeat is >2 distinct live outfits, not >=2. Back returns to origin and preserves filters. |
| Shopping | Add watchlist item, edit metadata/price/photos, lock/unlock, pass with optional note, undo, mark ordered then received, confirm the item is in the correct wardrobe bucket and original links remain. No retail purchase. Verify Evaluate, Pass/Undo, Lock/Unlock and More in Watchlist, Discovery and detail; check Mark purchased opens an explicit purchase-stage chooser, Edit/Note open the editor and retailer link works. Verify no product action accidentally changes linked outfit judgment. |
| Insights & inbox | Expand evidence; correct occasion only with clear evidence; accept/dismiss/resolve insight and check links; answer test question, verify response. |
| Activity | Reject requests lacking an active profile or required inputs. Submit safe connection test; observe queued → completed, reload, check timestamps and zero model tokens. Cancel a delayed synthetic queued run; ensure no background model call even if a stale event is delivered. Test duplicate request handling and clear errors from failed dispatch. |
| Layout | Desktop and narrow mobile widths, long item names, empty collections, actual iOS Safari/PWA and Android software keyboards: open the outfit editor, add a piece, type a query yielding many, exactly one and zero results while the keyboard remains open; tap the sole match and Done without dismissing the keyboard, verify draft and Save remain accessible, test rotation and keyboard dismissal. Check visual viewport panning, touch targets, photo carousel, return navigation and filter resets. |

## Worker health

1. Verify the Vercel deployment for the exact merged commit succeeds. `/api/health` reports only configuration presence; it cannot prove worker registration or credentials are valid.
2. On Inngest's existing Production environment inspect Apps and any unattached/failed sync details. Register the current production deployment's public `/api/inngest` endpoint through the existing integration. Do not disable deployment protection or expose signing keys to work around a sync error.
3. Check all six functions are registered and the endpoint belongs to the current deployment. Activity > Technical details > Test worker connection on a QA profile should complete with zero model tokens. Confirm corresponding run in Inngest. An event received with no execution is not an end-to-end pass.
4. Only after the registered worker is confirmed current, cancel stale queued test tasks rather than replaying old requests. Keep real historical tasks untouched unless the person instructs otherwise.

Record which live checks passed, which failed, which remain untested, the deployment commit, and the test command results. Do not conflate compilation with live end-to-end verification.
