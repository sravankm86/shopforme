import assert from 'node:assert/strict';
import test from 'node:test';
import {
  manualOutfitPieceIssue,
  manualOutfitPieceWarnings,
  type ManualOccasion,
  type ManualPiece,
} from './manual-outfit-validation.ts';

const hot: ManualOccasion = { id: 'events-hot', name: 'Hot events', weatherBand: 'Hot', isActive: true };
const base: ManualPiece = {
  stage: 'owned',
  status: 'Kept',
  isRejected: false,
  layer: 'Base',
  weatherMode: 'All',
  scenarioIds: [hot.id, 'events-cold'],
};

test('manual outfit editor accepts confirmed pieces including empty occasion preference (any occasion)', () => {
  assert.equal(manualOutfitPieceIssue(base, hot, 'base'), null);
  assert.equal(manualOutfitPieceIssue({ ...base, layer: 'Warm' }, hot, 'warm'), null);
  assert.equal(manualOutfitPieceIssue({ ...base, scenarioIds: [] }, hot, 'base'), null);
  assert.deepEqual(manualOutfitPieceWarnings({ ...base, scenarioIds: [] }, hot, 'Hot'), []);
  assert.deepEqual(manualOutfitPieceWarnings(base, hot, 'Hot'), []);
});

test('occasion and weather mismatches produce soft warnings instead of blocking errors', () => {
  const occMismatch = { ...base, scenarioIds: ['events-cold'] };
  assert.equal(manualOutfitPieceIssue(occMismatch, hot, 'base'), null);
  assert.match(manualOutfitPieceWarnings(occMismatch, hot, 'Hot')[0]!, /Occasion mismatch/);

  const weatherMismatch = { ...base, weatherMode: 'Cold' };
  assert.equal(manualOutfitPieceIssue(weatherMismatch, hot, 'base'), null);
  assert.match(manualOutfitPieceWarnings(weatherMismatch, hot, 'Hot')[0]!, /Weather mismatch/);

  // Explicit outfit weather mode overrides scenario weatherBand
  assert.deepEqual(manualOutfitPieceWarnings(weatherMismatch, hot, 'Cold'), []);
  assert.deepEqual(manualOutfitPieceWarnings(weatherMismatch, hot, 'All'), []);
});

test('manual outfit editor preserves confirmation, ownership-stage, rejection and layer hard gates', () => {
  assert.match(manualOutfitPieceIssue({ ...base, status: 'Unconfirmed' }, hot, 'base')!, /not confirmed/);
  assert.equal(manualOutfitPieceIssue({ ...base, stage: 'watchlist' }, hot, 'base'), null);
  assert.match(manualOutfitPieceIssue({ ...base, stage: 'watchlist', decision: 'Passed' }, hot, 'base')!, /hidden/);
  assert.match(manualOutfitPieceIssue({ ...base, stage: 'archived' }, hot, 'base')!, /not confirmed/);
  assert.match(manualOutfitPieceIssue({ ...base, isRejected: true }, hot, 'base')!, /rejected/);
  assert.match(manualOutfitPieceIssue({ ...base, layer: 'Warm' }, hot, 'base')!, /Move/);
  assert.match(manualOutfitPieceIssue(undefined, hot, 'base')!, /unavailable/);
  assert.match(manualOutfitPieceIssue(base, { ...hot, isActive: false }, 'base')!, /active occasion/);
});
