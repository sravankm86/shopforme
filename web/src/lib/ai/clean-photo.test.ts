import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanMediaId, cleanMediaUrl, cleanMusePrompt, cleanPickPrompt, pickedCandidate } from './clean-photo.ts';
import { extractProductFacts } from './page.ts';

test('the clean photo is kept as a media link and read back', () => {
  const id = '11111111-2222-3333-4444-555555555555';
  assert.equal(cleanMediaId(cleanMediaUrl(id)), id);
  assert.equal(cleanMediaId('https://cdn.example.com/x.png'), null);
  assert.equal(cleanMediaId(null), null);
});

test('a picked number maps to its photo, 0 or out of range means none', () => {
  assert.equal(pickedCandidate(['a', 'b'], 2), 'b');
  assert.equal(pickedCandidate(['a', 'b'], 0), null);
  assert.equal(pickedCandidate(['a', 'b'], 3), null);
});

test('the prompts name the item and what counts as clean', () => {
  const item = { name: 'Oxford shirt', category: 'Shirts', color: 'White' };
  assert.match(cleanPickPrompt(item, 3).prompt, /3 attached photos.*Oxford shirt, White \(Shirts\)/);
  assert.match(cleanPickPrompt(item, 3).prompt, /no person/);
  assert.match(cleanMusePrompt(item), /exact shirt: Oxford shirt, White/);
});

test('the page keeps every product photo it lists, for picking a clean one', () => {
  const html = `<html><head><meta property="og:image" content="https://shop.example.com/og.jpg"><script type="application/ld+json">{"@type":"Product","name":"Tee","image":["https://shop.example.com/model.jpg","https://shop.example.com/flat.jpg"]}</script></head></html>`;
  const f = extractProductFacts(html, 'https://shop.example.com/p/tee');
  assert.equal(f.imageUrl, 'https://shop.example.com/model.jpg');
  assert.deepEqual(f.imageUrls, ['https://shop.example.com/model.jpg', 'https://shop.example.com/flat.jpg', 'https://shop.example.com/og.jpg']);
});
