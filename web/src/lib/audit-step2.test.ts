import assert from 'node:assert/strict';
import test from 'node:test';
import { ruleSuggestion, ruleText, ruleViews, rulesFor, fromHideNote } from './rules.ts';
import { outfitPromptV2 } from './ai/prompts.ts';
import type { GuardItem, GuardOutfit } from './validation.ts';

const rule = (statement: string, extra: Record<string, unknown> = {}) => ({ id: statement.slice(0, 8), kind: 'must', status: 'active', scope: 'styling', title: '', statement, sourceKey: '', params: {}, ...extra });

test('Jan 1: generic suggestions name the setting that decides a rule now', () => {
  const cases: [ReturnType<typeof rule>, RegExp][] = [
    [rule('Every pick must fit the budget table.', { scope: 'shopping' }), /Budgets/],
    [rule('Shop only from BrandA and BrandB.', { scope: 'shopping' }), /Brands list/],
    [rule('A base piece may be in at most 3 live looks per occasion.', { kind: 'limit' }), /repeat limits/],
    [rule('Keep at most 15 Event looks live.', { kind: 'limit' }), /no longer caps/],
    [rule('Filters apply top to bottom.', { scope: 'app' }), /screen or filter/],
    [rule('Roll the sleeves in try-on images.', { scope: 'tryon' }), /Try-on doesn't read rules/],
    [rule('A piece with Status Worn out is never used.'), /never used already/],
    [rule('Blank means untagged, not universal.'), /untagged item fits any occasion/],
    [rule('Only Hot and Cold weather modes.'), /Weather is set on each item/],
    [rule('Cold looks remain valid without Warm layers.'), /outfit formula/],
    [rule('Record a gap to buy instead.'), /gaps/],
    [rule('Never re-add returned pieces when reading order emails.'), /email/],
    [rule('Do not like this color combination', { kind: 'preference', sourceKey: '["rec1","Outfits"]' }), /hide note/],
  ];
  for (const [r, re] of cases) assert.match(ruleSuggestion(r) ?? '', re, r.statement);
});

test('Jan 1: real styling rules and kept rules are not suggested', () => {
  for (const s of ['No sneakers with shorts.', 'Gym looks use half-sleeve shirts only.', 'Warm layers must come off easily.', 'This tee is not gym wear. Respect existing approved scenario preference.']) {
    assert.equal(ruleSuggestion(rule(s)), null, s);
  }
  assert.equal(ruleSuggestion(rule('Filters apply top to bottom.', { scope: 'app', params: { kept: true } })), null);
});

test('Jan 1: hide-note rules read by their title; Generate and Find read only their scopes', () => {
  const hide = rule('Do not like this color combination', { kind: 'preference', title: 'Dislikes the black tee with green shorts.', sourceKey: '["rec1"]' });
  assert.equal(fromHideNote(hide), true);
  assert.equal(ruleText(hide), 'Dislikes the black tee with green shorts.');
  assert.equal(ruleText(rule('No sneakers with shorts.', { title: 'Ignored title' })), 'No sneakers with shorts.');
  const all = [rule('styling one'), rule('shop one', { scope: 'shopping' }), rule('app one', { scope: 'app' }), rule('try one', { scope: 'tryon' }), rule('old one', { status: 'retired' }), rule('limit one', { kind: 'limit', scope: 'shopping' })];
  assert.deepEqual(rulesFor('generate', all).map((r) => r.statement), ['styling one']);
  assert.deepEqual(rulesFor('find', all).map((r) => r.statement), ['styling one', 'shop one', 'limit one']);
  const views = ruleViews([...all, rule('proposed one', { status: 'proposed' })]);
  assert.equal(views.length, 6);
  assert.equal(views.find((v) => v.text === 'old one')?.suggestion, null);
});

const S = '00000000-0000-4000-8000-0000000000b1';
const items: GuardItem[] = [
  { id: 'i1', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Blue Tee', color: 'Blue' },
  { id: 'i2', stage: 'owned', status: 'Kept', category: 'Shorts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Cotton Shorts', color: 'Navy' },
  { id: 'i3', stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [], name: 'Sneakers', color: 'White' },
];

test('Jan 1: Generate lists kept outfits and only the 20 newest hidden ones; no kept/hid-lately lists; app rules stay out', () => {
  const hidden: GuardOutfit[] = Array.from({ length: 25 }, (_, n) => ({ id: 'h' + n, scenarioId: S, isRejected: true, updatedAt: new Date(Date.UTC(2026, 11, 1 + n)).toISOString(), items: [{ itemId: 'i1', role: 'base' }, { itemId: 'i2', role: 'base' }, { itemId: 'i3', role: 'base' }] }));
  const kept: GuardOutfit = { id: 'k1', scenarioId: S, isLocked: true, items: [{ itemId: 'i1', role: 'base' }, { itemId: 'i3', role: 'base' }] };
  const p = outfitPromptV2({
    guardItems: items, shortNameById: new Map(items.map((i) => [i.id, i.name ?? ''])), guardOutfits: [...hidden, kept],
    scenarios: [{ id: S, name: 'Outing', slug: 'outing', weatherBand: 'Both', brief: '', targetOutfits: 2, repeatCap: 50, isActive: true }],
    targetScenarioId: S, repeatCapOverall: 50, repeatExemptCats: [],
    policies: [{ kind: 'must', statement: 'No sneakers with shorts.', scope: 'styling' }, { kind: 'must', statement: 'Filters apply top to bottom.', scope: 'app' }],
    tasteLines: ['Prefer: navy with white'],
  }, { count: 2 });
  assert.equal((p.prompt.match(/REJECTED:/g) ?? []).length, 20);
  assert.equal((p.prompt.match(/KEPT:/g) ?? []).length, 1);
  assert.match(p.prompt, /No sneakers with shorts/);
  assert.doesNotMatch(p.prompt, /Filters apply/);
  assert.match(p.prompt, /Prefer: navy with white/);
  assert.doesNotMatch(p.prompt, /kept lately|hid lately/);
});
