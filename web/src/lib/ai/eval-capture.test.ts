import assert from 'node:assert/strict';
import test from 'node:test';
import { evalCaseFromFeedback, hideHasReason, tryonKeptCase, wearPickCase, type FeedbackForCapture } from './eval-capture.ts';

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
