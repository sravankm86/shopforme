import assert from 'node:assert/strict';
import test from 'node:test';
import { TriggerSchema, buildTriggerPayload, restoreTriggerFromPayload } from './agent-trigger.ts';
import { outfitPromptV2, skippedPieceKinds } from './ai/prompts.ts';
import { candidateFitsPicks, preflightCandidates, type GuardItem, type GuardOutfit } from './validation.ts';
import { wearFromKinds, wearKindOf } from './wear.ts';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const SC = '00000000-0000-4000-8000-000000000010';
const TEE = '00000000-0000-4000-8000-000000000101';
const PANTS = '00000000-0000-4000-8000-000000000102';
const SHOES = '00000000-0000-4000-8000-000000000103';
const CARDI = '00000000-0000-4000-8000-000000000104';
const items: GuardItem[] = [
  { id: TEE, stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [SC], name: 'Navy Tee', color: 'Navy' },
  { id: PANTS, stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [SC], name: 'Khaki Chinos', color: 'Khaki' },
  { id: SHOES, stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [SC], name: 'White Sneakers', color: 'White' },
  { id: CARDI, stage: 'owned', status: 'Kept', category: 'Sweaters', layer: 'Warm', weatherMode: 'Cold', isRejected: false, scenarioIds: [SC], name: 'Grey Cardigan', color: 'Grey' },
];
const scenarios = [{ id: SC, name: 'Play', slug: 'play', weatherBand: 'Both', brief: '', targetOutfits: 10, repeatCap: 3, isActive: true }];
const ctx = () => ({ guardItems: items, shortNameById: new Map(items.map((i) => [i.id, i.name ?? ''])), guardOutfits: [] as GuardOutfit[], scenarios, targetScenarioId: SC, repeatCapOverall: 5, repeatExemptCats: ['Shoes'], policies: [] });

test('trigger keeps several items, kinds to leave out and how things are worn', () => {
  const t = TriggerSchema.parse({ userId: USER_ID, job: 'build_outfits', scenarioId: SC, count: 2, anchorItemId: TEE, keepItemIds: [TEE, PANTS, PANTS], skipKinds: ['shoes'], wearKinds: { Shirts: { Tuck: 'Untucked' } } });
  const payload = buildTriggerPayload(t) as Record<string, unknown>;
  assert.deepEqual(payload.keepItemIds, [TEE, PANTS]);
  assert.deepEqual(payload.skipKinds, ['shoes']);
  assert.deepEqual(payload.wearKinds, { Shirts: { Tuck: 'Untucked' } });
  const back = restoreTriggerFromPayload({ userId: USER_ID, job: 'build_outfits', retryRunId: '00000000-0000-4000-8000-000000000999' }, payload);
  assert.equal(back.success, true);
  assert.deepEqual(back.data?.keepItemIds, [TEE, PANTS]);
  assert.deepEqual(back.data?.skipKinds, ['shoes']);
  assert.deepEqual(back.data?.wearKinds, { Shirts: { Tuck: 'Untucked' } });
  assert.equal(TriggerSchema.safeParse({ userId: USER_ID, job: 'build_outfits', count: 1, skipKinds: ['top'] }).success, false);
});

test('prompt requires every kept item and leaves out the kinds set to None', () => {
  const p = outfitPromptV2(ctx(), { count: 2, weather: 'Cold', anchorItemId: TEE, keepItemIds: [PANTS], skipKinds: ['shoes', 'warm'] });
  assert.match(p.prompt, /REQUIRED ANCHORS: every outfit MUST include all of/);
  assert.match(p.prompt, /LEAVE OUT .*no shoes.*no warm layer/);
  assert.doesNotMatch(p.prompt, /White Sneakers/);
  assert.doesNotMatch(p.prompt, /Grey Cardigan/);
  assert.deepEqual([...skippedPieceKinds(['warm'])].sort(), ['jacket', 'warm']);
  const one = outfitPromptV2(ctx(), { count: 1, weather: 'Hot', anchorItemId: TEE });
  assert.match(one.prompt, /REQUIRED ANCHOR:/);
  assert.doesNotMatch(one.prompt, /LEAVE OUT/);
});

test('a kept item is never left out, even when its kind is set to None', () => {
  const p = outfitPromptV2(ctx(), { count: 1, weather: 'Cold', anchorItemId: TEE, keepItemIds: [CARDI], skipKinds: ['warm'] });
  assert.match(p.prompt, /Grey Cardigan/);
});

