/**
 * Jan 1 (his pick "the first 4 + no idle"): small pure helpers that keep the app from asking the server for the
 * same thing over and over. Kept free of React and the database so they can be tested on their own.
 */

export type SeenKind = 'look' | 'tryon_image' | 'pick';
export type SeenEvent = { kind: SeenKind; id: string };

/** One "seen" per tile per phone. A new try-on photo on the same outfit is a new thing to have seen. */
export const seenKey = (uid: string, kind: SeenKind, id: string, version = '') =>
  `${uid}:${kind}:${id}${version ? ':' + version : ''}`;

/** The newest output for each (kind, subject). Rows may come in any order. */
export function latestPerSubject<T extends { kind: string; itemId: string | null; outfitId: string | null; createdAt: Date | string }>(
  rows: readonly T[],
): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) {
    const subject = r.outfitId ?? r.itemId;
    if (!subject) continue;
    const key = r.kind + ':' + subject;
    const had = out.get(key);
    if (!had || new Date(r.createdAt).getTime() > new Date(had.createdAt).getTime()) out.set(key, r);
  }
  return out;
}

/** Keep the saved list of seen keys from growing forever: the newest ones stay. */
export function trimSeen(keys: readonly string[], max = 3000): string[] {
  return keys.length > max ? keys.slice(keys.length - max) : [...keys];
}

export type RunStatus = { id: string; status: string; body: string | null; finishedAt: string | null };

/** While tasks run, the app checks only their status. It reloads everything only when one of them changed. */
export function runsChanged(
  asked: readonly string[],
  known: ReadonlyMap<string, { status: string; body?: string | null }>,
  now: readonly RunStatus[],
): boolean {
  if (now.length < asked.length) return true;
  return now.some((r) => {
    const k = known.get(r.id);
    return !k || k.status !== r.status || (k.body ?? null) !== (r.body ?? null);
  });
}

/** Coming back to the app reloads it, but not twice within a few seconds. */
export const RETURN_RELOAD_GAP_MS = 5_000;
export const shouldReloadOnReturn = (lastLoadAt: number, now = Date.now()) => now - lastLoadAt >= RETURN_RELOAD_GAP_MS;

/** Pull down to refresh: how far the finger travels before letting go refreshes. */
export const PULL_THRESHOLD_PX = 64;
export const pullProgress = (dy: number) => Math.max(0, Math.min(1, dy / PULL_THRESHOLD_PX));
