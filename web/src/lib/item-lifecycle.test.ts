import assert from 'node:assert/strict';
import test from 'node:test';
import { RETIRE_STATUSES, retiresOutfits } from './item-lifecycle.ts';

test('retiring an item for any reason retires its outfits', () => {
  for (const reason of RETIRE_STATUSES) assert.equal(retiresOutfits('Kept', reason), true, reason);
  assert.equal(retiresOutfits('Unconfirmed', 'Outgrown'), true);
});

test('changes that do not newly retire an item leave its outfits alone', () => {
  assert.equal(retiresOutfits('Kept', 'Kept'), false);
  assert.equal(retiresOutfits('Kept', undefined), false);
  assert.equal(retiresOutfits('Kept', 'Return started'), false);
  assert.equal(retiresOutfits('Outgrown', 'Returned'), false);
  assert.equal(retiresOutfits('Returned', 'Kept'), false);
});
