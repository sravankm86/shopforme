// REMOVE WITH TRYON_BLIND_GRADING
import assert from 'node:assert/strict';
import test from 'node:test';
import { costUsd, emptyUsage, PRICES } from './gemini.ts';
import { META_MAX_INPUT_IMAGES, MUSE_FLAT_COST_USD, isMetaImageModel, selectMetaInputImages } from './meta.ts';
import { formatTryonPositionLine } from './tryon-provider.ts';
import {
  buildOpenAiImageEditBody,
  generateOpenAiImageEdit,
  hashSafetyIdentifier,
  openaiImageCostUsd,
} from './openai-image.ts';
import {
  buildGradePersistenceRecords,
  computeTryonGradingSummary,
  getTryonGradePair,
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

  const summary = computeTryonGradingSummary({ sets, runsById, feedbackByOutputId, pair: ['nb3', 'muse'] });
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

test('try-on grading stays off after the Muse lock unless restarted', () => {
  const env = { TRYON_BLIND_GRADING: '1', OPENAI_API_KEY: 'oai-key', META_MODEL_API_KEY: 'meta-key' } as unknown as NodeJS.ProcessEnv;
  assert.equal(isTryonGradingKillSwitchOn(env), true);
  assert.equal(isTryonGradingAvailable(env), false);
  assert.equal(resolveTryonExecutionMode({ userGradingEnabled: true, env }), 'classic');
});

test('kill switch, missing pair keys, and toggle off fall back to classic mode', () => {
  assert.equal(isTryonGradingKillSwitchOn({} as unknown as NodeJS.ProcessEnv), false);
  // Default pair is gpt,muse — requires both OPENAI_API_KEY and META_MODEL_API_KEY
  assert.deepEqual(getTryonGradePair({} as unknown as NodeJS.ProcessEnv), ['gpt', 'muse']);
  assert.equal(isTryonGradingAvailable({ TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1', META_MODEL_API_KEY: 'meta-key' } as unknown as NodeJS.ProcessEnv), false);
  assert.equal(isTryonGradingAvailable({ TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1', OPENAI_API_KEY: 'oai-key' } as unknown as NodeJS.ProcessEnv), false);
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: true,
      env: { TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1', META_MODEL_API_KEY: 'meta-key' } as unknown as NodeJS.ProcessEnv,
    }),
    'classic',
  );
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: false,
      env: { TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1', OPENAI_API_KEY: 'oai-key', META_MODEL_API_KEY: 'meta-key' } as unknown as NodeJS.ProcessEnv,
    }),
    'classic',
  );
  assert.equal(
    resolveTryonExecutionMode({
      userGradingEnabled: true,
      env: { TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1', OPENAI_API_KEY: 'oai-key', META_MODEL_API_KEY: 'meta-key' } as unknown as NodeJS.ProcessEnv,
    }),
    'grading',
  );
  // Switching back to nb3,muse still works with Gemini + Meta keys
  assert.deepEqual(getTryonGradePair({ TRYON_GRADE_PAIR: 'nb3,muse' } as unknown as NodeJS.ProcessEnv), ['nb3', 'muse']);
  assert.equal(
    isTryonGradingAvailable({
      TRYON_BLIND_GRADING: '1', TRYON_GRADING_RESTART: '1',
      TRYON_GRADE_PAIR: 'nb3,muse',
      META_MODEL_API_KEY: 'meta-key',
      GOOGLE_GENERATIVE_AI_API_KEY: 'gem-key',
    } as unknown as NodeJS.ProcessEnv),
    true,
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

test('each model gets the complete layer plan exactly once for active pair', () => {
  const base = { layerLabel: 'Base' as const, items: ['shirt', 'pants'] };
  const warm = { layerLabel: 'Warm' as const, items: ['shirt', 'pants', 'coat'] };
  assert.deepEqual(gradingSlots([base, warm], ['gpt', 'muse']).map((s) => [s.modelKey, s.provider, s.spec.layerLabel]), [
    ['gpt', 'openai', 'Base'],
    ['muse', 'meta', 'Base'],
    ['gpt', 'openai', 'Warm'],
    ['muse', 'meta', 'Warm'],
  ]);
  assert.deepEqual(gradingSlots([base, warm], ['nb3', 'muse']).map((s) => [s.modelKey, s.provider, s.spec.layerLabel]), [
    ['nb3', 'gemini', 'Base'],
    ['muse', 'meta', 'Base'],
    ['nb3', 'gemini', 'Warm'],
    ['muse', 'meta', 'Warm'],
  ]);
  assert.equal(gradingSlots([base], ['gpt', 'muse']).length, 2);
});

test('OpenAI image provider builds request, omits input_fidelity, parses b64_json, computes usage cost, and retries only 5xx', async () => {
  const images = [
    { role: 'reference' as const, label: 'ref 1', mimeType: 'image/png', data: 'REF1' },
    { role: 'reference' as const, label: 'ref 2', mimeType: 'image/png', data: 'REF2' },
    { role: 'garment' as const, label: 'navy shirt', mimeType: 'image/jpeg', data: 'SHIRT' },
  ];
  const sid = hashSafetyIdentifier('hh-synthetic-123');
  assert.equal(sid.length, 64);

  const body = buildOpenAiImageEditBody({
    model: 'gpt-image-2.6-sunburst',
    prompt: `${formatTryonPositionLine(images)}\n\nDress person.`,
    images,
    quality: 'medium',
    safetyIdentifier: sid,
  });
  assert.equal(body.model, 'gpt-image-2.6-sunburst');
  assert.equal(body.size, '1024x1536');
  assert.equal(body.quality, 'medium');
  assert.equal(body.output_format, 'png');
  assert.equal(body.n, 1);
  assert.equal(body.safety_identifier, sid);
  assert.equal('input_fidelity' in body, false);
  assert.equal(body.images.length, 3);
  assert.equal(body.images[2].image_url, 'data:image/jpeg;base64,SHIRT');
  assert.match(body.prompt, /Image 1 to 2: the person\. Image 3: navy shirt\./);

  // Pricing: $5/1M text in, $8/1M image in, $30/1M image out
  const cost = openaiImageCostUsd({
    input_tokens_details: { text_tokens: 1000, image_tokens: 5000 },
    output_tokens: 1000,
  });
  // 0.005 + 0.040 + 0.030 = 0.075
  assert.equal(cost, 0.075);

  let calls = 0;
  const mockFetch = (async () => {
    calls += 1;
    if (calls === 1) return new Response('server error', { status: 502 });
    return new Response(
      JSON.stringify({
        data: [{ b64_json: Buffer.from('fake-png-bytes').toString('base64') }],
        usage: { input_tokens: 6000, input_tokens_details: { text_tokens: 1000, image_tokens: 5000 }, output_tokens: 1000 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  const res = await generateOpenAiImageEdit({
    prompt: body.prompt,
    images,
    apiKey: 'test-key',
    fetchImpl: mockFetch,
  });
  assert.equal(calls, 2);
  assert.equal(res.imageBuffer.toString('utf8'), 'fake-png-bytes');
  assert.equal(res.costUsd, 0.075);

  // 400 must NOT retry
  let badCalls = 0;
  await assert.rejects(
    generateOpenAiImageEdit({
      prompt: body.prompt,
      images,
      apiKey: 'test-key',
      fetchImpl: (async () => {
        badCalls += 1;
        return new Response('content policy violation', { status: 400 });
      }) as unknown as typeof fetch,
    }),
  );
  assert.equal(badCalls, 1);
});

test('summary splits current gpt,muse pair from earlier nb3,muse test without mixing Muse rows', () => {
  const sets: StoredGradingSet[] = [
    {
      id: 'old-1',
      outfitId: 'out-old',
      status: 'graded',
      createdAt: '2026-12-20T01:00:00Z',
      gradedAt: '2026-12-20T02:00:00Z',
      candidates: [
        { label: 'A', outputId: 'o1', mediaAssetId: 'm1', runId: 'r1', modelKey: 'nb3', grade: { label: 'A', face: 'Off', clothes: 'Close', overall: 2, chosen: false } },
        { label: 'B', outputId: 'o2', mediaAssetId: 'm2', runId: 'r2', modelKey: 'muse', grade: { label: 'B', face: 'Match', clothes: 'Match', overall: 5, chosen: true } },
      ],
    },
    {
      id: 'new-1',
      outfitId: 'out-new',
      status: 'graded',
      createdAt: '2026-12-21T01:00:00Z',
      gradedAt: '2026-12-21T02:00:00Z',
      candidates: [
        { label: 'A', outputId: 'o3', mediaAssetId: 'm3', runId: 'r3', modelKey: 'gpt', grade: { label: 'A', face: 'Match', clothes: 'Match', overall: 5, chosen: true } },
        { label: 'B', outputId: 'o4', mediaAssetId: 'm4', runId: 'r4', modelKey: 'muse', grade: { label: 'B', face: 'Close', clothes: 'Match', overall: 4, chosen: false } },
      ],
    },
  ];
  const runsById = new Map([
    ['r1', { id: 'r1', costUsd: 0.04, latencyMs: 4000, status: 'ok' }],
    ['r2', { id: 'r2', costUsd: 0.01, latencyMs: 3000, status: 'ok' }],
    ['r3', { id: 'r3', costUsd: 0.08, latencyMs: 9000, status: 'ok' }],
    ['r4', { id: 'r4', costUsd: 0.01, latencyMs: 3000, status: 'ok' }],
  ]);

  const summary = computeTryonGradingSummary({
    sets,
    runsById,
    feedbackByOutputId: new Map(),
    pair: ['gpt', 'muse'],
  });
  assert.equal(summary.current.pair, 'gpt,muse');
  assert.equal(summary.current.totalOutfitsGraded, 1);
  assert.equal(summary.current.models.find((m) => m.modelKey === 'gpt')?.pickedAsBestRate, 100);
  // Muse's row in current counts ONLY sets graded against GPT (0 wins, 1 set)
  assert.equal(summary.current.models.find((m) => m.modelKey === 'muse')?.setsGraded, 1);
  assert.equal(summary.current.models.find((m) => m.modelKey === 'muse')?.pickedAsBestRate, 0);

  assert.equal(summary.earlier.length, 1);
  assert.equal(summary.earlier[0].pair, 'nb3,muse');
  assert.equal(summary.earlier[0].title, 'Nano Banana 3 vs Muse Image 2');
  assert.equal(summary.earlier[0].models.find((m) => m.modelKey === 'muse')?.pickedAsBestRate, 100);
});

test('layered grading selects one per layer, preserves blind labels, and publishes a full set', () => {
  const candidates: StoredGradingCandidate[] = [
    { label: 'A', modelKey: 'gpt', layer: 'Base', compositionDigest: 'digest', outputId: 'oa', mediaAssetId: 'ma', runId: 'ra' },
    { label: 'B', modelKey: 'muse', layer: 'Warm', compositionDigest: 'digest', outputId: 'ob', mediaAssetId: 'mb', runId: 'rb' },
    { label: 'C', modelKey: 'muse', layer: 'Base', compositionDigest: 'digest', outputId: 'oc', mediaAssetId: 'mc', runId: 'rc' },
    { label: 'D', modelKey: 'gpt', layer: 'Warm', compositionDigest: 'digest', outputId: 'od', mediaAssetId: 'md', runId: 'rd', failed: true },
  ];
  const grades = candidates.map((c) => ({ label: c.label, face: c.failed ? null : 'Match', clothes: c.failed ? null : 'Match', overall: c.failed ? null : 4, chosen: ['B', 'C'].includes(c.label) }));
  const result = validateGradesSubmission(grades, candidates);
  assert.ok(result.ok);
  assert.deepEqual(result.winners.map((c) => c.label), ['B', 'C']);
  assert.deepEqual(publishableGradingWinners(result.winners, true, 'digest').map((c) => c.mediaAssetId), ['mb', 'mc']);
  assert.deepEqual(publishableGradingWinners(result.winners, true, 'changed'), []);
  assert.deepEqual(publishableGradingWinners([result.winner], true, 'digest'), []);
  assert.equal(validateGradesSubmission(grades.map((g) => ({ ...g, chosen: g.label === 'B' })), candidates).ok, false);
  const client = toClientOpenGradingSet({ id: 's', status: 'open', outfitId: 'o', candidates, createdAt: '' });
  assert.equal(client.candidates[0].layer, 'Base');
  assert.doesNotMatch(JSON.stringify(client), /modelKey|nb3|muse|gpt|openai|compositionDigest/i);
});

test('legacy warm-only sets save grades without publishing incomplete gallery', () => {
  const candidate: StoredGradingCandidate = { label: 'A', modelKey: 'nb3', outputId: 'o', mediaAssetId: 'm', runId: 'r' };
  const check = validateGradesSubmission([{ label: 'A', face: 'Match', clothes: 'Close', overall: 4, chosen: true }], [candidate]);
  assert.ok(check.ok);
  assert.deepEqual(publishableGradingWinners(check.winners, true, 'digest'), []);
});

test('summarizeProviderError pulls the provider message and hides keys', async () => {
  const { summarizeProviderError } = await import('./tryon-grading.ts');
  assert.equal(summarizeProviderError(null), 'No reason was recorded.');
  const msg = summarizeProviderError(
    'OpenAI image API (403): {"error":{"message":"Your organization must be verified to use the model.","type":"invalid_request_error","code":"organization_not_verified"}}',
  );
  assert.equal(msg, 'OpenAI image API (403): Your organization must be verified to use the model. (organization_not_verified)');
  assert.equal(summarizeProviderError('Incorrect API key provided: sk-proj-abcdefghijklmnop'), 'Incorrect API key provided: [key]');
  assert.ok(summarizeProviderError('x'.repeat(400)).length <= 300);
});

test('GPT Image candidates send at most 16 images, reference photos first', async () => {
  const { generateTryonCandidate } = await import('./tryon-provider.ts');
  const images = [
    ...Array.from({ length: 3 }, (_, i) => ({ role: 'reference' as const, label: `ref ${i}`, mimeType: 'image/jpeg', data: 'AAAA' })),
    ...Array.from({ length: 15 }, (_, i) => ({ role: 'garment' as const, label: `item ${i}`, mimeType: 'image/jpeg', data: 'AAAA' })),
  ];
  let sent: { images: unknown[] } | null = null;
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ data: [{ b64_json: 'AAAA' }], usage: { input_tokens: 10, output_tokens: 20 } }), { status: 200 });
  }) as unknown as typeof fetch;
  const res = await generateTryonCandidate({ provider: 'openai', model: 'gpt-image-2.6-sunburst', prompt: 'p', images, apiKey: 'test', fetchImpl });
  assert.equal(sent!.images.length, 16);
  assert.deepEqual(res.droppedImages, ['item 13', 'item 14']);
});

test('tryon-v2.1 asks every model to face the camera; tryon-v2 is unchanged', async () => {
  const { buildTryonPartsByVersion, tryonFinalCheck, TRYON_POSE_INSTRUCTION } = await import('./prompt-registry.ts');
  const input = { pieceDesc: 'shirt', refImages: [{ inline_data: { mime_type: 'image/png', data: 'reference' } }], garments: [] };
  const v21 = buildTryonPartsByVersion('tryon-v2.1', input);
  const first = (v21.parts[0] as { text: string }).text;
  assert.equal(v21.version, 'tryon-v2.1');
  assert.ok(first.includes(TRYON_POSE_INSTRUCTION));
  assert.match(tryonFinalCheck('tryon-v2.1'), /face the camera/);
  const v2 = buildTryonPartsByVersion('tryon-v2', input);
  assert.equal(v2.version, 'tryon-v2');
  assert.ok(!(v2.parts[0] as { text: string }).text.includes('facing the camera'));
});

test('Muse image models route to Meta for the production try-on', () => {
  assert.equal(isMetaImageModel('muse-image-2.0'), true);
  assert.equal(isMetaImageModel('gemini-3.1-flash-image'), false);
  assert.equal(isMetaImageModel('gpt-image-2.6-sunburst'), false);
});
