import { isHomeOccasion } from './home-occasion.ts';
/** The occasion a Shop item's automatic outfits are made for: the one asked for, else its first active tag, else the
 *  first active occasion that isn't Home (Home outfits leave out shoes and layers), else the first active one. */
export function autoOccasion(o: { wanted: string | null; tags: string[]; active: { id: string; slug: string }[] }): string | null {
  const ids = new Set(o.active.map((s) => s.id));
  if (o.wanted && ids.has(o.wanted)) return o.wanted;
  const tagged = o.active.find((s) => o.tags.includes(s.id));
  if (tagged) return tagged.id;
  if (o.tags.length) return null;
  return (o.active.find((s) => !isHomeOccasion(s)) ?? o.active[0])?.id ?? null;
}
