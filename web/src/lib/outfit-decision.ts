import { outfitState, type HiddenBy, type OutfitState } from './item-state.ts';
/** How an outfit moves between states (Jan 1, audit step 3). Keep and Hide are one state, so they can't both be on.
 *  A hide says who hid it: you (Hide, a taste signal) or the app (an item left). Leaving hidden clears the hide chips
 *  unless new ones are sent. No state in the patch leaves the state as it was. */
export function outfitTransition(
  existing: { state: string; hiddenBy?: string | null },
  patch: { state?: OutfitState; hiddenBy?: HiddenBy; rejectionReasons?: string[] },
) {
  const from = outfitState(existing);
  const to = patch.state ?? from;
  const set: { state?: OutfitState; hiddenBy?: HiddenBy | null; rejectionReasons?: string[] } = {};
  if (patch.state !== undefined) {
    set.state = to;
    set.hiddenBy = to === 'hidden' ? patch.hiddenBy ?? 'you' : null;
    if (to === 'kept' || (from === 'hidden' && to !== 'hidden' && patch.rejectionReasons === undefined)) set.rejectionReasons = [];
  }
  const wasHiddenByYou = from === 'hidden' && existing.hiddenBy === 'you';
  return {
    from,
    to,
    set,
    kept: to === 'kept' && from !== 'kept',
    unkept: from === 'kept' && to !== 'kept',
    /** Hidden by you just now: a signal the stylist learns from. */
    hiddenByYou: to === 'hidden' && set.hiddenBy === 'you' && !wasHiddenByYou,
    /** Your hide was undone. */
    unhidden: wasHiddenByYou && to !== 'hidden',
  };
}
