// REMOVE WITH TRYON_BLIND_GRADING
import assert from 'node:assert/strict';
import test from 'node:test';
import { costUsd, emptyUsage, PRICES } from './gemini.ts';
import { META_MAX_INPUT_IMAGES, MUSE_FLAT_COST_USD, selectMetaInputImages } from './meta.ts';
import { formatTryonPositionLine } from './tryon-provider.ts';
import {
  buildGradePersistenceRecords,
  computeTryonGradingSummary,
  isTryonGradingAvailable,
  isTryonGradingKillSwitchOn,
  resolveTryonExecutionMode,
  shuffleAndLabelCandidates,
  toClientOpenGradingSet,
  validateGradesSubmission,
  gradingSlots,
  publishableGradingWinners,
  type StoredGradingCandidate,
  type StoredGradingSet,
} from './tryon-grading.ts';

test('blind client payload never leaks modelKey, model names, runId, cost, or latency', () => {
  const labeled = shuffleAndLabelCandidates(
    [
      { outputId: 'o1', mediaAssetId: 'm1', runId: 'r1', modelKey: 'nb3' },
      { outputId: 'o2', mediaAssetId: 'm2', runId: 'r2', modelKey: 'nb3' },
      { outputId: 'o3', mediaAssetId: 'm3', runId: 'r3', modelKey: 'muse' },
      { outputId: 'o4', mediaAssetId: 'm4', runId: 'r4', modelKey: 'muse' },
    ],
    () => 0.42,
  );
  assert.deepEqual(
    labeled.map((c) => c.label),
    ['A', 'B', 'C', 'D'],
  );

  const client = toClientOpenGradingSet({
    id: 'set-1',
    outfitId: 'outfit-1',
    status: 'open',
    candidates: labeled,
    createdAt: '2026-12-21T00:00:00.000Z',
  });
  const json = JSON.stringify(client);
  assert.doesNotMatch(json, /modelKey|nb3|muse|nano-banana|runId|outputId|cost|latency/i);
  assert.deepEqual(Object.keys(client.candidates[0]).sort(), ['failed', 'imageUrl', 'label', 'mediaAssetId']);
});

test('validateGradesSubmission requires all 3 grades per image and exactly one heart', () => {
  const candidates: StoredGradingCandidate[] = [
    { label: 'A', outputId: 'o1', mediaAssetId: 'm1', runId: 'r1', modelKey: 'nb3' },
    { label: 'B', outputId: 'o2', mediaAssetId: 'm2', runId: 'r2', modelKey: 'muse' },
    { label: 'C', outputId: 'o3', mediaAssetId: null, runId: 'r3', modelKey: 'muse', failed: true },
    { label: 'D', outputId: 'o4', mediaAssetId: 'm4', runId: 'r4', modelKey: 'nb3' },
  ];

  // Missing D
  const missing = validateGradesSubmission(
    [
      { label: 'A', face: 'Match', clothes: 'Match', overall: 5, chosen: true },
      { label: 'B', face: 'Close', clothes: 'Match', overall: 3, chosen: false },
    ],
    candidates,
  );
  assert.equal(missing.ok, false);

  // Two hearts
  const twoHearts = validateGradesSubmission(
    [
      { label: 'A', face: 'Match', clothes: 'Match', overall: 5, chosen: true },
      { label: 'B', face: 'Close', clothes: 'Match', overall: 3, chosen: true },
      { label: 'D', face: 'Off', clothes: 'Close', overall: 2, chosen: false },
    ],
    candidates,
  );
  assert.equal(twoHearts.ok, false);

  // Zero hearts
  const noHeart = validateGradesSubmission(
    [
      { label: 'A', face: 'Match', clothes: 'Match', overall: 5, chosen: false },
      { label: 'B', face: 'Close', clothes: 'Match', overall: 3, chosen: false },
      { label: 'D', face: 'Off', clothes: 'Close', overall: 2, chosen: false },
    ],
    candidates,
  );
  assert.equal(noHeart.ok, false);

  // Valid submission skips failed candidate C
  const valid = validateGradesSubmission(
    [
      { label: 'A', face: 'Match', clothes: 'Match', overall: 5, note: 'Great face', chosen: true },
      { label: 'B', face: 'Close', clothes: 'Match', overall: 3, chosen: false },
      { label: 'D', face: 'Off', clothes: 'Close', overall: 2, chosen: false },
    ],
    candidates,
  );
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.winner.mediaAssetId, 'm1');
});

