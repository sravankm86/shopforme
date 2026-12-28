import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShortcutKey, readShortcutKey, sharedLink, shortcutStamp, shortcutState, withoutStamp, newStamp } from './shortcut-key.ts';
import { signToken } from './mcp/tokens.ts';

const S = 'test-secret';
const U = '11111111-2222-4333-8444-555555555555';

test('a key names its profile and stamp, with or without Bearer', () => {
  const key = makeShortcutKey(U, 'stamp1', S);
  assert.ok(key.startsWith('sfm_'));
  assert.deepEqual(readShortcutKey('Bearer ' + key, S), { userId: U, nonce: 'stamp1' });
  assert.deepEqual(readShortcutKey(key, S), { userId: U, nonce: 'stamp1' });
  assert.deepEqual(readShortcutKey('  bearer ' + key + ' ', S), { userId: U, nonce: 'stamp1' });
});

test('a changed, foreign or other-kind key is refused', () => {
  const key = makeShortcutKey(U, 'stamp1', S);
  assert.equal(readShortcutKey('Bearer ' + key, 'other-secret'), null);
  assert.equal(readShortcutKey('Bearer ' + key.slice(0, -2) + 'xx', S), null);
  assert.equal(readShortcutKey('Bearer sfm_' + signToken({ k: 'access', u: U, n: 'stamp1' }, S), S), null);
  assert.equal(readShortcutKey('Bearer ' + key.slice(4), S), null);
  assert.equal(readShortcutKey('Bearer some-household-token', S), null);
  assert.equal(readShortcutKey('', S), null);
  assert.equal(readShortcutKey(null, S), null);
});

test('the stamp lives in the profile; state never shows it', () => {
  const st = newStamp(new Date('2026-12-28T00:00:00Z'));
  assert.ok(st.nonce.length >= 16);
  assert.notEqual(newStamp().nonce, newStamp().nonce);
  const profile = { stylist: { preferUnused: true }, shortcut: st };
  assert.deepEqual(shortcutStamp(profile), st);
  assert.deepEqual(shortcutState(profile), { on: true, since: '2026-12-28T00:00:00.000Z' });
  assert.deepEqual(shortcutState({}), { on: false });
  assert.equal(shortcutStamp({ shortcut: { nonce: '' , since: 'x' } }), null);
  assert.deepEqual(withoutStamp(profile), { stylist: { preferUnused: true } });
  assert.deepEqual(withoutStamp({ a: 1 }), { a: 1 });
});

test('shared text sends the link it holds', () => {
  assert.deepEqual(sharedLink('https://www.example.com/p/123?c=blue'), { url: 'https://www.example.com/p/123?c=blue' });
  assert.deepEqual(sharedLink('Look at this jacket https://shop.example.com/j/9'), { url: 'https://shop.example.com/j/9', text: 'Look at this jacket' });
  assert.deepEqual(sharedLink('  navy chore coat  '), { text: 'navy chore coat' });
  assert.deepEqual(sharedLink('   '), {});
});
