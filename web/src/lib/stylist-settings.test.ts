import assert from 'node:assert/strict';
import test from 'node:test';
import { TriggerSchema, buildTriggerPayload, restoreTriggerFromPayload } from './agent-trigger.ts';
import { outfitPromptV2 } from './ai/prompts.ts';
import { inspirationNotesFor, stylistPrefs } from './stylist-prefs.ts';
import type { GuardItem, GuardOutfit } from './validation.ts';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const SC = '00000000-0000-4000-8000-000000000010';
const SC2 = '00000000-0000-4000-8000-000000000011';
const TEE = '00000000-0000-4000-8000-000000000101';
const PANTS = '00000000-0000-4000-8000-000000000102';
const SHOES = '00000000-0000-4000-8000-000000000103';
const POLO = '00000000-0000-4000-8000-000000000105';
const items: GuardItem[] = [
  { id: TEE, stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Navy Tee', color: 'Navy' },
  { id: POLO, stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Green Polo', color: 'Green' },
  { id: PANTS, stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Khaki Chinos', color: 'Khaki' },
  { id: SHOES, stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'White Sneakers', color: 'White' },
];
const scenarios = [
  { id: SC, name: 'Outings', slug: 'outings', weatherBand: 'Both', brief: '', targetOutfits: 10, repeatCap: 3, isActive: true },
  { id: SC2, name: 'Events', slug: 'events', weatherBand: 'Both', brief: '', targetOutfits: 10, repeatCap: 3, isActive: true },
];
const used: GuardOutfit[] = [{ id: 'o1', scenarioId: SC, items: [{ itemId: TEE, role: 'base' }, { itemId: PANTS, role: 'base' }, { itemId: SHOES, role: 'base' }] }];
const ctx = (extra: Record<string, unknown> = {}) => ({ guardItems: items, shortNameById: new Map(items.map((i) => [i.id, i.name ?? ''])), guardOutfits: used, scenarios, targetScenarioId: SC, repeatCapOverall: 5, repeatExemptCats: ['Shoes'], policies: [], ...extra });

test('the two stylist switches are off unless the profile turns them on', () => {
  assert.deepEqual(stylistPrefs({}), { preferUnused: false, suggestToBuy: false });
  assert.deepEqual(stylistPrefs(null), { preferUnused: false, suggestToBuy: false });
  assert.deepEqual(stylistPrefs({ stylist: { preferUnused: true, suggestToBuy: 'yes' } }), { preferUnused: true, suggestToBuy: false });
});

test('a Generate gets at most 3 notes: that occasion first, newest first, then untagged ones', () => {
  const at = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString();
  const list = [
    { scenarioIds: [SC], note: 'old outing', createdAt: at(1) },
    { scenarioIds: [SC], note: 'new outing', createdAt: at(5) },
    { scenarioIds: [SC2], note: 'event look', createdAt: at(6) },
    { scenarioIds: [], note: 'any occasion', createdAt: at(7) },
    { scenarioIds: [], note: '   ', createdAt: at(8) },
    { scenarioIds: [], note: 'older any', createdAt: at(2) },
  ];
  assert.deepEqual(inspirationNotesFor(list, SC), ['new outing', 'old outing', 'any occasion']);
  assert.deepEqual(inspirationNotesFor(list, SC2), ['event look', 'any occasion', 'older any']);
});

test('the prompt carries saved inspiration notes as text, only for their occasion', () => {
  const inspirations = [{ scenarioIds: [SC], note: 'Navy shirt, khaki pants, white sneakers; casual', createdAt: '2026-12-26' }, { scenarioIds: [SC2], note: 'Blazer and loafers; dressy', createdAt: '2026-12-26' }];
  const p = outfitPromptV2(ctx({ inspirations }), { count: 2 });
  assert.match(p.prompt, /LOOKS THEY LOVE for this occasion[^\n]*\n- Navy shirt, khaki pants, white sneakers; casual/);
  assert.doesNotMatch(p.prompt, /Blazer and loafers/);
  assert.doesNotMatch(outfitPromptV2(ctx(), { count: 2 }).prompt, /LOOKS THEY LOVE/);
});

test('use unused items first marks items in no outfit and lists them first', () => {
  const p = outfitPromptV2(ctx({ preferUnused: true }), { count: 2 });
  assert.match(p.prompt, /USE UNUSED FIRST/);
  assert.match(p.prompt, /Green Polo, Green[^\n]*\[unused\]/);
  assert.doesNotMatch(p.prompt, /Navy Tee[^\n]*\[unused\]/);
  const tops = p.prompt.split('Tops:\n')[1].split('\n');
  assert.match(tops[0], /Green Polo/);
  assert.doesNotMatch(outfitPromptV2(ctx(), { count: 2 }).prompt, /\[unused\]|USE UNUSED FIRST/);
});

test('items to buy ride along only on a Generate started from a look photo', () => {
  const base = { userId: USER_ID, job: 'build_outfits' as const, scenarioId: SC, count: 2 };
  const noPhoto = buildTriggerPayload(TriggerSchema.parse({ ...base, suggestToBuy: true })) as Record<string, unknown>;
  assert.equal(noPhoto.suggestToBuy, undefined);
  const photo = buildTriggerPayload(TriggerSchema.parse({ ...base, inspired: true, suggestToBuy: true, preferUnused: true })) as Record<string, unknown>;
  assert.equal(photo.inspired, true);
  assert.equal(photo.suggestToBuy, true);
  assert.equal(photo.preferUnused, true);
  const back = restoreTriggerFromPayload({ userId: USER_ID, job: 'build_outfits', retryRunId: '00000000-0000-4000-8000-000000000999' }, photo);
  assert.equal(back.data?.inspired, true);
  assert.equal(back.data?.suggestToBuy, true);
});
