import assert from 'node:assert/strict';
import test from 'node:test';
import { assignHoldoutDeterministic, evalCaseFromFeedback, hideHasReason, tryonKeptCase, wearPickCase, type FeedbackForCapture } from './eval-capture.ts';

const ev = (over: Partial<FeedbackForCapture>): FeedbackForCapture => ({
  eventId: 'e1', outputId: 'o1', event: 'rejected', reasons: [], newValue: null, learnable: null,
  job: 'build_outfits', kind: 'look', aiValue: { items: [{ itemId: 'a' }] }, fieldName: null,
  occasion: 'Casual', weather: 'Hot', category: null, layer: null, priceBand: null, patternType: null,
  recommendation: null, runInputSnapshot: { guardItems: [] }, ...over,
});

test('a hide with no reason and no note makes no case (his Dec 22 rule)', () => {
  assert.equal(evalCaseFromFeedback(ev({ learnable: 'finicky' })), null);
  assert.equal(evalCaseFromFeedback(ev({ newValue: { rejectReason: '', note: '' } })), null);
  assert.equal(evalCaseFromFeedback(ev({ kind: 'pick', event: 'passed', job: 'discover_shopping' })), null);
});

test('a hide with a reason tag or a note makes a look_rejected case', () => {
  const tagged = evalCaseFromFeedback(ev({ reasons: ['Too dressy'], learnable: 'full' }));
  assert.equal(tagged?.sourceKind, 'look_rejected');
  assert.deepEqual(tagged?.goldLabel.reasons, ['Too dressy']);
  const noted = evalCaseFromFeedback(ev({ newValue: { note: 'no chunky sneakers with shorts' } }));
  assert.equal(noted?.goldLabel.note, 'no chunky sneakers with shorts');
  assert.equal(hideHasReason({ reasons: [], newValue: { rejectReason: 'colors clash' }, learnable: null }), true);
});

test('edits and keeps on looks are captured, blind-compare looks are not', () => {
  assert.equal(evalCaseFromFeedback(ev({ event: 'edited', newValue: { addedItemIds: ['b'] } }))?.sourceKind, 'look_edited');
  const kept = evalCaseFromFeedback(ev({ event: 'saved' }));
  assert.equal(kept?.sourceKind, 'look_kept');
  assert.equal(kept?.goldLabel.outcome, 'kept');
  assert.equal(evalCaseFromFeedback(ev({ event: 'saved', aiValue: { modelSlot: 'A' } })), null);
});

test('try-on redo needs a note or a tag', () => {
  const base = { kind: 'tryon_image', job: 'generate_tryon', event: 'fix_requested' } as const;
  assert.equal(evalCaseFromFeedback(ev({ ...base, newValue: { note: '' } })), null);
  const c = evalCaseFromFeedback(ev({ ...base, reasons: ['person changed'], newValue: { note: ' face the camera ' } }));
  assert.equal(c?.sourceKind, 'tryon_fix_fail');
  assert.deepEqual(c?.goldLabel, { grade: 'fail', tags: ['person changed'], note: 'face the camera' });
});

test('Easy Add corrections and bad links still captured', () => {
  assert.equal(evalCaseFromFeedback(ev({ kind: 'intake_field', job: 'easy_intake', event: 'edited', fieldName: 'color', newValue: { after: 'Navy' } }))?.goldLabel.correctedValue, 'Navy');
  assert.equal(evalCaseFromFeedback(ev({ kind: 'pick', job: 'discover_shopping', event: 'link_checked', newValue: { result: 'dead' } }))?.sourceKind, 'discover_dead');
  assert.equal(evalCaseFromFeedback(ev({ kind: 'pick', job: 'discover_shopping', event: 'link_checked', newValue: { result: 'ok' } })), null);
});

test('wear picks and kept try-ons', () => {
  const out = { outputId: 'o9', outfitId: 'f1', aiValue: { mediaAssetId: 'm1' } };
  assert.equal(wearPickCase(out, ['  ']), null);
  const w = wearPickCase(out, ['Paisley tee: the whole hem left out.']);
  assert.equal(w?.sourceKind, 'tryon_wear_pick');
  assert.deepEqual(w?.goldLabel, { wear: ['Paisley tee: the whole hem left out.'] });
  const k = tryonKeptCase(out);
  assert.equal(k.sourceKind, 'tryon_kept');
  assert.equal(k.goldLabel.grade, 'pass');
});

