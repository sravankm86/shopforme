import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TITLE_BY_JOB,
  TriggerSchema,
  buildTriggerPayload,
  restoreTriggerFromPayload,
} from './agent-trigger.ts';
import {
  DiscoveryPickSchemaV2,
  WatchlistJudgmentSchema,
  WatchlistJudgmentSchemaV2,
  computeAiFilledFields,
  computeThinCategories,
  discoveryPromptV2,
  discoveryPromptsV1,
  intakePromptV1,
  intakePromptV2,
  outfitPromptV1,
  outfitPromptV2,
  watchlistPromptV1,
  watchlistPromptV2,
} from './ai/prompts.ts';
import { PROMPT_VERSIONS } from './ai/telemetry-core.ts';
import { filterWardrobeForUi } from './wardrobe-filter.ts';
import { withExplicitAnchorOccasion, preflightCandidates, type GuardItem, type GuardOutfit } from './validation.ts';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const SCENARIO_ID = '00000000-0000-4000-8000-000000000010';
const SCENARIO_2 = '00000000-0000-4000-8000-000000000011';
const ITEM_1 = '00000000-0000-4000-8000-000000000101';
const ITEM_2 = '00000000-0000-4000-8000-000000000102';
const ITEM_3 = '00000000-0000-4000-8000-000000000103';

const baseItems: GuardItem[] = [
  { id: ITEM_1, stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [SCENARIO_ID], name: 'Navy Tee', color: 'Navy' },
  { id: ITEM_2, stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [SCENARIO_ID], name: 'Khaki Chinos', color: 'Khaki' },
  { id: ITEM_3, stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [SCENARIO_ID], name: 'White Sneakers', color: 'White' },
];

const scenarios = [
  { id: SCENARIO_ID, name: 'Play', slug: 'play', weatherBand: 'Both', brief: '', targetOutfits: 10, repeatCap: 2, isActive: true },
  { id: SCENARIO_2, name: 'Dinner', slug: 'dinner', weatherBand: 'Hot', brief: '', targetOutfits: 5, repeatCap: 2, isActive: true },
];

test('intake photo: computeAiFilledFields lists non-empty keys plus scenarioIds', () => {
  const filled = computeAiFilledFields(
    {
      brandName: 'Zara',
      name: 'Linen Shirt',
      shortName: 'Navy Linen Shirt',
      category: 'Shirts',
      layer: 'Base',
      color: 'Navy',
      sizeLabel: '',
      weatherMode: 'Hot',
      priceCents: 3495,
      originalPriceCents: null,
      currency: 'USD',
      productUrl: null,
    },
    [SCENARIO_ID],
  );
  assert.ok(filled.includes('brandName'));
  assert.ok(filled.includes('priceCents'));
  assert.ok(filled.includes('scenarioIds'));
  assert.ok(!filled.includes('sizeLabel'));
  assert.ok(!filled.includes('originalPriceCents'));
  assert.ok(!filled.includes('productUrl'));

  const noSc = computeAiFilledFields({ name: 'Tee', category: 'Shirts', layer: 'Base' }, []);
  assert.ok(!noSc.includes('scenarioIds'));
});

test('intake photo: prompts accept photo-only input and describe the attached photo', () => {
  const p1 = intakePromptV1({ stage: 'owned', rawInput: '', pageSnippet: '', scenarios: [{ slug: 'play', name: 'Play' }], hasPhoto: true });
  assert.match(p1.prompt, /photo is attached/i);
  const p2 = intakePromptV2({ stage: 'watchlist', rawInput: '', pageSnippet: '', scenarios: [{ slug: 'play', name: 'Play' }], hasPhoto: true });
  assert.match(p2.prompt, /photo only/i);
  assert.match(p2.prompt, /photo is attached/i);
});

