import assert from 'node:assert/strict';
import test from 'node:test';
import { autoOutfitName, itemNameLabel, itemsChanged, nameFollowsItems } from './outfit-name.ts';

test('auto names list the first three items like the grid does', () => {
  assert.equal(autoOutfitName(['Triple-Pony Tee', 'Royal Cord Shorts']), 'Triple-Pony Tee · Royal Cord Shorts');
  assert.equal(autoOutfitName(['A', 'B', 'C', 'D']), 'A · B · C');
  assert.equal(itemNameLabel({ shortName: '', name: 'Untitled piece' }), 'Untitled item');
  assert.equal(itemNameLabel({ shortName: 'Mint Tee', name: 'RL Mint Graphic Tee' }), 'Mint Tee');
});

test('names the person typed stay; derived, AI and empty names follow the items', () => {
  const old = ['Triple-Pony Tee', 'Royal Cord Shorts'];
  assert.equal(nameFollowsItems('', old, 'Manual'), true);
  assert.equal(nameFollowsItems('Triple-Pony Tee · Royal Cord Shorts', old, 'Manual'), true);
  assert.equal(nameFollowsItems('White Oxford with Tartan Pants', old, 'AI'), true);
  assert.equal(nameFollowsItems('Home 27: Navy Snoopy Golf Tee', old, ''), true);
  assert.equal(nameFollowsItems('Grandma visit', old, 'Manual'), false);
});

test('only a real change of items counts', () => {
  const a = [{ itemId: '1', role: 'base' }, { itemId: '2', role: 'base' }];
  assert.equal(itemsChanged(a, [...a].reverse()), false);
  assert.equal(itemsChanged(a, [{ itemId: '1', role: 'base' }, { itemId: '3', role: 'base' }]), true);
  assert.equal(itemsChanged(a, [{ itemId: '1', role: 'base' }, { itemId: '2', role: 'warm' }]), true);
  assert.equal(itemsChanged(a, [{ itemId: '1', role: 'base' }]), true);
});
