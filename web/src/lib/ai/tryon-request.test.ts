import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTryonPartsByVersion, tryonFinalCheck } from './prompt-registry.ts';
import { selectMetaInputImages } from './meta.ts';
import { tryonImageGuide } from './tryon-history.ts';
import { museTryonRequest, tryonLayerNote, tryonPieceDesc } from './tryon-request.ts';

// The job's code before Dec 27, kept here to prove the shared builder gives the same prompt and photos.
function oldJob(o: { version: string; pieceDesc: string; layerNote: string; notes: string; specWear: string[]; history: string; fix: string; refs: number; garments: { category: string; brandName: string | null; name: string; has: boolean }[]; prev: string[] }) {
  const refInlineParts = Array.from({ length: o.refs }, (_, i) => ({ inline_data: { mime_type: 'image/jpeg', data: 'r' + i } }));
  const garmentInputs = o.garments.map((g, i) => ({ category: g.category, brandName: g.brandName, name: g.name, image: g.has ? { inline_data: { mime_type: 'image/png', data: 'g' + i } } : null }));
  const lastNotedPhotos = o.prev.map((layer, i) => ({ layer, mimeType: 'image/png', data: 'p' + i }));
  const metaTryon = buildTryonPartsByVersion(o.version, { pieceDesc: o.pieceDesc, layerNote: o.layerNote, stylingDirection: o.notes || null, wearDirection: o.specWear.length ? o.specWear.join('\n') : null, history: o.history || null, fixInstruction: o.fix, refImages: refInlineParts, garments: garmentInputs, prevImage: null });
  const firstText = metaTryon.parts.find((p): p is { text: string } => 'text' in p && typeof p.text === 'string')?.text ?? '';
  const flatPromptBase = [firstText, tryonFinalCheck(metaTryon.version, refInlineParts.length > 0, { wear: o.specWear.length > 0, history: !!o.history })].filter(Boolean).join('\n\n');
  const orderedImages = [
    ...refInlineParts.map((r, idx) => ({ role: 'reference' as const, label: `reference photo ${idx + 1}`, mimeType: r.inline_data.mime_type, data: r.inline_data.data })),
    ...garmentInputs.filter((g): g is typeof g & { image: { inline_data: { mime_type: string; data: string } } } => Boolean(g.image)).map((g) => ({ role: 'garment' as const, label: [g.category, g.brandName, g.name].filter(Boolean).join(' ').trim() || 'garment', mimeType: g.image.inline_data.mime_type, data: g.image.inline_data.data })),
    ...lastNotedPhotos.map((p) => ({ role: 'previous' as const, label: `previous attempt (${p.layer === 'Warm' ? 'with the warm layer' : 'without the warm layer'})`, mimeType: p.mimeType, data: p.data })),
  ];
  const keptImages = selectMetaInputImages(orderedImages).kept;
  const keptPrev = keptImages.filter((i) => i.role === 'previous');
  const guide = tryonImageGuide({ references: keptImages.filter((i) => i.role === 'reference').length, garments: keptImages.filter((i) => i.role === 'garment').length, previous: keptPrev.length, previousLayers: lastNotedPhotos.slice(0, keptPrev.length).map((p) => p.layer) });
  return { prompt: guide ? `${flatPromptBase}\n\n${guide}` : flatPromptBase, images: orderedImages.map((i) => `${i.role}|${i.label}|${i.data}`), v: keptPrev.length ? 'tryon-v2.5' : metaTryon.version };
}

const pieces = new Map([['a', { id: 'a', category: 'Shirts', brandName: 'Zara', color: 'Navy', name: 'Oxford shirt' }], ['b', { id: 'b', category: 'Pants', brandName: null, color: 'Khaki', name: 'Chinos' }], ['c', { id: 'c', category: 'Sweaters', brandName: 'J.Crew', color: 'Cream', name: 'Cardigan' }]]);

for (const [name, c] of Object.entries({
  plain: { refs: 3, prev: [] as string[], wear: [] as string[], history: '', fix: '', notes: '', warm: false, label: 'Base' },
  layered_with_history: { refs: 2, prev: ['Base', 'Warm'], wear: ['Cardigan: open'], history: '\nPast notes: face drifted', fix: '\nFIX: sleeves', notes: 'relaxed', warm: true, label: 'Warm' },
  no_refs_many_photos: { refs: 0, prev: ['Base'], wear: [], history: '', fix: '', notes: '', warm: true, label: 'Base' },
  over_the_limit: { refs: 3, prev: ['Base', 'Warm'], wear: [], history: 'h', fix: '', notes: '', warm: false, label: 'Base' },
})) {
  test(`the shared try-on builder matches the job's old prompt and photos: ${name}`, () => {
    const edges = [{ itemId: 'a', role: 'base' }, { itemId: 'b', role: 'base' }, ...(c.warm ? [{ itemId: 'c', role: 'warm' }] : [])];
    const garments = [...edges, ...(name === 'over_the_limit' ? Array.from({ length: 6 }, () => ({ itemId: 'a', role: 'base' })) : [])].map((e, i) => ({ category: pieces.get(e.itemId)!.category, brandName: pieces.get(e.itemId)!.brandName, name: pieces.get(e.itemId)!.name, has: i !== 1 }));
    const pieceDesc = tryonPieceDesc(edges, pieces);
    const layerNote = tryonLayerNote(c.warm, c.label, 'J.Crew Cream Cardigan', c.wear.length ? 'open' : null);
    for (const version of ['tryon-v2.2', 'tryon-v2.4']) {
      const old = oldJob({ version, pieceDesc, layerNote, notes: c.notes, specWear: c.wear, history: c.history, fix: c.fix, refs: c.refs, garments, prev: c.prev });
      const now = museTryonRequest({ version, pieceDesc, layerNote, stylingDirection: c.notes || null, wearLines: c.wear, history: c.history, fixInstruction: c.fix,
        refs: Array.from({ length: c.refs }, (_, i) => 'r' + i), garments: garments.map((g, i) => ({ category: g.category, brandName: g.brandName, name: g.name, src: g.has ? 'g' + i : null })), previous: c.prev.map((layer, i) => ({ layer, src: 'p' + i })) });
      assert.equal(now.prompt, old.prompt);
      assert.deepEqual(now.images.map((i) => `${i.role}|${i.label}|${i.src}`), old.images);
      assert.equal(now.version, old.v);
    }
  });
}

test('layer note and item lines read as before', () => {
  assert.equal(tryonLayerNote(false, 'Base', '', null), '');
  assert.match(tryonLayerNote(true, 'Base', 'x', null), /BASE LAYER outfit only/);
  assert.match(tryonLayerNote(true, 'Warm', '', null), /\(outer layer\) must be clearly visible, worn open or buttoned over the top/);
  assert.equal(tryonPieceDesc([{ itemId: 'b', role: 'base' }], pieces), '- Pants (base): Khaki Chinos');
});
