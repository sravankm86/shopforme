import assert from 'node:assert/strict';
import test from 'node:test';
import { TriggerSchema,buildTriggerPayload,restoreTriggerFromPayload } from '../agent-trigger.ts';
import {
  buildTryonPartsByVersion,
  tryonLayerSpecs,
  tryonFinalCheck,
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
  assert.match(texts[0], /Copy small construction details exactly where they show: perforations and brogue lines on shoes, embroidery, buttons, collars\./);
  assert.match(texts[1], /^REFERENCE PHOTO 1 of 3:/);
  assert.match(texts[2], /^REFERENCE PHOTO 2 of 3:/);
  assert.match(texts[3], /^REFERENCE PHOTO 3 of 3:/);
  assert.match(texts[4], /^GARMENT PHOTO: Shirts Zara White Tee\. Use ONLY the clothing\./);
  assert.match(texts[5], /^PREVIOUS ATTEMPT: keep what is right/);
  assert.equal(texts[texts.length - 1], 'Final check: the face must match the reference photos. Nothing is shortened, lengthened or moved to show or hide another garment; a garment hidden as it would be when worn is fine.');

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

test('no references uses a pale mannequin, not a previous human image, in every prompt version',()=>{
 for(const version of ['tryon-v1','tryon-v2','tryon-v2.1']){
  const built=buildTryonPartsByVersion(version,{
   refImages:[],pieceDesc:'- Shirts (base): Floral polo',layerNote:'\nShow base layer only.',garments:[{category:'Shirts',name:'Floral polo',image:fakeImg('polo')}],prevImage:fakeImg('previous-human'),
  });
  const texts=built.parts.flatMap(p=>'text' in p?[p.text]:[]).join('\n');
  assert.match(texts,/pale skin-toned retail display mannequin/);
  assert.match(texts,/head to toe/);
  assert.match(texts,/Floral polo/);
  assert.match(texts,/Show base layer only/);
  assert.doesNotMatch(texts,/face must match the reference photos|Identity is the top priority/);
  assert.deepEqual(built.parts.filter(p=>'inline_data' in p),[fakeImg('polo')]);
  assert.match(tryonFinalCheck(built.version,false),/mannequin, not a living person/);
 }
});
test('even one reference photo selects the person, never the mannequin fallback',()=>{
 for(const version of ['tryon-v1','tryon-v2','tryon-v2.1'])for(const count of [1,2,3]){
  const refs=Array.from({length:count},(_,i)=>fakeImg('reference'+i));
  const built=buildTryonPartsByVersion(version,{refImages:refs,pieceDesc:'Shirt',garments:[{category:'Shirts',name:'Shirt',image:fakeImg('shirt')}]});
  const texts=built.parts.flatMap(p=>'text' in p?[p.text]:[]).join('\n');
  assert.match(texts,/exact person|same individual/);
  assert.doesNotMatch(texts,/pale skin-toned retail display mannequin/);
  assert.deepEqual(built.parts.filter(p=>'inline_data' in p),[...refs,fakeImg('shirt')]);
  assert.match(tryonFinalCheck(built.version,true),/face must match/);
 }
});

test('tryon-v2.3: "How it is worn" lines go into the prompt only when chosen', () => {
  const base = { pieceDesc: '- Shirts (base): RL White Oxford', refImages: [], garments: [] };
  const plain = buildTryonPartsByVersion('tryon-v2.1', base);
  assert.equal(plain.version, 'tryon-v2.1');
  assert.ok(!JSON.stringify(plain.parts).includes('How it is worn'));
  const worn = buildTryonPartsByVersion('tryon-v2.1', { ...base, wearDirection: 'RL White Oxford: sleeves rolled to the elbow, tucked in.' });
  assert.equal(worn.version, 'tryon-v2.3');
  const text = (worn.parts[0] as { text: string }).text;
  assert.match(text, /How it is worn \(follow exactly; do not add, remove or change any garment\):\nRL White Oxford: sleeves rolled to the elbow, tucked in\./);
});

test('tryon-v2.3: one-state rule and a final check on how it is worn', () => {
  const base = { pieceDesc: '- Shirts (base): Paisley tee', refImages: [], garments: [] };
  const worn = buildTryonPartsByVersion('tryon-v2.1', { ...base, wearDirection: 'Paisley tee: the whole hem left out.' });
  const all = JSON.stringify(worn.parts);
  assert.match(all, /Never mix two states on one garment, such as a partly tucked hem/);
  assert.match(tryonFinalCheck(worn.version, false), /mannequin, not a living person, exactly as it would be worn in real life\..* Each garment sits exactly as described under "How it is worn"/);
  assert.match(tryonFinalCheck(worn.version, true), /face the camera\..* Each garment sits exactly/);
  assert.doesNotMatch(tryonFinalCheck('tryon-v2.1', true), /How it is worn/);
});

test('as worn (Dec 23): every try-on says to dress the outfit as worn, never restyle to show an item', () => {
  for (const refs of [[], [fakeImg('r1')]]) {
    for (const version of ['tryon-v1', 'tryon-v2.1']) {
      const built = buildTryonPartsByVersion(version, { pieceDesc: '- Pants (base): Black jeans\n- Shoes (base): Tall boots', refImages: refs, garments: [] });
      const text = (built.parts[0] as { text: string }).text;
      assert.match(text, /exactly as it would be worn in real life, not as a display of every item/);
      assert.match(text, /Full-length trousers and jeans fall over the top of boots and shoes and cover the boot shaft/);
      assert.match(text, /ankle, cropped or culotte length stay that length/);
      assert.match(tryonFinalCheck(built.version, refs.length > 0), /Nothing is shortened, lengthened or moved to show or hide another garment/);
    }
  }
});

test('ankle-length trousers get their own length line next to their photo (Dec 31)', async () => {
  const { garmentLengthLine } = await import('./prompt-registry.ts');
  assert.match(garmentLengthLine({ category: 'Pants', name: 'Mid-Rise Polka Dot Ankle Relaxed Jeans' }), /ankle length/);
  assert.match(garmentLengthLine({ category: 'Pants', name: 'Cropped wide trousers' }), /above the top of any boot/);
  assert.equal(garmentLengthLine({ category: 'Pants', name: 'Suit Up Trouser (Regular)' }), '');
  assert.equal(garmentLengthLine({ category: 'Tops', name: 'Cropped tee' }), '');
  assert.equal(garmentLengthLine({ category: 'Shoes', name: 'Ankle boots' }), '');
});

test('Muse prompt carries the ankle length line in its main text (Dec 31)', async () => {
  const { museTryonRequest } = await import('./tryon-request.ts');
  const { PROMPT_VERSIONS: V } = await import('./telemetry-core.ts');
  const req = museTryonRequest({
    version: V.generate_tryon, pieceDesc: 'tee, jeans, boots', layerNote: '', stylingDirection: null, wearLines: [], history: '', fixInstruction: '', refs: [],
    garments: [
      { category: 'Pants', brandName: 'Zara', name: 'Polka Dot Ankle Relaxed Jeans', src: 'j' },
      { category: 'Shoes', brandName: null, name: 'Mid-Calf Boots', src: 'b' },
    ],
    previous: [],
  });
  assert.match(req.prompt, /Polka Dot Ankle Relaxed Jeans: ankle length; both hems end at the ankle bone/);
  assert.doesNotMatch(req.prompt, /Mid-Calf Boots: ankle length/);
});
