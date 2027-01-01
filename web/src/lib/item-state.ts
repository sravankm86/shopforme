/** One state per item and per outfit, so every screen, check and assistant tool agrees on it.
 *  Item: New or Kept (to buy), Owned, Found (an older find waiting on a kept outfit), or Removed.
 *  Outfit: New, Kept or Hidden (by you, or by the app when an item left or it fell below the bar).
 *  Jan 1 (audit step 3): the state is stored (items.state, outfits.state) and a database trigger keeps it in step with
 *  the older fields until they are dropped. Until then these work the state out from the older fields when a record has
 *  them, since screens change those first when you tap Hide or Keep, and read the stored state otherwise. */
export type ItemState = 'new' | 'kept' | 'owned' | 'found' | 'removed';
export type OutfitState = 'new' | 'kept' | 'hidden';
export const REMOVED_STATUSES = ['Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'] as const;

const ITEM_STATES: readonly string[] = ['new', 'kept', 'owned', 'found', 'removed'];
const OUTFIT_STATES: readonly string[] = ['new', 'kept', 'hidden'];

export function itemState(i: { state?: string | null; stage?: string; status?: string; decision?: string | null; isRejected?: boolean }): ItemState {
  if (i.stage === undefined && i.isRejected === undefined && i.state && ITEM_STATES.includes(i.state)) return i.state as ItemState;
  const status = i.status ?? '';
  if (i.isRejected || i.decision === 'Passed' || i.stage === 'archived' || (REMOVED_STATUSES as readonly string[]).includes(status)) return 'removed';
  if (i.stage === 'watchlist') return status === 'Unconfirmed' ? 'found' : i.decision === 'Liked' ? 'kept' : 'new';
  return 'owned';
}

export function outfitState(o: { state?: string | null; isLocked?: boolean; isRejected?: boolean; isRetired?: boolean }): OutfitState {
  if (o.isLocked === undefined && o.isRejected === undefined && o.isRetired === undefined && o.state && OUTFIT_STATES.includes(o.state)) return o.state as OutfitState;
  if (o.isRejected || o.isRetired) return 'hidden';
  return o.isLocked ? 'kept' : 'new';
}

/** Who hid an outfit: you (Hide), or the app (an item left the wardrobe, or it fell below the bar). */
export function hiddenBy(o: { hiddenBy?: string | null; isRejected?: boolean; isRetired?: boolean }): 'you' | 'app' | null {
  if (o.isRejected === undefined && o.isRetired === undefined) return o.hiddenBy === 'you' || o.hiddenBy === 'app' ? o.hiddenBy : null;
  return o.isRejected ? 'you' : o.isRetired ? 'app' : null;
}
