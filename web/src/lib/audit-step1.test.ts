import assert from 'node:assert/strict';
import test from 'node:test';
import { isHomeOccasion } from './home-occasion.ts';
import { explainCappedOut } from './empty-generate.ts';
import { outfitPromptV2 } from './ai/prompts.ts';
import { preflightCandidates, type GuardItem, type GuardOutfit } from './validation.ts';

const S = '00000000-0000-4000-8000-0000000000a1';
const items: GuardItem[] = [
  { id: 'i1', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Blue Tee', color: 'Blue' },
  { id: 'i2', stage: 'owned', status: 'Kept', category: 'Shorts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Cotton Shorts', color: 'Navy' },
  { id: 'i3', stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Sneakers', color: 'White' },
];
const scen = (slug: string, name: string) => [{ id: S, name, slug, weatherBand: 'Both' as const, brief: '', targetOutfits: 2, repeatCap: 2, isActive: true }];
const input = (slug: string, name: string, outfits: GuardOutfit[] = []) => ({
  guardItems: items, shortNameById: new Map(items.map((i) => [i.id, i.name ?? ''])), guardOutfits: outfits,
  scenarios: scen(slug, name), targetScenarioId: S, repeatCapOverall: 5, repeatExemptCats: ['Shoes'], policies: [],
});

test('Dec 31: one test for home; "At home" (at-home) counts', () => {
  for (const v of ['home', 'at-home', 'At home', 'at_home', { slug: 'at-home', name: 'At home' }, { slug: 'x', name: 'Home' }]) assert.equal(isHomeOccasion(v), true, JSON.stringify(v));
  for (const v of ['homecoming', 'office', { slug: 'hot-outing', name: 'Hot, outing' }, null]) assert.equal(isHomeOccasion(v), false, JSON.stringify(v));
});

test('Dec 31: an at-home occasion is dressed as home (no shoes asked, no-shoe looks pass)', () => {
  const p = outfitPromptV2(input('at-home', 'At home'), { count: 2 });
  assert.match(p.prompt, /home look;/);
  assert.doesNotMatch(p.prompt, /Sneakers/);
  const gate = preflightCandidates(items, [], [{ scenarioId: S, scenarioSlug: 'at-home', items: [{ itemId: 'i1', role: 'base' }, { itemId: 'i2', role: 'base' }] }], { overall: 5, perScenario: { [S]: 2 }, exemptCategories: ['Shoes'] });
  assert.equal(gate.accepted.length, 1);
});

test('Dec 31: no hidden per-occasion total; repeat limits are named when they empty the list', () => {
  const full: GuardOutfit[] = [1, 2].map((n) => ({ id: 'o' + n, scenarioId: S, items: [{ itemId: 'i1', role: 'base' }, { itemId: 'i2', role: 'base' }, { itemId: 'i3', role: 'base' }] }));
  // Two live outfits already meet the old target of 2; the planner still asks for more.
  const p = outfitPromptV2(input('outing', 'Outing', full), { perScenario: 3 });
  assert.equal(p.requested, 3);
  assert.deepEqual(p.cappedOut.map((c) => c.itemId).sort(), ['i1', 'i2']);
  const why = explainCappedOut({ made: 0, asked: 3, capped: p.cappedOut, items: items.map((i) => ({ id: i.id, label: i.name ?? '', weatherMode: i.weatherMode })), occasion: 'Outing' });
  assert.equal(why?.cause, 'cap');
  assert.equal(why?.itemId, 'i1');
  assert.match(why?.text ?? '', /Blue Tee is already in 2 outfits in Outing, and your limit is 2 an occasion/);
});
