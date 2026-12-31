import test from 'node:test';
import assert from 'node:assert/strict';
import { similarNote } from './similar-find.ts';

test('the similar note names the item and asks for other options', () => {
  const n = similarNote({ brandName: 'Example', name: 'Navy Cord Shirt Jacket', color: 'Navy' });
  assert.match(n, /Example Navy Cord Shirt Jacket, Navy\./);
  assert.match(n, /Do not return this same product/);
  assert.ok(n.length <= 1000);
  assert.match(similarNote({ name: 'Tee', color: '' }), /watching\): Tee\. Keep/);
});