test('buildGradePersistenceRecords emits feedback_events, eval_cases, and eval_results shapes', () => {
  const rec = buildGradePersistenceRecords({
    setId: 'set-1',
    candidate: { label: 'A', outputId: 'o1', mediaAssetId: 'm1', runId: 'r1', modelKey: 'nb3' },
    grade: { label: 'A', face: 'Match', clothes: 'Match', overall: 4, note: 'Sharp collar', chosen: true },
    promptVersion: 'tryon-v2',
    modelName: 'gemini-nano-banana-3',
    inputSnapshot: { refPhotoIds: ['r1', 'r2', 'r3'], garmentMediaIds: ['g1'] },
    tokens: { inputTokens: 1000, outputTokens: 1120, thinkingTokens: 0 },
    costUsd: 0.0341,
    latencyMs: 4200,
    hasWarmLayer: true,
  });

  assert.equal(rec.feedbackEvent.event, 'graded');
  assert.equal(rec.feedbackEvent.newValue.chosen, true);
  assert.equal(rec.feedbackEvent.newValue.gradingSetId, 'set-1');
  assert.equal(rec.evalCase.sourceKind, 'blind_grade');
  assert.equal(rec.evalCase.status, 'approved');
  assert.equal(rec.evalCase.sliceTags.modelKey, 'nb3');
  assert.equal(rec.evalCase.sliceTags.hasWarmLayer, true);
  assert.equal(rec.evalResult.passed, true);
  assert.equal(rec.evalResult.score, '0.8000');
  assert.deepEqual(rec.evalResult.dimensionScores, { face: 'Match', clothes: 'Match' });
  assert.equal(rec.evalResult.runGroupId, 'set-1');
});

test('computeTryonGradingSummary computes accurate per-model rates, averages, costs, and sorted notes', () => {
  const sets: StoredGradingSet[] = [
    {
      id: 'set-1',
      outfitId: 'out-1',
      status: 'graded',
      createdAt: '2026-12-21T01:00:00Z',
      gradedAt: '2026-12-21T02:00:00Z',
      candidates: [
        { label: 'A', outputId: 'o1', mediaAssetId: 'm1', runId: 'r1', modelKey: 'nb3' },
        { label: 'B', outputId: 'o2', mediaAssetId: 'm2', runId: 'r2', modelKey: 'nb3' },
        { label: 'C', outputId: 'o3', mediaAssetId: 'm3', runId: 'r3', modelKey: 'muse' },
        { label: 'D', outputId: 'o4', mediaAssetId: null, runId: 'r4', modelKey: 'muse', failed: true },
      ],
    },
  ];
  const runsById = new Map([
    ['r1', { id: 'r1', costUsd: 0.04, latencyMs: 5000, status: 'ok' }],
    ['r2', { id: 'r2', costUsd: 0.04, latencyMs: 7000, status: 'ok' }],
    ['r3', { id: 'r3', costUsd: 0.01, latencyMs: 3000, status: 'ok' }],
  ]);
  const feedbackByOutputId = new Map([
    ['o1', { outputId: 'o1', newValue: { face: 'Match', clothes: 'Match', overall: 5, note: 'Spot on', chosen: true }, createdAt: '2026-12-21T02:00:00Z' }],
    ['o2', { outputId: 'o2', newValue: { face: 'Close', clothes: 'Match', overall: 4, note: '', chosen: false }, createdAt: '2026-12-21T02:00:00Z' }],
    ['o3', { outputId: 'o3', newValue: { face: 'Off', clothes: 'Close', overall: 2, note: 'Wrong face', chosen: false }, createdAt: '2026-12-21T02:01:00Z' }],
  ]);

  const summary = computeTryonGradingSummary({ sets, runsById, feedbackByOutputId });
  assert.equal(summary.totalOutfitsGraded, 1);
  assert.equal(summary.totalImagesGraded, 3);
  const nb3 = summary.models.find((m) => m.modelKey === 'nb3')!;
  const muse = summary.models.find((m) => m.modelKey === 'muse')!;
  assert.equal(nb3.faceMatchRate, 50);
  assert.equal(nb3.clothesMatchRate, 100);
  assert.equal(nb3.avgOverall, 4.5);
  assert.equal(nb3.pickedAsBestRate, 100);
  assert.equal(nb3.failedGenerations, 0);
  assert.equal(nb3.avgCostPerImage, 0.04);
  assert.equal(nb3.avgSecondsPerImage, 6);
  assert.equal(muse.faceMatchRate, 0);
  assert.equal(muse.failedGenerations, 1);
  assert.equal(muse.avgCostPerImage, 0.01);
  assert.equal(muse.avgSecondsPerImage, 3);
  assert.equal(summary.notes.length, 2);
});

