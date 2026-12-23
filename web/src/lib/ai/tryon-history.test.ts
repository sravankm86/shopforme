import assert from 'node:assert/strict';
import test from 'node:test';
import { notedTryonAttempts, tryonHistoryBlock } from './tryon-history.ts';
import { buildTryonPartsByVersion, tryonFinalCheck } from './prompt-registry.ts';

const run = (min: number, snap: Record<string, unknown>) => ({
  createdAt: new Date(Date.UTC(2026, 11, 22, 21, 0) + min * 60_000),
  inputSnapshot: { outfitId: 'o1', pieces: [{ name: 'Paisley tee' }, { name: 'Rum shorts' }], ...snap },
});

test('only attempts with a note or tag count, last 3 kept, oldest first', () => {
  const rows = [
    run(0, { fixNote: 'face the camera' }),
    run(10, {}),
    run(20, { fixNote: 'no front tuck' }),
    run(30, { fixTags: ['Wrong fit'] }),
    run(40, { fixNote: '   ' }),
    run(50, { fixNote: 'shorts above the knee' }),
  ];
  const got = notedTryonAttempts(rows, 3);
  assert.deepEqual(got.map((a) => a.note || a.tags.join()), ['no front tuck', 'Wrong fit', 'shorts above the knee']);
});

test('one redo across two photos counts once', () => {
  const rows = [
    run(0, { fixNote: 'untuck it', layer: 'Base', wear: ['Paisley tee: hem out.'] }),
    run(1, { fixNote: 'untuck it', layer: 'Warm', wear: ['Paisley tee: hem out.'] }),
    run(30, { fixNote: 'untuck it', layer: 'Base' }),
  ];
  const got = notedTryonAttempts(rows, 3);
  assert.equal(got.length, 2);
  assert.deepEqual(got[0].layers, ['Base', 'Warm']);
});

test('history block lists garments, wear and notes, newest marked, and says newest wins', () => {
  const block = tryonHistoryBlock(
    notedTryonAttempts([
      run(0, { fixNote: 'tuck it in', wear: ['Paisley tee: tucked.'] }),
      run(20, { fixNote: 'leave it untucked', fixTags: ['Wrong tuck'], layer: 'Base' }),
    ]),
  );
  assert.match(block, /EARLIER ATTEMPTS ON THIS OUTFIT/);
  assert.match(block, /newest one wins/);
  assert.match(block, /Attempt 1: garments then: Paisley tee, Rum shorts\. worn then: Paisley tee: tucked\. person's note: "tuck it in"/);
  assert.match(block, /Attempt 2, newest \(base photo\):.*issues flagged: Wrong tuck\..*"leave it untucked"/);
  assert.equal(tryonHistoryBlock([]), '');
});

test('tryon-v2.4: history goes into the prompt and the final check', () => {
  const base = { pieceDesc: '- Shirts (base): Paisley tee', refImages: [], garments: [] };
  const history = tryonHistoryBlock(notedTryonAttempts([run(0, { fixNote: 'no front tuck' })]));
  const built = buildTryonPartsByVersion('tryon-v2.1', { ...base, history, fixInstruction: '\n\nFIX INSTRUCTIONS: face left' });
  assert.equal(built.version, 'tryon-v2.4');
  const text = (built.parts[0] as { text: string }).text;
  assert.ok(text.indexOf('EARLIER ATTEMPTS') < text.indexOf('FIX INSTRUCTIONS'));
  assert.match(tryonFinalCheck(built.version, true, { history: true }), /notes on earlier attempts are followed, the newest winning/);
  const plain = buildTryonPartsByVersion('tryon-v2.1', base);
  assert.equal(plain.version, 'tryon-v2.1');
  assert.doesNotMatch(JSON.stringify(plain.parts), /EARLIER ATTEMPTS/);
});
