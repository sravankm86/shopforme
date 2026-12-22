import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptableSource, parseThumbWidth, thumbKey, MAX_SOURCE_BYTES } from './media-thumbs.ts';

test('only the allowed widths make a thumbnail', () => {
  assert.equal(parseThumbWidth('400'), 400);
  assert.equal(parseThumbWidth('800'), 800);
  for (const v of ['', null, undefined, '401', '1200', 'abc', '-400']) assert.equal(parseThumbWidth(v as string), null);
});

test('thumbnail keys are derived and safe', () => {
  assert.equal(thumbKey('abc-123_X', 400), 'thumbs/400/abc-123_X.webp');
  assert.throws(() => thumbKey('../secret', 400));
  assert.throws(() => thumbKey('a/b', 800));
});

test('store-hosted originals must be images of a sane size', () => {
  assert.equal(acceptableSource('image/jpeg', 1000), true);
  assert.equal(acceptableSource('image/webp; charset=binary', null), true);
  assert.equal(acceptableSource('text/html', 100), false);
  assert.equal(acceptableSource(null, 100), false);
  assert.equal(acceptableSource('image/png', MAX_SOURCE_BYTES + 1), false);
});
