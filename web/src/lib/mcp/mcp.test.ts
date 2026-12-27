import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pkceOk, signToken, verifyToken } from './tokens.ts';
import { handleRpc, TOOLS } from './server.ts';
import { checkItem, layerFor, publicHttps } from './item-fields.ts';

const S = 'test-secret';

test('tokens are signed, typed and expire', () => {
  const t = signToken({ k: 'access', u: 'p1', exp: Date.now() + 1000 }, S);
  assert.equal(verifyToken<{ k: 'access'; u: string }>(t, 'access', Date.now(), S)?.u, 'p1');
  assert.equal(verifyToken(t, 'refresh', Date.now(), S), null, 'wrong kind');
  assert.equal(verifyToken(t, 'access', Date.now() + 5000, S), null, 'expired');
  assert.equal(verifyToken(t.slice(0, -2) + 'xx', 'access', Date.now(), S), null, 'tampered');
  assert.equal(verifyToken(t, 'access', Date.now(), 'other'), null, 'other secret');
});

test('PKCE S256 matches only the right verifier', () => {
  const v = 'a'.repeat(50);
  const c = createHash('sha256').update(v).digest('base64url');
  assert.equal(pkceOk(v, c), true);
  assert.equal(pkceOk('b'.repeat(50), c), false);
});

test('the MCP server lists read-only tools and answers calls from the profile data only', async () => {
  const calls: unknown[] = [];
  const data = { profile: async () => ({ name: 'P' }), outfits: async (o: unknown) => { calls.push(o); return [{ id: 'o1' }]; }, wardrobe: async (o: unknown) => { calls.push(o); return []; }, inspirations: async () => [] };
  const init = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, data) as { result: { protocolVersion: string } };
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, data), null);
  const list = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, data) as { result: { tools: typeof TOOLS } };
  assert.ok(list.result.tools.every((t) => !t.annotations.destructiveHint));
  assert.deepEqual(list.result.tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name), ['add_item', 'add_outfit', 'set_collage_photo', 'save_tryon', 'use_app']);
  await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_outfits', arguments: { occasion: 'Casual', weather: 'Cold', kept_only: true } } }, data);
  assert.deepEqual(calls[0], { occasion: 'Casual', weather: 'Cold', keptOnly: true, includeToBuy: false });
  await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_shop', arguments: {} } }, data);
  assert.deepEqual(calls[1], { query: undefined, stage: 'watchlist' });
  const bad = await handleRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'delete_everything' } }, data) as { error: { code: number } };
  assert.equal(bad.error.code, -32602);
});

test('the two writes pass their arguments and errors through, and nothing else writes', async () => {
  const got: unknown[] = [];
  const data = { profile: async () => ({}), outfits: async () => [], wardrobe: async () => [], inspirations: async () => [],
    addItem: async (o: unknown) => { got.push(o); return { started: true }; },
    addOutfit: async (o: unknown) => { got.push(o); return { error: 'Choose one of these occasions: Casual.' }; } };
  const a = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_item', arguments: { name: 'Navy oxford', category: 'Shirts', link: 'https://shop.example.com/p', to_buy: true, price: 29.5, occasions: ['Outings', 4] } } }, data) as { result: { isError?: boolean } };
  assert.equal(a.result.isError, undefined);
  assert.deepEqual(got[0], { name: 'Navy oxford', category: 'Shirts', toBuy: true, layer: undefined, brand: undefined, color: undefined, size: undefined, weather: undefined, price: 29.5, currency: undefined, link: 'https://shop.example.com/p', imageUrl: undefined, occasions: ['Outings'], notes: undefined });
  const b = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'add_outfit', arguments: { item_ids: ['x', 3, 'y'], occasion: 'Gym' } } }, data) as { result: { isError?: boolean; content: { text: string }[] } };
  assert.equal(b.result.isError, true);
  assert.match(b.result.content[0].text, /Choose one of these occasions/);
  assert.deepEqual(got[1], { itemIds: ['x', 'y'], occasion: 'Gym', name: undefined, note: undefined });
});

test('add_item fields are checked with no AI: enums, layer from category, public https only', () => {
  const ok = checkItem({ name: ' Navy oxford ', category: 'shirts', price: 29.99, link: 'https://shop.example.com/p/1', imageUrl: 'https://cdn.example.com/a.jpg' });
  assert.ok('row' in ok);
  if ('row' in ok) { assert.equal(ok.row.category, 'Shirts'); assert.equal(ok.row.layer, 'Base'); assert.equal(ok.row.priceCents, 2999); assert.equal(ok.row.weatherMode, 'All'); assert.equal(ok.row.name, 'Navy oxford'); }
  assert.equal(layerFor('Shoes'), 'Shoes');
  assert.equal(layerFor('Sweaters'), 'Warm');
  assert.match((checkItem({ name: 'x', category: 'Hats' }) as { error: string }).error, /Category must be one of/);
  assert.match((checkItem({ name: '', category: 'Shirts' }) as { error: string }).error, /name/);
  assert.match((checkItem({ name: 'x', category: 'Shirts', weather: 'Warm' }) as { error: string }).error, /Weather/);
  assert.match((checkItem({ name: 'x', category: 'Shirts', imageUrl: 'http://cdn.example.com/a.jpg' }) as { error: string }).error, /https/);
  for (const bad of ['https://localhost/a.jpg', 'https://10.0.0.1/a.jpg', 'https://printer.local/a.jpg', 'file:///etc/passwd', 'https://[::1]/a']) assert.equal(publicHttps(bad), null, bad);
  assert.equal(publicHttps('https://www.example.com/a.jpg'), 'https://www.example.com/a.jpg');
});

test('photo tools pass their arguments through', async () => {
  const got: unknown[] = [];
  const data = { profile: async () => ({}), outfits: async () => [], wardrobe: async () => [], inspirations: async () => [],
    photoFixes: async () => ({ needingWork: 0, items: [] }), setCollagePhoto: async (o: unknown) => { got.push(o); return { saved: true }; } };
  const r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'set_collage_photo', arguments: { item_id: 'i1', image_url: 'https://cdn.example.com/a.jpg' } } }, data) as { result: { isError?: boolean } };
  assert.equal(r.result.isError, undefined);
  assert.deepEqual(got[0], { itemId: 'i1', photoId: undefined, imageUrl: 'https://cdn.example.com/a.jpg' });
});
