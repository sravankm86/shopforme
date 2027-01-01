/** One state per item and per outfit, stored once (items.state, outfits.state), so every screen, check and assistant
 *  tool agrees on it (Dec 30 rule, stored since Jan 1, audit step 3).
 *  Item: new or kept (in Shop, to buy), owned (in the wardrobe), found (an older find waiting on a kept outfit), or
 *  removed. A removed item's state_reason says why: a wardrobe reason, or Hidden for a Shop item.
 *  Outfit: new, kept or hidden; hidden_by says who hid it: you (Hide), or the app (an item left, or below the bar). */
export type ItemState = 'new' | 'kept' | 'owned' | 'found' | 'removed';
export type OutfitState = 'new' | 'kept' | 'hidden';
export type HiddenBy = 'you' | 'app';
/** Why an owned item left the wardrobe. */
export const REMOVED_STATUSES = ['Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'] as const;
export type RemovedReason = (typeof REMOVED_STATUSES)[number];
/** The reason a Shop item was hidden. */
export const SHOP_HIDDEN = 'Hidden';
export const ITEM_STATES: readonly ItemState[] = ['new', 'kept', 'owned', 'found', 'removed'];
export const OUTFIT_STATES: readonly OutfitState[] = ['new', 'kept', 'hidden'];

type WithState = { state: ItemState | string; stateReason?: string | null };

export function itemState(i: WithState): ItemState {
  return (ITEM_STATES as readonly string[]).includes(i.state) ? (i.state as ItemState) : 'owned';
}
/** In Shop: not owned yet, not hidden. */
export const inShop = (i: WithState) => { const s = itemState(i); return s === 'new' || s === 'kept'; };
/** A Shop-side item, hidden ones included: what used to be stage "watchlist". */
export const shopSide = (i: WithState) => { const s = itemState(i); return s === 'new' || s === 'kept' || s === 'found' || (s === 'removed' && i.stateReason === SHOP_HIDDEN); };
/** Not owned yet (to buy or found). */
export const toBuy = (i: WithState) => { const s = itemState(i); return s === 'new' || s === 'kept' || s === 'found'; };

export function outfitState(o: { state: OutfitState | string }): OutfitState {
  return (OUTFIT_STATES as readonly string[]).includes(o.state) ? (o.state as OutfitState) : 'new';
}
const hiddenOutfit = (o: { state: string }) => outfitState(o) === 'hidden';
export function hiddenBy(o: { state: string; hiddenBy?: string | null }): HiddenBy | null {
  return hiddenOutfit(o) ? (o.hiddenBy === 'you' ? 'you' : 'app') : null;
}
/** The same test as toBuy, on a state that may be missing (an item that isn't loaded). */
export const isToBuyState = (s: string | null | undefined) => s === 'new' || s === 'kept' || s === 'found';
