/**
 * Outfit names follow their items unless the person typed one.
 * An empty name means "follow the items": the app shows the item names, so it renames itself on every change.
 */

/** The label the app shows for an item, the same rule as the UI's itemLabel. */
export function itemNameLabel(item: { shortName?: string | null; name?: string | null }): string {
  return ((item.shortName || item.name || '').replace(/^Untitled piece$/i, 'Untitled item')) || 'Untitled item';
}

/** Longest outfit name the app stores. */
export const OUTFIT_NAME_MAX = 120;

/** Fit a name in OUTFIT_NAME_MAX characters, cutting at a word and ending with an ellipsis. */
export function clampOutfitName(name: string | null | undefined): string {
  const n = (name ?? '').replace(/\s+/g, ' ').trim();
  if (n.length <= OUTFIT_NAME_MAX) return n;
  const cut = n.slice(0, OUTFIT_NAME_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return (space > OUTFIT_NAME_MAX * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:·—-]+$/, '') + '…';
}

/** The name the app derives from an outfit's items (first three, as the grid shows them). */
export function autoOutfitName(labels: string[]): string {
  return clampOutfitName(labels.filter(Boolean).slice(0, 3).join(' · '));
}

/**
 * True when the current name was not typed by the person, so it should follow the items.
 * Empty names, names that match the old items' derived name, and names an AI or an import
 * wrote on a look nobody has edited by hand all follow the items.
 */
export function nameFollowsItems(name: string | null | undefined, oldLabels: string[], lastUpdatedBy: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n) return true;
  if (n === autoOutfitName(oldLabels)) return true;
  return lastUpdatedBy !== 'Manual';
}

/** True when the set of items (and their roles) changed. */
export function itemsChanged(before: { itemId: string; role: string }[], after: { itemId: string; role: string }[]): boolean {
  const key = (e: { itemId: string; role: string }) => e.role + ':' + e.itemId;
  const a = new Set(before.map(key)), b = new Set(after.map(key));
  if (a.size !== b.size) return true;
  for (const k of a) if (!b.has(k)) return true;
  return false;
}
