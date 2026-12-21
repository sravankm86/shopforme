// REMOVE WITH OUTFIT_COMPARE_MODELS
// Meta Model API (Muse Spark) structured-JSON client for the blind outfit model test.
import type { z } from 'zod';
import { toGeminiSchema, type GeminiUsage } from './gemini.ts';

export const META_CHAT_COMPLETIONS_URL = 'https://api.meta.ai/v1/chat/completions';

/** Standard-mode prices per 1M tokens (dev.meta.ai pricing, read Dec 21, 2026). Never use the
 *  -contributor variants: they let Meta train on the household's data. */
export const MUSE_SPARK_PRICES: Record<string, { in: number; cachedIn: number; out: number }> = {
  'muse-spark-1.3': { in: 1.25, cachedIn: 0.15, out: 4.25 },
  'muse-spark-1.2': { in: 1.25, cachedIn: 0.15, out: 4.25 },
};

export function isMetaTextModel(model: string): boolean {
  return /^muse-spark-/i.test(model.trim());
}

export interface MetaChatUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

/** Map Meta's OpenAI-style usage onto the app's usage shape (reasoning counts as thinking). */
export function metaUsageToGemini(u?: MetaChatUsage | null): GeminiUsage {
  const prompt = u?.prompt_tokens ?? 0;
  const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
  const completion = u?.completion_tokens ?? 0;
  const reasoning = Math.min(u?.completion_tokens_details?.reasoning_tokens ?? 0, completion);
  return {
    inputTokens: prompt,
    cachedTokens: cached,
    outputTokens: completion - reasoning,
    thoughtTokens: reasoning,
    toolTokens: 0,
    searchQueries: 0,
  };
}

export function metaTextCostUsd(model: string, usage: GeminiUsage): number {
  const p = MUSE_SPARK_PRICES[model.trim()] ?? MUSE_SPARK_PRICES['muse-spark-1.3'];
  const uncached = Math.max(0, usage.inputTokens - usage.cachedTokens);
  const cost =
    (uncached / 1e6) * p.in + (usage.cachedTokens / 1e6) * p.cachedIn + ((usage.outputTokens + usage.thoughtTokens) / 1e6) * p.out;
  return Math.round(cost * 1e6) / 1e6;
}

export function buildMetaJsonBody(input: { model: string; system?: string; prompt: string; schema: z.ZodTypeAny }) {
  return {
    model: input.model,
    messages: [
      ...(input.system ? [{ role: 'system', content: input.system }] : []),
      { role: 'user', content: input.prompt },
    ],
    // Output is always constrained to the schema; strict:false avoids strict-subset rejections.
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'result', schema: toGeminiSchema(input.schema), strict: false },
    },
  };
}

export async function generateMetaJson<T extends z.ZodTypeAny>(opts: {
  model: string;
  system?: string;
  prompt: string;
  schema: T;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<{ object: z.infer<T>; usage: GeminiUsage; costUsd: number; raw: string }> {
  const apiKey = (opts.apiKey ?? process.env.META_MODEL_API_KEY ?? '').trim();
  if (!apiKey) throw new Error('META_MODEL_API_KEY is not configured');
  if (/-contributor$/i.test(opts.model)) throw new Error('Contributor models are not allowed: they train on user data.');
  const fetchFn = opts.fetchImpl ?? fetch;
  const body = JSON.stringify(buildMetaJsonBody(opts));

  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res: Response;
    try {
      res = await fetchFn(META_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 180_000),
      });
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < 2) continue;
      throw lastErr;
    }
    if (!res.ok) {
      const text = await res.text();
      lastErr = new Error(`Meta text API (${res.status}): ${text.slice(0, 400)}`);
      if (res.status >= 500 && attempt < 2) continue;
      throw lastErr;
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: MetaChatUsage };
    const text = json.choices?.[0]?.message?.content ?? '';
    const usage = metaUsageToGemini(json.usage);
    const costUsd = metaTextCostUsd(opts.model, usage);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw Object.assign(new Error('Muse returned non-JSON'), { usage, costUsd });
    }
    const result = opts.schema.safeParse(parsed);
    if (!result.success) {
      throw Object.assign(new Error(`Muse JSON failed schema: ${result.error.issues[0]?.message}`), { usage, costUsd });
    }
    return { object: result.data, usage, costUsd, raw: text };
  }
  throw lastErr ?? new Error('Meta text call failed');
}
