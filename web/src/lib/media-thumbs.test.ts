import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptableSource, copiedKey, imageMime, isCopyableUrl, originKey, parseThumbWidth, thumbKey, MAX_SOURCE_BYTES } from './media-thumbs.ts';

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

test('copy job only fetches public https links', () => {
  assert.equal(isCopyableUrl('https://images.example.com/a.jpg?w=1'), true);
  for (const u of ['http://example.com/a.jpg', 'https://localhost/a.jpg', 'https://127.0.0.1/a', 'https://10.0.0.2/a', 'https://192.168.1.1/a', 'https://172.20.0.1/a', 'https://169.254.169.254/latest', 'https://[::1]/a', 'https://intranet/a', 'https://box.internal/a', 'https://u:p@example.com/a', 'not a url', 'r2/key.jpg']) assert.equal(isCopyableUrl(u), false, u);
});

test('copied photo keys follow the upload layout and stay safe', () => {
  assert.equal(imageMime('image/png; q=1'), 'image/png');
  assert.equal(imageMime('application/octet-stream'), 'image/jpeg');
  assert.equal(copiedKey('h1', 'item', 'e1', 'a1', 'image/webp'), 'h1/item/e1/a1.webp');
  assert.throws(() => copiedKey('h1', 'item', '../x', 'a1', 'image/jpeg'));
  assert.equal(originKey('h1', 'a1'), 'h1/media-origin/a1.json');
  assert.throws(() => originKey('h/1', 'a1'));
});