test('discover filters: TriggerSchema validates and round-trips through payload/retry', () => {
  const parsed = TriggerSchema.safeParse({
    userId: USER_ID,
    job: 'discover_shopping',
    scenarioId: SCENARIO_ID,
    category: 'Shoes',
    weatherMode: 'Cold',
    maxPriceCents: 7500,
    brands: ['Nike', 'Stride Rite'],
    note: 'Waterproof for rain',
  });
  assert.ok(parsed.success);
  const payload = buildTriggerPayload(parsed.data);
  assert.equal(payload.category, 'Shoes');
  assert.equal(payload.maxPriceCents, 7500);
  assert.deepEqual(payload.brands, ['Nike', 'Stride Rite']);
  assert.equal(payload.note, 'Waterproof for rain');

  const restored = restoreTriggerFromPayload(
    { userId: USER_ID, job: 'discover_shopping', retryRunId: SCENARIO_2 },
    payload,
  );
  assert.ok(restored.success);
  assert.equal(restored.data.category, 'Shoes');
  assert.equal(restored.data.weatherMode, 'Cold');
  assert.equal(restored.data.maxPriceCents, 7500);
  assert.deepEqual(restored.data.brands, ['Nike', 'Stride Rite']);
  assert.equal(restored.data.note, 'Waterproof for rain');

  // maxPriceCents: null means any price
  const anyPrice = TriggerSchema.safeParse({ userId: USER_ID, job: 'discover_shopping', maxPriceCents: null });
  assert.ok(anyPrice.success);
  assert.equal(anyPrice.data.maxPriceCents, null);
});

test('discover prompts: hard filters, preferences, thin categories, and zero gap references', () => {
  const thin = computeThinCategories(baseItems, 3);
  assert.equal(thin.length, 3);
  assert.equal(thin[0].count, 0);

  const p2 = discoveryPromptV2({
    brands: ['Zara', 'Uniqlo'],
    budgetRules: ['Under $50'],
    scenarioSlugs: ['play'],
    category: 'Outerwear',
    scenarioName: 'Play',
    weatherMode: 'Cold',
    maxPriceCents: 8000,
    note: 'Zip front only',
  });
  assert.match(p2, /Hard filters/);
  assert.match(p2, /Category: Outerwear/);
  assert.match(p2, /Max price: \$80\.00/);
  assert.match(p2, /Brands: Zara, Uniqlo/);
  assert.match(p2, /Preferences:/);
  assert.match(p2, /Occasion: Play/);
  assert.match(p2, /Weather: Cold/);
  assert.match(p2, /Note: Zip front only/);
  assert.doesNotMatch(p2, /\bgaps?\b/i);

  const p2Default = discoveryPromptV2({
    brands: [],
    budgetRules: [],
    scenarioSlugs: ['play'],
    thinCategories: thin,
  });
  assert.match(p2Default, /Thinnest wardrobe categories/i);
  assert.doesNotMatch(p2Default, /\bgaps?\b/i);

  const p1 = discoveryPromptsV1({
    brands: ['Uniqlo'],
    budgetRules: [],
    scenarioSlugs: ['play'],
    category: 'Pants',
    thinCategories: thin,
  });
  assert.doesNotMatch(p1.searchPrompt, /\bgaps?\b/i);
  assert.ok(!('gap' in DiscoveryPickSchemaV2.shape));
});

test('build_outfits inputs: TriggerSchema validates weather, anchorItemId, count (1–5, legacy 10), note', () => {
  const ok = TriggerSchema.safeParse({
    userId: USER_ID,
    job: 'build_outfits',
    scenarioId: SCENARIO_ID,
    weather: 'Cold',
    anchorItemId: ITEM_1,
    count: 10,
    note: 'Dressy casual',
  });
  assert.ok(ok.success);
  const payload = buildTriggerPayload(ok.data);
  const restored = restoreTriggerFromPayload(
    { userId: USER_ID, job: 'build_outfits', retryRunId: SCENARIO_2 },
    payload,
  );
  assert.ok(restored.success);
  assert.equal(restored.data.weather, 'Cold');
  assert.equal(restored.data.anchorItemId, ITEM_1);
  assert.equal(restored.data.count, 10);
  assert.equal(restored.data.note, 'Dressy casual');

  const badCount = TriggerSchema.safeParse({
    userId: USER_ID,
    job: 'build_outfits',
    scenarioId: SCENARIO_ID,
    count: 6,
  });
  assert.equal(badCount.success, false);
  for (const count of [1,2,3,4,5]) assert.equal(TriggerSchema.safeParse({userId:USER_ID,job:"build_outfits",scenarioId:SCENARIO_ID,count}).success,true);
});

