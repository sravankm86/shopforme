// REMOVE WITH OUTFIT_COMPARE_MODELS
import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { buildMetaJsonBody, generateMetaJson, isMetaTextModel, metaTextCostUsd, metaUsageToGemini } from './meta-text.ts';

const Schema = z.object({ looks: z.array(z.object({ name: z.string() })) });

test('isMetaTextModel matches Muse Spark only', () => {
  assert.equal(isMetaTextModel('muse-spark-1.3'), true);
  assert.equal(isMetaTextModel('gemini-3.5-flash'), false);
  assert.equal(isMetaTextModel('muse-image-2.0'), false);
});

test('request uses json_schema structured output with system and user messages', () => {
  const body = buildMetaJsonBody({ model: 'muse-spark-1.3', system: 'sys', prompt: 'p', schema: Schema });
  assert.equal(body.response_format.type, 'json_schema');
  assert.equal(body.response_format.json_schema.strict, false);
  assert.deepEqual(body.messages.map((m) => m.role), ['system', 'user']);
});

test('cost counts reasoning as output at Muse Spark prices', () => {
  const usage = metaUsageToGemini({ prompt_tokens: 8000, completion_tokens: 3000, completion_tokens_details: { reasoning_tokens: 2000 } });
  assert.equal(usage.thoughtTokens, 2000);
  assert.equal(usage.outputTokens, 1000);
  // 8000 * 1.25/1e6 + 3000 * 4.25/1e6 = 0.01 + 0.01275
  assert.equal(metaTextCostUsd('muse-spark-1.3', usage), 0.02275);
});

test('generateMetaJson parses and validates the reply, and refuses contributor models', async () => {
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '{"looks":[{"name":"A"}]}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 })) as unknown as typeof fetch;
  const r = await generateMetaJson({ model: 'muse-spark-1.3', prompt: 'p', schema: Schema, apiKey: 'k', fetchImpl });
  assert.equal(r.object.looks[0].name, 'A');
  await assert.rejects(generateMetaJson({ model: 'muse-spark-1.3-contributor', prompt: 'p', schema: Schema, apiKey: 'k', fetchImpl }));
});
