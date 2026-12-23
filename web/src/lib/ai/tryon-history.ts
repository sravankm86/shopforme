// Dec 23 (tryon-v2.4): Sravan's ask, "simply pass on the past 3 generation/regeneration attempts
// along with the context. only share attempts with notes." Each try-on of an outfit gets the
// person's notes from its last 3 noted attempts, with the items and "How it's worn" lines used
// then, so a note from an earlier redo is not forgotten. Attempts without a note or tag are skipped.
//
// Text only, no earlier photos: Muse takes at most 10 input images, which reference photos and
// garments already fill, and an earlier attempt's photo would teach the model that attempt's
// mistakes (a drifted face, a front tuck). Cost is unchanged: Muse charges per image made.

export interface TryonAttemptSnapshot {
  createdAt: Date | string;
  inputSnapshot: unknown;
}

export interface TryonAttempt {
  at: Date;
  layers: string[];
  note: string;
  tags: string[];
  pieces: string[];
  wear: string[];
}

const MAX_NOTE = 400;
/** One redo makes one run per photo with the same note; runs this close together are one attempt. */
const SAME_ATTEMPT_MS = 5 * 60 * 1000;

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

/** The last `limit` attempts that carry a note or tag, oldest first. */
export function notedTryonAttempts(rows: TryonAttemptSnapshot[], limit = 3): TryonAttempt[] {
  const noted: TryonAttempt[] = [];
  const sorted = [...rows].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  for (const row of sorted) {
    const s = (row.inputSnapshot ?? {}) as Record<string, unknown>;
    const note = str(s.fixNote).slice(0, MAX_NOTE);
    const tags = strList(s.fixTags);
    if (!note && !tags.length) continue;
    const at = new Date(row.createdAt);
    const layer = str(s.layer);
    const pieces = Array.isArray(s.pieces)
      ? (s.pieces as { name?: unknown }[]).map((p) => str(p?.name)).filter(Boolean)
      : [];
    const wear = strList(s.wear);
    const last = noted[noted.length - 1];
    if (
      last &&
      last.note === note &&
      last.tags.join('|') === tags.join('|') &&
      at.getTime() - last.at.getTime() <= SAME_ATTEMPT_MS
    ) {
      if (layer && !last.layers.includes(layer)) last.layers.push(layer);
      for (const p of pieces) if (!last.pieces.includes(p)) last.pieces.push(p);
      for (const w of wear) if (!last.wear.includes(w)) last.wear.push(w);
      continue;
    }
    noted.push({ at, layers: layer ? [layer] : [], note, tags, pieces, wear });
  }
  return noted.slice(-limit);
}

/** Prompt text for the earlier attempts, or '' when there are none. */
export function tryonHistoryBlock(attempts: TryonAttempt[]): string {
  if (!attempts.length) return '';
  const lines = attempts.map((a, idx) => {
    const photo = a.layers.length === 1 ? (a.layers[0] === 'Warm' ? ' (photo with the warm layer)' : ' (base photo)') : '';
    const parts = [`Attempt ${idx + 1}${idx === attempts.length - 1 ? ', newest' : ''}${photo}:`];
    if (a.pieces.length) parts.push(`garments then: ${a.pieces.join(', ')}.`);
    if (a.wear.length) parts.push(`worn then: ${a.wear.join(' ')}`);
    if (a.tags.length) parts.push(`issues flagged: ${a.tags.join(', ')}.`);
    if (a.note) parts.push(`person's note: "${a.note}"`);
    return parts.join(' ');
  });
  return (
    '\n\nEARLIER ATTEMPTS ON THIS OUTFIT (the person\'s notes on past try-ons, oldest first). ' +
    'Their notes still apply to this image, unless a newer note, the current request or the garments listed above say otherwise. ' +
    'When two notes disagree, the newest one wins. Do not copy anything else from the earlier attempts.\n' +
    lines.join('\n')
  );
}
