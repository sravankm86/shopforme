import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barScorePrompt, toBarScores, weakOutfits } from './bar-score.ts';
import { barLine, barScoresFrom, howClose } from '../../components/bar-view.ts';

test('weak outfits are retired, but never all of them', () => {
  assert.deepEqual(weakOutfits({ a: { s: 2, g: '' }, b: { s: 4, g: '' } }, ['a', 'b']), ['a']);
  assert.deepEqual(weakOutfits({ a: { s: 1, g: '' }, b: { s: 2, g: '' } }, ['a', 'b']), ['a']);
  assert.deepEqual(weakOutfits({ a: { s: 3, g: '' } }, ['a']), []);
  assert.deepEqual(weakOutfits({}, ['a']), []);
});

test('scores keep only outfits from this run and trim the gap', () => {
  const s = toBarScores({ scores: [{ id: 'a', comparable: true, score: 4, gap: ' Swap the sneakers  for loafers ' }, { id: 'x', comparable: true, score: 1, gap: 'n' }, { id: 'b', comparable: true, score: 5, gap: 'none' }] }, ['a', 'b']);
  assert.deepEqual(s, { a: { s: 4, g: 'Swap the sneakers for loafers' }, b: { s: 5, g: '' } });
});

test('the score prompt carries the bar and every new outfit', () => {
  const { prompt } = barScorePrompt([{ id: 'o1', occasion: 'Casual', items: ['Navy tee', 'Khaki chinos'] }], [{ occasion: 'Casual', loved: ['Linen shirt, cream trousers'], kept: [['Polo', 'Shorts']] }], 2);
  assert.match(prompt, /The bar for Casual/);
  assert.match(prompt, /- Linen shirt, cream trousers/);
  assert.match(prompt, /- Polo \+ Shorts/);
  assert.match(prompt, /The 2 attached photos are looks they love/);
  assert.match(prompt, /id o1 \(Casual\): Navy tee \+ Khaki chinos/);
});

test('How close reads the newest score and the most common gaps', () => {
  const runs = [{ id: 'r2', payload: { barScores: { a: { s: 4, g: 'Add loafers' } } } }, { id: 'r1', payload: { barScores: { a: { s: 2, g: 'old' }, b: { s: 3, g: 'Add loafers' }, c: { s: 3, g: 'A lighter shirt' } } } }] as never;
  const m = barScoresFrom(runs);
  assert.equal(m.get('a')!.s, 4);
  const hc = howClose([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], m)!;
  assert.equal(hc.best.id, 'a');
  assert.deepEqual(hc.gaps, ['Add loafers', 'A lighter shirt']);
  assert.equal(hc.count, 3);
  assert.equal(barLine('Casual', { s: 4, g: 'Add loafers.' }), 'Close to your Casual looks: 4 of 5. Add loafers.');
  assert.equal(howClose([{ id: 'z' }], m), null);
});

test('Dec 30: an outfit no look on the bar is like gets no score and is never retired', () => {
  const s = toBarScores({ scores: [{ id: 'a', comparable: false, score: 1, gap: 'Different style' }, { id: 'b', comparable: true, score: 2, gap: 'Darker jeans' }, { id: 'c', comparable: true, score: 4, gap: 'Loafers' }] }, ['a', 'b', 'c']);
  assert.equal(s.a, undefined);
  assert.deepEqual(weakOutfits(s, ['a', 'b', 'c']), ['b']);
  // Only outfits with nothing to compare against: none is retired.
  assert.deepEqual(weakOutfits(toBarScores({ scores: [{ id: 'a', comparable: false, score: 1, gap: '' }] }, ['a']), ['a']), []);
  const { prompt } = barScorePrompt([{ id: 'a', occasion: 'Outings', items: ['Tee'] }], [{ occasion: 'Outings', loved: ['Dressy blazer look'], kept: [] }], 0);
  assert.match(prompt, /a different style is not a low score/);
});
