/** Dec 26 (his words): "where can i config ... Maximize for using unused items" and "Owned or not should be a config".
 *  Two per-profile switches under Settings > Profile and limits > How the stylist picks. Both are off unless he turns
 *  them on. They live in users.profile.stylist, so no new column is needed. */
export interface StylistPrefs { preferUnused: boolean; suggestToBuy: boolean }

export function stylistPrefs(profile: unknown): StylistPrefs {
  const p = profile && typeof profile === 'object' ? (profile as Record<string, unknown>).stylist : null;
  const s = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
  return { preferUnused: s.preferUnused === true, suggestToBuy: s.suggestToBuy === true };
}

/** Dec 26 (his words): "Let's add inspirations in the settings ... tag an occasion that they prefer to wear it for.
 *  This will go as an into any outfit generation but we need to figure out a smart way to avoid blowing up costs".
 *  Each photo is read once into a note. A Generate sends at most MAX_NOTES notes per occasion, newest first: the ones
 *  tagged with that occasion, then untagged ones (any occasion). Photos are never sent with a Generate. */
export interface InspirationNote { scenarioIds: string[]; note: string; createdAt: string | Date }
export const MAX_INSPIRATION_NOTES = 3;

export function inspirationNotesFor(list: readonly InspirationNote[], scenarioId: string, max = MAX_INSPIRATION_NOTES): string[] {
  const time = (x: InspirationNote) => new Date(x.createdAt).getTime() || 0;
  const usable = list.filter((x) => x.note.trim());
  const tagged = usable.filter((x) => x.scenarioIds.includes(scenarioId)).sort((a, b) => time(b) - time(a));
  const any = usable.filter((x) => !x.scenarioIds.length).sort((a, b) => time(b) - time(a));
  return [...tagged, ...any].slice(0, max).map((x) => x.note.replace(/\s+/g, ' ').trim().slice(0, 240));
}

/** Dec 27: a photo saved again keeps one row. Untagged means any occasion, so it stays untagged; a new occasion is
 *  added to a tagged photo; saving it with no occasion changes nothing. */
export function mergeInspirationTags(existing: readonly string[], incoming: readonly string[]): string[] {
  if (!existing.length || !incoming.length) return [...existing];
  return [...new Set([...existing, ...incoming])];
}