import { caseFacets, judgeNewCase, noteWords, SCENARIO_CAP, type ExistingCase } from './eval-capture.ts';
import { wearFacets } from '../wear.ts';

const wearCase = (id: string, facets: string[]): ExistingCase => ({
  id, sourceKind: 'tryon_wear_pick', sliceTags: {}, goldLabel: { wear: ['x'] }, inputSnapshot: { aiValue: { wearFacets: facets } },
});

test('wear picks: a 4th "Shirts untucked" is redundant, a new item type or choice is kept', () => {
  const have = [1, 2, 3].map((i) => wearCase(`w${i}`, ['Shirts|Tuck=Untucked']));
  assert.equal(SCENARIO_CAP, 3);
  assert.equal(judgeNewCase(wearCase('n', ['Shirts|Tuck=Untucked']), have).keep, false);
  assert.equal(judgeNewCase(wearCase('n', ['T-shirts|Tuck=Untucked']), have).keep, true);
  assert.equal(judgeNewCase(wearCase('n', ['Shirts|Tuck=Untucked', 'Shirts|Sleeves=Rolled']), have).keep, true);
});

test('wearFacets names item type, choice and pose', () => {
  const items = [{ id: 'a', name: 'Oxford', category: 'Shirts', layer: 'Base', wearTraits: { sleeves: 'long', closure: 'buttons', hem: 'none' } as const }];
  const f = wearFacets(items, { pose: { Arms: 'Relaxed' }, items: { a: { Sleeves: 'Rolled' } } }, true);
  assert.ok(f.includes('pose=Relaxed'));
  assert.ok(f.some((x) => x.startsWith('Shirts|Sleeves=')));
});

test('redo notes: same meaning counts as a repeat, a new complaint is kept', () => {
  const fix = (id: string, note: string, tags: string[] = []): ExistingCase => ({
    id, sourceKind: 'tryon_fix_fail', sliceTags: {}, goldLabel: { grade: 'fail', tags, note }, inputSnapshot: {},
  });
  assert.deepEqual(noteWords("Don't tuck the front, leave the hem out"), noteWords('leave the hem out, do not tuck the front'));
  const have = [fix('a', 'face the camera'), fix('b', 'face the camera please'), fix('c', 'faces the camera')];
  assert.equal(judgeNewCase(fix('n', 'face the camera'), have).keep, false);
  assert.equal(judgeNewCase(fix('n', 'shorts should end above the knee'), have).keep, true);
  assert.equal(judgeNewCase(fix('n', 'face the camera', ['person changed']), have).keep, true);
});

test('looks: a near copy is skipped, a change of mind retires the older case', () => {
  const look = (id: string, kind: string, items: string[], over: Record<string, unknown> = {}): ExistingCase => ({
    id, sourceKind: kind, sliceTags: { occasion: 'Casual' }, goldLabel: { outcome: kind === 'look_kept' ? 'kept' : 'rejected', reasons: [], ...over },
    inputSnapshot: { aiValue: { items: items.map((itemId) => ({ itemId })) } },
  });
  const have = [look('k1', 'look_kept', ['a', 'b', 'c', 'd'])];
  assert.equal(judgeNewCase(look('n', 'look_kept', ['a', 'b', 'c', 'd']), have).keep, false);
  assert.equal(judgeNewCase(look('n', 'look_kept', ['a', 'x', 'y', 'z']), have).keep, true);
  const flip = judgeNewCase(look('n', 'look_rejected', ['a', 'b', 'c', 'd'], { reasons: ['Too plain'] }), have);
  assert.deepEqual(flip, { keep: true, retireIds: ['k1'], why: 'new scenario reason:casual|too plain' });
  const reasons = [1, 2, 3].map((i) => look(`r${i}`, 'look_rejected', [`p${i}`, `q${i}`], { reasons: ['Too dressy'] }));
  assert.equal(judgeNewCase(look('n', 'look_rejected', ['m', 'n'], { reasons: ['Too dressy'] }), reasons).keep, false);
  assert.ok(caseFacets(reasons[0]).includes('reason:casual|too dressy'));
});

test('holdout assignment is deterministic and about 20%', () => {
  const first = assignHoldoutDeterministic('case-abc-123');
  assert.equal(first, assignHoldoutDeterministic('case-abc-123'));
  let holdouts = 0;
  for (let i = 0; i < 1000; i++) if (assignHoldoutDeterministic(`case-${i}`)) holdouts += 1;
  assert.ok(holdouts > 150 && holdouts < 250);
});