test('candidates must hold every kept item and none of the left-out kinds', () => {
  const kind = (id: string) => ({ [TEE]: 'top', [PANTS]: 'bottom', [SHOES]: 'shoes', [CARDI]: 'warm' })[id];
  const look = (...ids: string[]) => ids.map((itemId) => ({ itemId }));
  assert.equal(candidateFitsPicks(look(TEE, PANTS), [TEE, PANTS], new Set(['shoes']), kind), true);
  assert.equal(candidateFitsPicks(look(TEE, SHOES), [TEE, PANTS], new Set(), kind), false);
  assert.equal(candidateFitsPicks(look(TEE, PANTS, SHOES), [TEE], new Set(['shoes']), kind), false);
  assert.equal(candidateFitsPicks(look(TEE, PANTS, CARDI), [CARDI], new Set(['warm']), kind), true);
});

test('preflight accepts a look with no shoes only when shoes were set to None', () => {
  const cand: GuardOutfit = { id: 'n', scenarioId: SC, items: [{ itemId: TEE, role: 'base' }, { itemId: PANTS, role: 'base' }] };
  const caps = { overall: 5, perScenario: { [SC]: 3 }, exemptCategories: ['Shoes'] };
  const strict = preflightCandidates(items, [], [cand], caps);
  assert.ok(strict.rejected[0]?.reasons.includes('missing_shoes'));
  const loose = preflightCandidates(items, [], [cand], caps, undefined, { allowNoShoes: true });
  assert.equal(loose.accepted.length, 1);
});

test('worn words apply to every item of that kind in the outfit', () => {
  const wi = (id: string, category: string, layer: string) => ({ id, name: id, shortName: id, category, layer, wearTraits: null });
  assert.equal(wearKindOf({ category: 'Sweaters', layer: 'Warm' }), 'Layers');
  const w = wearFromKinds([wi(TEE, 'Shirts', 'Base'), wi(PANTS, 'Pants', 'Base')], { Shirts: { Tuck: 'Untucked' }, Layers: { Front: 'Open' } });
  assert.deepEqual(w.items?.[TEE], { Tuck: 'Untucked' });
  assert.equal(w.items?.[PANTS], undefined);
  assert.deepEqual(wearFromKinds([], null), {});
});

test('a to-buy item joins the stylist list only when it is kept', () => {
  const BUY = '00000000-0000-4000-8000-000000000105';
  const withBuy = () => ({ ...ctx(), guardItems: [...items, { id: BUY, stage: 'watchlist', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [SC], name: 'Sage Linen Shirt', color: 'Sage' } as GuardItem] });
  const c = withBuy();
  assert.doesNotMatch(outfitPromptV2({ ...c, shortNameById: new Map(c.guardItems.map((i) => [i.id, i.name ?? ''])) }, { count: 1, weather: 'Hot' }).prompt, /Sage Linen Shirt/);
  const kept = outfitPromptV2({ ...c, shortNameById: new Map(c.guardItems.map((i) => [i.id, i.name ?? ''])) }, { count: 1, weather: 'Hot', anchorItemId: BUY });
  assert.match(kept.prompt, /Sage Linen Shirt.*\[REQUIRED ANCHOR\]/);
  assert.equal(kept.anchorBlockedReason, null);
});

test('each item remembers how it was last worn; the newest try-on wins, blank clears', async () => {
  const { rememberedWear, prefillWear } = await import('./wear.ts');
  const outfitItems = new Map([['o1', [TEE, PANTS]], ['o2', [TEE]], ['o3', [PANTS]]]);
  const runs = [
    { outfitId: 'o1', createdAt: '2026-12-20T10:00:00Z', wear: { items: { [TEE]: { Tuck: 'Tucked in' }, [PANTS]: { Hem: 'Cuffed' } } } },
    { outfitId: 'o2', createdAt: '2026-12-22T10:00:00Z', wear: { items: { [TEE]: { Tuck: 'Untucked' } } } },
    { outfitId: 'o3', createdAt: '2026-12-23T10:00:00Z', wear: { items: {} } },
  ];
  const m = rememberedWear([TEE, PANTS, SHOES], runs as Parameters<typeof rememberedWear>[1], outfitItems);
  assert.deepEqual(m, { [TEE]: { Tuck: 'Untucked' } });
  const w = prefillWear({ items: { [PANTS]: { Hem: 'Full length' } } }, { ...m, [PANTS]: { Hem: 'Cuffed' } }, [TEE, PANTS]);
  assert.deepEqual(w.items, { [PANTS]: { Hem: 'Full length' }, [TEE]: { Tuck: 'Untucked' } });
});
