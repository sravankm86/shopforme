/** How an item moves between states (Jan 1, audit step 3: the app writes the one state directly).
 *  Every write that changes an item's state goes through itemTransition, so the side effects are the same on
 *  every screen and for every assistant: keeping starts the price watch, buying dates the purchase, and an item
 *  that leaves (hidden in Shop, or retired from the wardrobe) hides its outfits for the app. */
import { itemState, REMOVED_STATUSES, SHOP_HIDDEN, type ItemState } from './item-state.ts';

export const RETIRE_STATUSES = REMOVED_STATUSES;
/** Every reason a removed item can carry. */
export const REMOVED_REASONS = [...REMOVED_STATUSES, SHOP_HIDDEN] as const;

type Existing = { state: string; stateReason?: string | null; priceCents?: number | null; purchasedOn?: string | null };
type Patch = { state?: ItemState; stateReason?: string; priceCents?: number | null; purchasedOn?: string | null };
export type ItemTransition = {
  from: ItemState;
  to: ItemState;
  set: { state?: ItemState; stateReason?: string; keptPriceCents?: number | null; purchasedOn?: string; rejectionReasons?: never[] };
  /** A Shop item moved into the wardrobe. */
  bought: boolean;
  /** A Shop item was kept. */
  kept: boolean;
  /** The item left: hidden in Shop or retired from the wardrobe. Its outfits are hidden for the app. */
  left: boolean;
  /** A Shop item was hidden (a taste signal). */
  hiddenInShop: boolean;
};

const shopSideState = (s: ItemState) => s === 'new' || s === 'kept' || s === 'found';

export function itemTransition(existing: Existing, patch: Patch, today = new Date().toISOString().slice(0, 10)): ItemTransition {
  const from = itemState(existing);
  const to = patch.state ?? from;
  const set: ItemTransition['set'] = {};
  if (to !== from) set.state = to;
  if (to === 'removed') {
    const reason = patch.stateReason
      ?? (from === 'removed' ? existing.stateReason ?? '' : shopSideState(from) ? SHOP_HIDDEN : 'Passed on');
    if (reason !== (existing.stateReason ?? '') || to !== from) set.stateReason = reason;
  } else if (from === 'removed' || (existing.stateReason ?? '') !== '') {
    set.stateReason = '';
  }
  if (to === 'kept' && from !== 'kept') set.keptPriceCents = patch.priceCents !== undefined ? patch.priceCents : existing.priceCents ?? null;
  if ((to === 'new' || to === 'removed') && from === 'kept') set.keptPriceCents = null;
  const bought = to === 'owned' && shopSideState(from);
  if (bought && !existing.purchasedOn && patch.purchasedOn === undefined) set.purchasedOn = today;
  if (from === 'removed' && to !== 'removed') set.rejectionReasons = [];
  const left = to === 'removed' && from !== 'removed';
  return { from, to, set, bought, kept: to === 'kept' && from !== 'kept', left, hiddenInShop: left && shopSideState(from) };
}

/** Where an item goes when its removal is undone: a Shop item back to New, a wardrobe item back in use. */
export function restoreState(stateReason: string | null | undefined): ItemState {
  return stateReason === SHOP_HIDDEN ? 'new' : 'owned';
}