test('build_outfits prompt: enforces anchor, count, weather override, note, and cap block', () => {
  const p = outfitPromptV2(
    {
      guardItems: baseItems,
      shortNameById: new Map(baseItems.map((i) => [i.id, i.name ?? ''])),
      guardOutfits: [],
      scenarios,
      targetScenarioId: SCENARIO_ID,
      repeatCapOverall: 5,
      repeatExemptCats: ['Shoes'],
      policies: [],
    },
    { count: 3, weather: 'Hot', anchorItemId: ITEM_1, note: 'Keep it breezy' },
  );
  assert.equal(p.requested, 3);
  assert.equal(p.anchorBlockedReason, null);
  assert.match(p.prompt, /REQUIRED ANCHOR:/);
  assert.match(p.prompt, /Make 3 new looks/);
  assert.match(p.prompt, /weather: hot/);
  assert.match(p.prompt, /Keep it breezy/);
  assert.doesNotMatch(p.prompt, /\bgaps?\b/i);

  // Exhaust anchor repeat cap (repeatCap=2)
  const exhausted: GuardOutfit[] = [
    { id: 'o1', scenarioId: SCENARIO_ID, items: [{ itemId: ITEM_1, role: 'base' }, { itemId: ITEM_2, role: 'base' }, { itemId: ITEM_3, role: 'base' }] },
    { id: 'o2', scenarioId: SCENARIO_ID, items: [{ itemId: ITEM_1, role: 'base' }, { itemId: ITEM_2, role: 'base' }, { itemId: ITEM_3, role: 'base' }] },
  ];
  const blocked = outfitPromptV2(
    {
      guardItems: baseItems,
      shortNameById: new Map(baseItems.map((i) => [i.id, i.name ?? ''])),
      guardOutfits: exhausted,
      scenarios,
      targetScenarioId: SCENARIO_ID,
      repeatCapOverall: 5,
      repeatExemptCats: ['Shoes'],
      policies: [],
    },
    { count: 3, weather: 'Hot', anchorItemId: ITEM_1 },
  );
  assert.equal(blocked.requested, 0);
  assert.match(blocked.anchorBlockedReason ?? '', /0 uses remaining/i);

  const p1 = outfitPromptV1({
    guardItems: baseItems,
    shortNameById: new Map(baseItems.map((i) => [i.id, i.name ?? ''])),
    guardOutfits: [],
    scenarios,
    targetScenarioId: SCENARIO_ID,
    repeatCapOverall: 5,
    repeatExemptCats: ['Shoes'],
    policies: [],
  });
  assert.doesNotMatch(p1.prompt, /\bgaps?\b/i);
  assert.match(p1.prompt, /toward scenario targets/);
});

