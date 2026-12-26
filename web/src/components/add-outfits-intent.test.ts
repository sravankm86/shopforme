import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSlots, intentLine, nextOpenSlot, parseWords, saveAsIsSlots, setSlot } from './add-outfits.ts';

const base = { look: false, kept: [] as string[], open: 5, canSave: false, toBuyAsked: false, buyOn: false, rareOn: false, saved: 0, occasion: '' };

test('the line says what the stylist will do with what he gave it', () => {
  assert.equal(intentLine(base), null);
  assert.equal(intentLine({ ...base, look: true })?.text, 'Recreating this look with what you own.');
  assert.equal(intentLine({ ...base, look: true, buyOn: true })?.text, 'Recreating this look. If nothing you own fits, the stylist finds items to buy.');
  assert.equal(intentLine({ ...base, look: true, kept: ['White Oxford'], open: 4 })?.text, 'Recreating this look around your White Oxford.');
  assert.equal(intentLine({ ...base, kept: ['White Oxford', 'Navy Cords', 'Brown Wingtips'], open: 2 })?.text, 'Building around your White Oxford, Navy Cords and 1 more. The stylist fills the rest.');
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 0, canSave: true })?.text, 'Every tile is set. Save keeps this outfit as it is.');
  assert.equal(intentLine({ ...base, kept: ['A'], open: 4, rareOn: true })?.text, 'Building around your A. The stylist fills the rest. Unused items go first.');
});

test('items to buy need a look photo, and saved inspirations show only without one', () => {
  assert.equal(intentLine({ ...base, toBuyAsked: true })?.text, 'Items to buy need an inspiration photo. Tap Inspire to add one.');
  assert.equal(intentLine({ ...base, saved: 2, occasion: 'Outings' })?.text, 'Following your 2 saved inspirations for Outings.');
  assert.equal(intentLine({ ...base, saved: 1, kept: ['A'], open: 4 })?.text, 'Following your saved inspiration. Building around your A. The stylist fills the rest.');
  assert.equal(intentLine({ ...base, look: true, saved: 2 })?.text, 'Recreating this look with what you own.');
});

test('Save as is shows once a top and a bottom are set and something is still left to the stylist', () => {
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 3, canSave: true })?.saveAsIs, true);
  assert.equal(intentLine({ ...base, kept: ['A', 'B'], open: 0, canSave: true })?.saveAsIs, false);
  assert.equal(intentLine({ ...base, kept: ['A'], open: 4, canSave: false })?.saveAsIs, false);
  let s = setSlot(defaultSlots(), 'Top', { m: 'keep', id: 't' });
  s = setSlot(s, 'Bottom', { m: 'keep', id: 'b' });
  const saved = saveAsIsSlots(s);
  assert.deepEqual(saved.Layer, { m: 'out' });
  assert.deepEqual(saved.Shoes, { m: 'out' });
  assert.deepEqual(saved.Top, { m: 'keep', id: 't' });
});

test('Items moves to the next kind still left to the stylist', () => {
  let s = setSlot(defaultSlots(), 'Top', { m: 'keep', id: 't' });
  assert.equal(nextOpenSlot(s, 'Top'), 'Bottom');
  s = setSlot(s, 'Bottom', { m: 'keep', id: 'b' });
  s = setSlot(s, 'Layer', { m: 'out' });
  assert.equal(nextOpenSlot(s, 'Bottom'), 'Shoes');
  assert.equal(nextOpenSlot(s, 'Extras'), undefined);
});

test('words like "rarely worn" turn on unused items first for one Generate', () => {
  assert.equal(parseWords('something I have rarely worn', [], []).rare, true);
  assert.equal(parseWords('dressy, shirt untucked', [], []).rare, undefined);
});
