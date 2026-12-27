import { z } from 'zod';

// Dec 27 (his words): "Every time an item is added, there is a workflow where we need to ensure that the right images are
// added to the item. Atleast one of these images should be a clean photo of the individual item. Preferably, this should
// come from the catalogue. If not, you have to generate this photo based on the catalogue pictures. This clean image is
// used in the collages."
// One small call looks at the item's photos and the catalog's photos and picks a clean one. When none is clean, Muse makes
// one from them (1 cent). The chosen photo is kept on the item (collage_cutout_url = /api/media/<id>) and collages use it.

export const CLEAN_PICK_VERSION = 'clean-pick-v2';
export const MAX_CLEAN_CANDIDATES = 6;

export const CleanPickSchema = z.object({
  clean: z.number().int().describe('The number of the first clean photo (1-based), or 0 when none is clean.'),
});

export function cleanPickPrompt(item: { name: string; category: string; color: string }, count: number) {
  return {
    system: 'You check product photos for a wardrobe app. Answer only from what you see.',
    prompt: [
      `The ${count} attached photos, numbered 1 to ${count} in order, are of one item: ${item.name}${item.color ? `, ${item.color}` : ''} (${item.category}).`,
      'A clean photo shows this one item alone and whole: no person, no body part, no mannequin, no other clothing, not a close-up of fabric, on a plain or simple background. A flat lay, a hanger shot or a ghost-mannequin shot is clean. A small watermark or label in a corner is fine.',
      'Choose a clean photo whenever there is one: a new photo is made only when none is clean, and it can change the colour.',
      'Give the number of the first clean photo, or 0 when none is clean.',
    ].join('\n'),
  };
}

export function cleanMusePrompt(item: { name: string; category: string; color: string }) {
  return `Make a clean catalog product photo of this exact ${item.category.toLowerCase().replace(/s$/, '')}: ${item.name}${item.color ? `, ${item.color}` : ''}. ` +
    'Show only this one item, whole and centered, facing the front, as a flat lay or ghost-mannequin shot on a plain light grey background. ' +
    'Keep its exact colour, pattern, fabric, buttons, logos and proportions from the reference photos. No person, no mannequin, no other clothing, no text.';
}

/** The media id kept as the item's clean photo, from collage_cutout_url ("/api/media/<id>"). */
export function cleanMediaId(collageCutoutUrl: string | null | undefined): string | null {
  const m = /^\/api\/media\/([0-9a-f-]{36})$/i.exec((collageCutoutUrl ?? '').trim());
  return m ? m[1] : null;
}
export const cleanMediaUrl = (id: string) => `/api/media/${id}`;

/** A picked number maps back to a candidate, or null when none is clean or the answer is out of range. */
export function pickedCandidate<T>(candidates: readonly T[], clean: number): T | null {
  return Number.isInteger(clean) && clean >= 1 && clean <= candidates.length ? candidates[clean - 1] : null;
}
