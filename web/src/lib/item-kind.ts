/** Dec 30 (simplicity audit, his "make all the above changes"): one place says what kind of thing an item is.
 *  Every check, prompt, board slot and find reads its kind from here, from the saved category and layer. */
export type PieceKind = 'top' | 'bottom' | 'set' | 'onepiece' | 'shoes' | 'warm' | 'jacket' | 'accessory';
export type BoardSlot = 'Top' | 'Bottom' | 'Layer' | 'Shoes' | 'Extras';

export function pieceKind(category: string, layer: string): PieceKind {
  if (layer === 'Shoes' || category === 'Shoes') return 'shoes';
  if (layer === 'Warm') return 'warm';
  if (layer === 'Dress Jacket') return 'jacket';
  if (category === 'Pants' || category === 'Shorts') return 'bottom';
  if (category === 'Sets') return 'set';
  if (category === 'One-pieces') return 'onepiece';
  if (category === 'Accessories') return 'accessory';
  return 'top';
}

/** The board tile an item sits on. Outerwear sits on Layer even when saved as a base layer. */
export function boardSlot(category: string, layer: string): BoardSlot {
  const k = pieceKind(category, layer);
  if (k === 'shoes') return 'Shoes';
  if (k === 'accessory') return 'Extras';
  if (k === 'warm' || k === 'jacket' || category === 'Outerwear') return 'Layer';
  if (k === 'bottom') return 'Bottom';
  return 'Top';
}

/** Shoes and accessories: generated outfits that differ only in these count as the same outfit. */
export const isAccessoryKind = (category: string, layer: string) => {
  const k = pieceKind(category, layer);
  return k === 'shoes' || k === 'accessory';
};
