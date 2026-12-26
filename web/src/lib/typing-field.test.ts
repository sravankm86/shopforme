import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isTypingField } from './typing-field.ts';

const el = (tagName: string, type?: string, isContentEditable = false) => ({ tagName, getAttribute: (n: string) => (n === 'type' ? type ?? null : null), isContentEditable });

test('text boxes count; switches, checkboxes and buttons do not (Dec 26)', () => {
  assert.equal(isTypingField(el('TEXTAREA')), true);
  assert.equal(isTypingField(el('INPUT')), true);
  assert.equal(isTypingField(el('INPUT', 'search')), true);
  assert.equal(isTypingField(el('INPUT', 'checkbox')), false);
  assert.equal(isTypingField(el('INPUT', 'range')), false);
  assert.equal(isTypingField(el('BUTTON')), false);
  assert.equal(isTypingField(el('DIV', undefined, true)), true);
});

test('the app keeps a focused box in view above the keyboard, and Edit outfit has a try-on Note', () => {
  const app = readFileSync(new URL('../components/WardrobeApp.tsx', import.meta.url), 'utf8');
  assert.match(app, /addEventListener\('focusin',focus\)/);
  assert.match(app, /scrollIntoView\(\{block:'nearest'/);
  const forms = readFileSync(new URL('../components/StylistForms.tsx', import.meta.url), 'utf8');
  assert.match(forms, /aria-label="Try-on note"/);
  assert.match(forms, /fixNote:tryonNote\.trim\(\)/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.stylist input,\.stylist textarea\{scroll-margin:16px\}/);
});

test('Add outfits keeps the sketch intro while only words are typed (Dec 26)', () => {
  const add = readFileSync(new URL('../components/AddOutfits.tsx', import.meta.url), 'utf8');
  const line = add.split('\n').find((l) => /const blank=/.test(l)) ?? '';
  assert.doesNotMatch(line, /words/);
  assert.match(line, /photos\.length/);
});
