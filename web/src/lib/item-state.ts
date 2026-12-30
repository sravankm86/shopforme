/** Dec 30 (simplicity audit, his "make all the above changes"): one state per item and per outfit, worked out in one
 *  place from the saved fields, so every screen, check and assistant tool agrees on it.
 *  Item: New or Kept (to buy), Owned, Found (an older find waiting on a kept outfit), or Removed.
 *  Outfit: New, Kept or Hidden. */
export type ItemState = 'new' | 'kept' | 'owned' | 'found' | 'removed';
export type OutfitState = 'new' | 'kept' | 'hidden';
export const REMOVED_STATUSES = ['Returned', 'Worn out', 'Outgrown', 'Passed on', 'Out of style'] as const;

export function itemState(i: { stage: string; status: string; decision?: string | null; isRejected?: boolean }): ItemState {
  if (i.isRejected || i.decision === 'Passed' || i.stage === 'archived' || (REMOVED_STATUSES as readonly string[]).includes(i.status)) return 'removed';
  if (i.stage === 'watchlist') return i.status === 'Unconfirmed' ? 'found' : i.decision === 'Liked' ? 'kept' : 'new';
  return 'owned';
}

export function outfitState(o: { isLocked?: boolean; isRejected?: boolean; isRetired?: boolean }): OutfitState {
  if (o.isRejected || o.isRetired) return 'hidden';
  return o.isLocked ? 'kept' : 'new';
}
