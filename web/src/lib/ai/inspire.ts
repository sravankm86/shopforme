import { z } from 'zod';

/** Dec 25 (Add outfits, his words: "Someone can just upload 3/4 images and write a text and generate an outfit").
 *  One cheap vision read per photo: what the look is (for the stylist's note) and which of the
 *  person's own items appear in it (so those items fill their tiles). The photo itself is not stored. */
export const INSPIRE_PROMPT_VERSION = 'inspire-v1';

export interface InspireItem { id: string; name: string; category: string; layer: string; color: string }

export const InspireSchema = z.object({
  look: z.string().describe('one short sentence: the kinds of clothes, colours and how dressy the look is'),
  owned: z.array(z.string()).describe('codes of listed items that clearly appear in the photo, usually empty'),
});

export function inspirePrompt(items: InspireItem[]) {
  const list = items.slice(0, 150).map((it, i) => `c${i + 1} ${it.name}${it.color ? `, ${it.color}` : ''} (${it.category})`).join('\n');
  return {
    system: 'You read one photo for a family wardrobe stylist. Describe only clothing. Never describe a face, body or person, and never guess age or identity.',
    prompt: [
      'Describe the outfit in the photo in one short sentence: the kinds of clothes, their colours, and how dressy it is (casual, smart or dressy).',
      'If the photo shows one of the listed items itself (the same garment, not just a similar one), give its code under owned. Most photos show none.',
      list ? `Their items:\n${list}` : 'They have no items yet.',
    ].join('\n\n'),
  };
}

/** Codes back to item ids, at most one item per kind of slot, and the look trimmed to one line. */
export function decodeInspire(raw: z.infer<typeof InspireSchema>, items: InspireItem[]) {
  const byCode = new Map(items.slice(0, 150).map((it, i) => [`c${i + 1}`, it]));
  const seenKinds = new Set<string>();
  const owned: string[] = [];
  for (const code of raw.owned) {
    const it = byCode.get(String(code).trim().toLowerCase());
    if (!it) continue;
    const kind = it.layer === 'Shoes' || it.category === 'Shoes' ? 'shoes' : it.layer === 'Warm' || it.layer === 'Dress Jacket' ? 'layer' : it.category === 'Pants' || it.category === 'Shorts' ? 'bottom' : it.category === 'Accessories' ? 'extra' : 'top';
    if (seenKinds.has(kind)) continue;
    seenKinds.add(kind);
    owned.push(it.id);
  }
  const look = raw.look.replace(/\s+/g, ' ').trim().slice(0, 240);
  return { look, owned };
}
