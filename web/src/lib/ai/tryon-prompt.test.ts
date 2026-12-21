import assert from 'node:assert/strict';
import test from 'node:test';
import { TriggerSchema,buildTriggerPayload,restoreTriggerFromPayload } from '../agent-trigger.ts';
import {
  buildTryonPartsByVersion,
  tryonLayerSpecs,
  type TryonInlineImage,
} from './prompt-registry.ts';
import { PROMPT_VERSIONS } from './telemetry-core.ts';

const fakeImg = (tag: string): TryonInlineImage => ({
  inline_data: { mime_type: 'image/png', data: tag },
});

test('PROMPT_VERSIONS.generate_tryon is bumped to tryon-v2.1 (face the camera)', () => {
  assert.equal(PROMPT_VERSIONS.generate_tryon, 'tryon-v2.1');
});

test('tryon-v2 interleaves labels before every image, puts identity rules first, and closes with face check', () => {
  const built = buildTryonPartsByVersion('tryon-v2', {
    pieceDesc: '- Shirts (base): Zara White Tee',
    refImages: [fakeImg('r1'), fakeImg('r2'), fakeImg('r3')],
    garments: [
      { category: 'Shirts', brandName: 'Zara', name: 'White Tee', image: fakeImg('g1') },
      { category: 'Pants', brandName: 'Gap', name: 'Jeans', image: null },
    ],
    prevImage: fakeImg('prev'),
  });

  assert.equal(built.version, 'tryon-v2');
  const texts = built.parts.filter((p): p is { text: string } => 'text' in p).map((p) => p.text);
  assert.match(texts[0], /Identity is the top priority/);
  assert.match(texts[0], /Never take a face or body from a garment photo/);
  assert.match(texts[0], /If garments and identity conflict/);
  assert.match(texts[0], /Copy small construction details exactly: perforations and brogue lines on shoes, embroidery, buttons, collars\./);
  assert.match(texts[1], /^REFERENCE PHOTO 1 of 3:/);
  assert.match(texts[2], /^REFERENCE PHOTO 2 of 3:/);
  assert.match(texts[3], /^REFERENCE PHOTO 3 of 3:/);
  assert.match(texts[4], /^GARMENT PHOTO: Shirts Zara White Tee\. Use ONLY the clothing\./);
  assert.match(texts[5], /^PREVIOUS ATTEMPT: keep what is right/);
  assert.equal(texts[texts.length - 1], 'Final check: the face must match the reference photos.');

  // Garment without image is skipped; exact alternating label -> image sequence
  assert.equal(built.parts.length, 1 + 3 * 2 + 1 * 2 + 1 * 2 + 1);
  assert.deepEqual(built.parts[built.parts.length - 2], fakeImg('prev'));
});

test('tryon-v1 preserves legacy unlabeled ordering for canary comparisons', () => {
  const built = buildTryonPartsByVersion('tryon-v1', {
    pieceDesc: '- Shirts (base): Zara White Tee',
    refImages: [fakeImg('r1'), fakeImg('r2'), fakeImg('r3')],
    garments: [{ category: 'Shirts', brandName: 'Zara', name: 'White Tee', image: fakeImg('g1') }],
  });

  assert.equal(built.version, 'tryon-v1');
  assert.equal(built.parts.length, 5);
  assert.ok('text' in built.parts[0]);
  assert.deepEqual(built.parts[1], fakeImg('r1'));
  assert.deepEqual(built.parts[4], fakeImg('g1'));
});

test('initial and fix generation both plan base and full warm variants',()=>{
  const base={role:'base',id:'shirt'},warm={role:'warm',id:'cardigan'};
  assert.deepEqual(tryonLayerSpecs([base,warm]),[
    {layerLabel:'Base',sortOrder:0,layerEdges:[base]},
    {layerLabel:'Warm',sortOrder:1,layerEdges:[warm,base]},
  ]);
  assert.deepEqual(tryonLayerSpecs([base]),[{layerLabel:'Base',sortOrder:0,layerEdges:[base]}]);
});

test('TriggerSchema accepts optional layer for generate_tryon', () => {
  const base = TriggerSchema.safeParse({
    userId: '00000000-0000-4000-8000-000000000001',
    job: 'generate_tryon',
    outfitId: '00000000-0000-4000-8000-000000000002',
    layer: 'Base',
  });
  assert.ok(base.success);
  assert.equal(base.data.layer, 'Base');
  const invalid = TriggerSchema.safeParse({
    userId: '00000000-0000-4000-8000-000000000001',
    job: 'generate_tryon',
    outfitId: '00000000-0000-4000-8000-000000000002',
    layer: 'Outer',
  });
  assert.equal(invalid.success, false);
});

test('retry preserves the try-on feedback and selected previous image',()=>{
  const userId='00000000-0000-4000-8000-000000000001',outfitId='00000000-0000-4000-8000-000000000002',parentMediaAssetId='00000000-0000-4000-8000-000000000003';
  const data=TriggerSchema.parse({userId,outfitId,job:'generate_tryon',fixNote:'Roll the sleeves',fixTags:['Fit'],parentMediaAssetId});
  const restored=restoreTriggerFromPayload({userId,outfitId,job:'generate_tryon',retryRunId:'00000000-0000-4000-8000-000000000004'},buildTriggerPayload(data));
  assert.ok(restored.success);
  assert.equal(restored.data.fixNote,'Roll the sleeves');
  assert.deepEqual(restored.data.fixTags,['Fit']);
  assert.equal(restored.data.parentMediaAssetId,parentMediaAssetId);
});
