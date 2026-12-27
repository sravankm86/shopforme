import assert from 'node:assert/strict';
import test from 'node:test';
import { TriggerSchema, buildTriggerPayload, restoreTriggerFromPayload } from './agent-trigger.ts';
import { outfitPromptV2 } from './ai/prompts.ts';
import { inspirationNotesFor, mergeInspirationTags, stylistPrefs } from './stylist-prefs.ts';
import { withKeptOccasions, type GuardItem, type GuardOutfit } from './validation.ts';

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

test('a find started for a Generate that fell short keeps its batch, and old clients may still send the switches', () => {
  const batchId = '00000000-0000-4000-8000-000000000777';
  const find = buildTriggerPayload(TriggerSchema.parse({ userId: USER_ID, job: 'discover_shopping', scenarioId: SC, batchId, note: 'x' })) as Record<string, unknown>;
  assert.equal(find.batchId, batchId);
  const back = restoreTriggerFromPayload({ userId: USER_ID, job: 'discover_shopping', retryRunId: '00000000-0000-4000-8000-000000000999' }, find);
  assert.equal(back.data?.batchId, batchId);
  const old = buildTriggerPayload(TriggerSchema.parse({ userId: USER_ID, job: 'build_outfits', scenarioId: SC, count: 2, inspired: true, suggestToBuy: true })) as Record<string, unknown>;
  assert.equal(old.inspired, true);
  assert.equal(old.suggestToBuy, undefined);
});

test('a photo saved again keeps one row: a tagged photo gains the new occasion, an untagged one stays any occasion', () => {
  assert.deepEqual(mergeInspirationTags([SC], [SC2]), [SC, SC2]);
  assert.deepEqual(mergeInspirationTags([SC], [SC]), [SC]);
  assert.deepEqual(mergeInspirationTags([], [SC]), []);
  assert.deepEqual(mergeInspirationTags([SC], []), [SC]);
});

test('an item in a kept outfit counts for that outfit occasion; untagged items and hidden outfits are left alone', () => {
  const tagged = items.map((i) => (i.id === SHOES ? { ...i, scenarioIds: [SC2] } : i.id === PANTS ? { ...i, scenarioIds: [SC2] } : i));
  const outfits: GuardOutfit[] = [
    { id: 'k', scenarioId: SC, isLocked: true, items: [{ itemId: SHOES, role: 'base' }, { itemId: TEE, role: 'base' }] },
    { id: 'h', scenarioId: SC, isLocked: true, isRejected: true, items: [{ itemId: PANTS, role: 'base' }] },
  ];
  const out = withKeptOccasions(tagged, outfits);
  assert.deepEqual(out.find((i) => i.id === SHOES)?.scenarioIds, [SC2, SC]);
  assert.deepEqual(out.find((i) => i.id === PANTS)?.scenarioIds, [SC2]);
  assert.deepEqual(out.find((i) => i.id === TEE)?.scenarioIds, []);
  const p = outfitPromptV2(ctx({ guardItems: out, guardOutfits: [] }), { count: 2 });
  assert.match(p.prompt, /White Sneakers/);
  assert.doesNotMatch(outfitPromptV2(ctx({ guardItems: tagged, guardOutfits: [] }), { count: 2 }).prompt, /White Sneakers/);
});

test('the bar: all inspirations for the occasion and the kept outfits lead, unused items come next', async () => {
  const { BAR_NOTES } = await import('./ai/prompts.ts');
  const inspirations = Array.from({ length: 10 }, (_, i) => ({ scenarioIds: [SC], note: 'look ' + i, createdAt: '2026-12-2' + (i % 10) }));
  const p = outfitPromptV2(ctx({ inspirations, preferUnused: true }), { count: 2 });
  assert.match(p.prompt, /THE BAR for this occasion/);
  assert.equal((p.prompt.match(/^- look \d/gm) ?? []).length, BAR_NOTES);
  assert.match(p.prompt, /UNUSED NEXT/);
  assert.doesNotMatch(p.prompt, /USE UNUSED FIRST/);
});
