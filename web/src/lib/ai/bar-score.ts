import { z } from 'zod';

// Dec 27 (his words): "I have added enough inspiration images. I want to understand the ways in which i can get my
// outfits closer to that. Every generate outfit is a way to get there." After a Generate, one small call scores each new
// outfit against the bar (the inspirations and kept outfits for its occasion) and names what would close the gap.
// Outfits that score 2 or less are retired before he sees them, keeping at least the best one.

// Dec 30 (his words): "No match with the inspiration should not be considered as low score. Comparison is not relevant
// there." An outfit that no look on the bar is like (another style, dressiness or kind of outfit) gets no score: it is
// neither shown a score nor retired.
export const BAR_SCORE_VERSION = 'bar-score-v2';
export const WEAK_SCORE = 2;

export const BarScoreSchema = z.object({
  scores: z.array(z.object({
    id: z.string().describe('The outfit id, as given.'),
    comparable: z.boolean().describe('True only when at least one look on the bar is the same kind of outfit (similar style, dressiness and pieces), so comparing makes sense. False when none is.'),
    score: z.number().int().min(1).max(5).describe('1 = far from the bar, 5 = could stand beside the looks they love.'),
    gap: z.string().describe('What would bring it closer, in under 12 plain words, naming a piece or change. Empty when the score is 5.'),
  })),
});
export type BarScores = Record<string, { s: number; g: string }>;

export interface BarOutfit { id: string; occasion: string; items: string[] }
export interface BarOccasion { occasion: string; loved: string[]; kept: string[][] }

export function barScorePrompt(outfits: BarOutfit[], bars: BarOccasion[], photoCount: number) {
  const system = 'You are a personal stylist checking new outfits against what this person loves. Be strict and specific. ' +
    'Judge only style: dressiness, palette, fit, proportion and the kind of pieces. Ignore whether the items are owned.';
  const prompt = [
    ...bars.map((b) => [
      `## The bar for ${b.occasion}`,
      b.loved.length ? `Looks they love:\n${b.loved.map((l) => `- ${l}`).join('\n')}` : '',
      b.kept.length ? `Outfits they kept:\n${b.kept.slice(0, 8).map((k) => `- ${k.join(' + ')}`).join('\n')}` : '',
    ].filter(Boolean).join('\n')),
    photoCount ? `The ${photoCount} attached photo${photoCount === 1 ? ' is a look' : 's are looks'} they love.` : '',
    '## New outfits to score',
    ...outfits.map((o) => `- id ${o.id} (${o.occasion}): ${o.items.join(' + ')}`),
    'For every outfit, first say whether any look on the bar is the same kind of outfit. If none is, set comparable to false: a different style is not a low score. Only when comparable, score it from 1 to 5 against the bar for its occasion and give the gap.',
  ].filter(Boolean).join('\n\n');
  return { system, prompt };
}

/** Which outfits to retire: those at or below the weak score, but never all of them. Keeps the best one when all are weak. */
export function weakOutfits(scores: BarScores, ids: string[]): string[] {
  const scored = ids.filter((id) => scores[id]);
  const weak = scored.filter((id) => scores[id].s <= WEAK_SCORE);
  if (!weak.length || weak.length < ids.length) return weak;
  const best = [...scored].sort((a, b) => scores[b].s - scores[a].s)[0];
  return weak.filter((id) => id !== best);
}

export function toBarScores(raw: z.infer<typeof BarScoreSchema>, ids: string[]): BarScores {
  const out: BarScores = {};
  for (const r of raw.scores) {
    if (!ids.includes(r.id) || r.comparable === false) continue;
    out[r.id] = { s: Math.max(1, Math.min(5, Math.round(r.score))), g: r.score >= 5 ? '' : r.gap.trim().replace(/\s+/g, ' ').slice(0, 90) };
  }
  return out;
}