test('kill switch, missing META_MODEL_API_KEY, and toggle off fall back to classic mode', () => {
  assert.equal(isTryonGradingKillSwitchOn({} as unknown as NodeJS.ProcessEnv), false);
  assert.equal(isTryonGradingAvailable({ TRYON_BLIND_GRADING: '1' } as unknown as NodeJS.ProcessEnv), false);
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: true,
      env: { TRYON_BLIND_GRADING: '1' } as unknown as NodeJS.ProcessEnv,
    }),
    'classic',
  );
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: false,
      env: { TRYON_BLIND_GRADING: '1', META_MODEL_API_KEY: 'test-key' } as unknown as NodeJS.ProcessEnv,
    }),
    'classic',
  );
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: true,
      env: { TRYON_BLIND_GRADING: '1', META_MODEL_API_KEY: 'test-key' } as unknown as NodeJS.ProcessEnv,
    }),
    'grading',
  );
});

test('pricing, Muse 10-image cap, and shared position wording', () => {
  assert.ok(PRICES['gemini-nano-banana-3']);
  assert.equal(MUSE_FLAT_COST_USD, 0.01);
  const nb3Cost = costUsd('gemini-nano-banana-3', { ...emptyUsage(), inputTokens: 2000, outputTokens: 1120 });
  assert.ok(Math.abs(nb3Cost - 0.0346) < 1e-6);

  const many = [
    ...Array.from({ length: 3 }, (_, i) => ({ role: 'reference' as const, label: `ref ${i + 1}`, mimeType: 'image/png', data: 'x' })),
    ...Array.from({ length: 9 }, (_, i) => ({ role: 'garment' as const, label: `garment ${i + 1}`, mimeType: 'image/png', data: 'x' })),
    { role: 'previous' as const, label: 'previous attempt', mimeType: 'image/png', data: 'x' },
  ];
  const { kept, dropped } = selectMetaInputImages(many, META_MAX_INPUT_IMAGES);
  assert.equal(kept.length, 10);
  assert.equal(kept.filter((i) => i.role === 'reference').length, 3);
  assert.equal(dropped.length, 3);

  const pos = formatTryonPositionLine(kept.slice(0, 5));
  assert.equal(pos, 'Image 1 to 3: the person. Image 4: garment 1. Image 5: garment 2.');
});

test('each model gets the complete layer plan exactly once',()=>{
 const base={layerLabel:'Base' as const,items:['shirt','pants']},warm={layerLabel:'Warm' as const,items:['shirt','pants','coat']};
 assert.deepEqual(gradingSlots([base,warm]).map(s=>[s.modelKey,s.spec.layerLabel,s.spec.items]),[
  ['nb3','Base',base.items],['muse','Base',base.items],['nb3','Warm',warm.items],['muse','Warm',warm.items],
 ]);
 assert.equal(gradingSlots([base]).length,2);
});
test('layered grading selects one per layer, preserves blind labels, and publishes a full set',()=>{
 const candidates:StoredGradingCandidate[]=[
  {label:'A',modelKey:'nb3',layer:'Base',compositionDigest:'digest',outputId:'oa',mediaAssetId:'ma',runId:'ra'},
  {label:'B',modelKey:'muse',layer:'Warm',compositionDigest:'digest',outputId:'ob',mediaAssetId:'mb',runId:'rb'},
  {label:'C',modelKey:'muse',layer:'Base',compositionDigest:'digest',outputId:'oc',mediaAssetId:'mc',runId:'rc'},
  {label:'D',modelKey:'nb3',layer:'Warm',compositionDigest:'digest',outputId:'od',mediaAssetId:'md',runId:'rd',failed:true},
 ];
 const grades=candidates.map(c=>({label:c.label,face:c.failed?null:'Match',clothes:c.failed?null:'Match',overall:c.failed?null:4,chosen:['B','C'].includes(c.label)}));
 const result=validateGradesSubmission(grades,candidates);
 assert.ok(result.ok);
 assert.deepEqual(result.winners.map(c=>c.label),['B','C']);
 assert.deepEqual(publishableGradingWinners(result.winners,true,'digest').map(c=>c.mediaAssetId),['mb','mc']);
 assert.deepEqual(publishableGradingWinners(result.winners,true,'changed'),[]);
 assert.deepEqual(publishableGradingWinners([result.winner],true,'digest'),[]);
 assert.equal(validateGradesSubmission(grades.map(g=>({...g,chosen:g.label==='B'})),candidates).ok,false);
 const client=toClientOpenGradingSet({id:'s',status:'open',outfitId:'o',candidates,createdAt:''});
 assert.equal(client.candidates[0].layer,'Base');
 assert.doesNotMatch(JSON.stringify(client),/modelKey|nb3|muse|compositionDigest/);
});
test('legacy warm-only sets save grades without publishing incomplete gallery',()=>{
 const candidate:StoredGradingCandidate={label:'A',modelKey:'nb3',outputId:'o',mediaAssetId:'m',runId:'r'};
 const check=validateGradesSubmission([{label:'A',face:'Match',clothes:'Close',overall:4,chosen:true}],[candidate]);
 assert.ok(check.ok);
 assert.deepEqual(publishableGradingWinners(check.winners,true,'digest'),[]);
});