test('watchlist: schemas have no verdict/valueSummary/fillsGap, prompt uses scenarioId and no gaps, title renamed', () => {
  assert.ok(!('judge_watchlist' in TITLE_BY_JOB)); // Dec 30: Shop items get their outfits from Generate.
  assert.ok(!('recommendation' in WatchlistJudgmentSchema.shape));
  assert.ok(!('valueSummary' in WatchlistJudgmentSchema.shape));
  assert.ok(!('recommendation' in WatchlistJudgmentSchemaV2.shape));
  assert.ok(!('valueSummary' in WatchlistJudgmentSchemaV2.shape));
  assert.ok(!('fillsGap' in WatchlistJudgmentSchemaV2.shape));

  const target = {
    id: 'w1',
    brandName: 'Zara',
    name: 'Blue Shirt',
    category: 'Shirts',
    layer: 'Base',
    color: 'Blue',
    priceCents: 2500,
    currency: 'USD',
    weatherMode: 'All',
    scenarioIds: [SCENARIO_ID, SCENARIO_2],
  };
  const owned = baseItems.map((i) => ({
    id: i.id,
    name: i.name ?? '',
    category: i.category,
    layer: i.layer,
    color: i.color ?? '',
    weather: i.weatherMode,
    scenarios: i.scenarioIds,
  }));
  const pv2 = watchlistPromptV2({
    target,
    owned,
    policies: [],
    scenarios: scenarios.map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
    scenarioId: SCENARIO_2,
  });
  assert.match(pv2.prompt, /Dinner/);
  assert.doesNotMatch(pv2.prompt, /### s1 Play/);
  assert.doesNotMatch(pv2.system, /\bgaps?\b/i);
  assert.doesNotMatch(pv2.prompt, /\bgaps?\b/i);

  const pv1 = watchlistPromptV1({
    target,
    owned,
    policies: [],
    scenarios: scenarios.map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
  });
  assert.doesNotMatch(pv1.system, /\bgaps?\b/i);
  assert.doesNotMatch(pv1.prompt, /\bgaps?\b/i);
});

test('wardrobe ?ui=2 excludes Passed items, rejected outfits, and insights while legacy UI keeps them', () => {
  const payload = {
    items: [
      { id: '1', decision: null },
      { id: '2', decision: 'Liked' },
      { id: '3', decision: 'Passed' },
    ],
    outfits: [
      { id: 'o1', isRejected: false },
      { id: 'o2', isRejected: true },
    ],
    insights: [{ id: 'g1', problem: 'Old gap' }],
  };

  const v2 = filterWardrobeForUi(payload, '2');
  assert.deepEqual(v2.items.map((i) => i.id), ['1', '2']);
  assert.deepEqual(v2.outfits.map((o) => o.id), ['o1']);
  assert.deepEqual(v2.insights, []);

  const legacy = filterWardrobeForUi(payload, null);
  assert.equal(legacy.items.length, 3);
  assert.equal(legacy.outfits.length, 2);
  assert.equal(legacy.insights.length, 1);
});

test('prompt versions are bumped for outfits, watchlist, and discovery', () => {
  assert.equal(PROMPT_VERSIONS.build_outfits, 'outfits-v3');
  assert.equal(PROMPT_VERSIONS.judge_watchlist, 'watchlist-v4');
  assert.equal(PROMPT_VERSIONS.discover_shopping, 'discovery-v3');
});

test('auto try-on selection and batch ID survive a generation retry',()=>{
 const batchId='00000000-0000-4000-8000-000000000123';
 for(const job of ['build_outfits'] as const){
   const parsed=TriggerSchema.parse({userId:USER_ID,job,autoTryon:true,batchId});
   const payload=buildTriggerPayload(parsed);
   assert.equal(payload.autoTryon,true);
   assert.equal(payload.batchId,batchId);
   const restored=restoreTriggerFromPayload({userId:USER_ID,job,retryRunId:batchId},payload);
   assert.ok(restored.success);
   assert.equal(restored.data.autoTryon,true);
   assert.equal(restored.data.batchId,batchId);
 }
 const off=TriggerSchema.parse({userId:USER_ID,job:'build_outfits',autoTryon:false});
 assert.equal(buildTriggerPayload(off).autoTryon,false);
});

test('explicit anchor occasion override is shared by prompt and gate and preserves saved tags and weather', () => {
  const items = baseItems.map(i => i.id === ITEM_1 ? {...i, scenarioIds: [SCENARIO_2]} : i);
  const scoped = withExplicitAnchorOccasion(items, ITEM_1, SCENARIO_ID);
  assert.deepEqual(items[0].scenarioIds, [SCENARIO_2]);
  assert.equal(scoped[1], items[1]);
  const prompt = (guardItems: GuardItem[]) => outfitPromptV2({
    guardItems, shortNameById: new Map(), guardOutfits: [], scenarios,
    targetScenarioId: SCENARIO_ID, repeatCapOverall: 5, repeatExemptCats: ['Shoes'], policies: [],
  }, { count: 2, weather: 'Cold', anchorItemId: ITEM_1 });
  assert.equal(prompt(items).requested, 0);
  assert.equal(prompt(scoped).requested, 2);
  const candidate: GuardOutfit = { scenarioId: SCENARIO_ID, weatherMode: 'Cold',
    items: items.map(i => ({ itemId: i.id, role: 'base' })) };
  const caps = { overall: 5, perScenario: { [SCENARIO_ID]: 5 }, exemptCategories: ['Shoes'] };
  assert.equal(preflightCandidates(scoped, [], [candidate], caps).accepted.length, 1);
  const hotOnly = scoped.map(i => i.id === ITEM_1 ? {...i, weatherMode: 'Hot' as const} : i);
  assert.equal(prompt(hotOnly).requested, 0);
  assert.equal(preflightCandidates(hotOnly, [], [candidate], caps).accepted.length, 0);
  const wrongPants = scoped.map(i => i.id === ITEM_2 ? {...i, scenarioIds: [SCENARIO_2]} : i);
  assert.equal(preflightCandidates(wrongPants, [], [candidate], caps).accepted.length, 0);
  assert.equal(withExplicitAnchorOccasion(items, undefined, SCENARIO_ID), items);
});

test('Dec 30: a new Shop item gets its outfits from Generate, for its own occasion', async () => {
  const { autoOccasion } = await import('./auto-occasion.ts');
  const active = [{ id: 'home', slug: 'home' }, { id: 'out', slug: 'outings' }, { id: 'ev', slug: 'events' }];
  assert.equal(autoOccasion({ wanted: null, tags: ['ev'], active }), 'ev');
  assert.equal(autoOccasion({ wanted: null, tags: [], active }), 'out');
  assert.equal(autoOccasion({ wanted: 'home', tags: ['ev'], active }), 'home');
  assert.equal(autoOccasion({ wanted: null, tags: ['gone'], active }), null);
  assert.equal(autoOccasion({ wanted: null, tags: [], active: [] }), null);
});
