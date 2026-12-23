// Dec 23 (tryon-v2.4): Sravan's ask, "simply pass on the past 3 generation/regeneration attempts
// along with the context. only share attempts with notes." Each try-on of an outfit gets the
// person's notes from its last 3 noted attempts, with the items and "How it's worn" lines used
// then, so a note from an earlier redo is not forgotten. Attempts without a note or tag are skipped.
//
// Dec 23 (tryon-v2.5, his ask: "add the last redo photos along with the notes. If only one photo is
// redone, add that. If both are redone, add both"): the photos of the newest noted attempt also go
// to Muse, after the reference and garment photos, labelled as the attempt to correct, not copy.
// The 10-image cap drops them first. Cost is unchanged: Muse charges per image made.

/** The line that tells Muse what each input image is, once the cap has been applied. */
export function tryonImageGuide(counts: { references: number; garments: number; previous: number; previousLayers: string[] }): string {
  if (!counts.previous) return '';
  const who = counts.references ? `${counts.references} reference photo${counts.references === 1 ? '' : 's'} of the person` : 'no reference photo';
  const which = counts.previousLayers.length === 1
    ? counts.previousLayers[0] === 'Warm' ? ' (the photo with the warm layer)' : ' (the photo without the warm layer)'
    : counts.previousLayers.length > 1 ? ' (both photos)' : '';
  const n = counts.previous;
  return `IMAGES, in order: ${who}, then ${counts.garments} garment photo${counts.garments === 1 ? '' : 's'}, then the last ${n === 1 ? 'image, which is' : `${n} images, which are`} the previous attempt${which} that the newest note above is about. ` +
    `Use ${n === 1 ? 'it' : 'them'} only to see what to correct. Never copy a face, body or any mistake from ${n === 1 ? 'it' : 'them'}: the person comes from the reference photos and the clothing from the garment photos.`;
}

export interface TryonAttemptSnapshot {
  createdAt: Date | string;
  inputSnapshot: unknown;
  /** ai_runs.id, so the attempt's photos can be found. */
  runId?: string;
}

export interface TryonAttempt {
  at: Date;
  runIds: string[];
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
      if (row.runId && !last.runIds.includes(row.runId)) last.runIds.push(row.runId);
      for (const p of pieces) if (!last.pieces.includes(p)) last.pieces.push(p);
      for (const w of wear) if (!last.wear.includes(w)) last.wear.push(w);
      continue;
    }
    noted.push({ at, runIds: row.runId ? [row.runId] : [], layers: layer ? [layer] : [], note, tags, pieces, wear });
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
