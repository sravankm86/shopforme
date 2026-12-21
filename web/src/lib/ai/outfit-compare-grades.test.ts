// REMOVE WITH OUTFIT_COMPARE_MODELS
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompareGradeRecords,
  compareLookHasGrade,
  compareLookMarker,
  compareLookOutcome,
  type CompareLookState,
} from './outfit-compare-grades.ts';

const base: CompareLookState = {
  isLocked: false,
  isRejected: false,
  notes: '',
  rejectionReasons: [],
  rejectReason: '',
  edited: false,
};
const marker = { compareGroupId: '00000000-0000-4000-8000-000000000001', modelSlot: 'B' as const };

test('compareLookMarker reads only valid compare markers', () => {
  assert.deepEqual(compareLookMarker({ compareGroupId: 'g1', modelSlot: 'A', name: 'x' }), { compareGroupId: 'g1', modelSlot: 'A' });
  assert.equal(compareLookMarker({ name: 'classic look' }), null);
  assert.equal(compareLookMarker({ compareGroupId: 'g1', modelSlot: 'C' }), null);
  assert.equal(compareLookMarker(null), null);
});

test('outcome: hide wins over keep, otherwise keep, else none', () => {
  assert.equal(compareLookOutcome({ isLocked: true, isRejected: false }), 'kept');
  assert.equal(compareLookOutcome({ isLocked: false, isRejected: true }), 'hidden');
  assert.equal(compareLookOutcome({ isLocked: false, isRejected: false }), 'none');
});

test('a note or an edit alone is still a grade', () => {
  assert.equal(compareLookHasGrade(base), false);
  assert.equal(compareLookHasGrade({ ...base, notes: 'too warm for the park' }), true);
  assert.equal(compareLookHasGrade({ ...base, edited: true }), true);
});

test('kept look passes with score 1 and carries model tags', () => {
  const r = buildCompareGradeRecords({ state: { ...base, isLocked: true }, marker, model: 'gemini-3.1-pro-preview', baseSliceTags: { occasion: 'Event' } });
  assert.equal(r.status, 'approved');
  assert.equal(r.result.passed, true);
  assert.equal(r.result.score, '1.0000');
  assert.equal(r.goldLabel.outcome, 'kept');
  assert.equal(r.sliceTags.model, 'gemini-3.1-pro-preview');
  assert.equal(r.sliceTags.modelSlot, 'B');
  assert.equal(r.sliceTags.occasion, 'Event');
});

test('edited kept look scores 0.75 and does not pass', () => {
  const r = buildCompareGradeRecords({ state: { ...base, isLocked: true, edited: true, editedTo: { items: [] } }, marker, model: 'm' });
  assert.equal(r.result.passed, false);
  assert.equal(r.result.score, '0.7500');
  assert.deepEqual(r.goldLabel.editedTo, { items: [] });
});

test('hidden look keeps reasons and note; no decision and no note retires the case', () => {
  const h = buildCompareGradeRecords({ state: { ...base, isRejected: true, rejectionReasons: ['Style'], notes: ' clashing colors ' }, marker, model: 'm' });
  assert.equal(h.result.score, '0.0000');
  assert.equal(h.goldLabel.note, 'clashing colors');
  assert.deepEqual(h.goldLabel.rejectionReasons, ['Style']);
  assert.equal(h.sliceTags.hasNote, true);
  assert.equal(buildCompareGradeRecords({ state: base, marker, model: 'm' }).status, 'retired');
});
