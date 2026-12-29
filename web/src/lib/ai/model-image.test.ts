import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { modelImage, modelReadable, sniffImageType } from './model-image.ts';

const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } }).png().toBuffer();
const jpeg = await sharp(png).jpeg().toBuffer();
const webp = await sharp(png).webp().toBuffer();
const avif = await sharp(png).avif().toBuffer().catch(() => null);

test('reads the real kind from the first bytes', () => {
  assert.equal(sniffImageType(png), 'image/png');
  assert.equal(sniffImageType(jpeg), 'image/jpeg');
  assert.equal(sniffImageType(webp), 'image/webp');
  if (avif) assert.equal(sniffImageType(avif), 'image/avif');
  assert.equal(sniffImageType(Buffer.from('<html>not an image</html>')), null);
});

test('kinds a model reads pass through unchanged', async () => {
  for (const [buf, mime] of [[png, 'image/png'], [jpeg, 'image/jpeg'], [webp, 'image/webp']] as const) {
    const out = await modelImage({ buffer: buf, mimeType: mime });
    assert.equal(out.buffer, buf);
    assert.equal(out.mimeType, mime);
    assert.equal(modelReadable({ buffer: buf, mimeType: mime }), true);
  }
});

test('a wrong label follows the bytes', async () => {
  const out = await modelImage({ buffer: jpeg, mimeType: 'image/avif' });
  assert.equal(out.mimeType, 'image/jpeg');
  assert.equal(out.buffer, jpeg);
});

test('AVIF becomes a JPEG', { skip: !avif && 'this sharp build cannot write AVIF' }, async () => {
  assert.equal(modelReadable({ buffer: avif!, mimeType: 'image/avif' }), false);
  const out = await modelImage({ buffer: avif!, mimeType: 'image/avif' });
  assert.equal(out.mimeType, 'image/jpeg');
  assert.equal(sniffImageType(out.buffer), 'image/jpeg');
  const meta = await sharp(out.buffer).metadata();
  assert.equal(meta.width, 8);
});
