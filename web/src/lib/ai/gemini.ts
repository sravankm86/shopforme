// Thin Gemini REST client used by the AI jobs and by the eval harness.
// Why not @ai-sdk/google 1.x: it drops thoughtsTokenCount from usage (so billed
// "thinking" output went unlogged), and it sends the legacy googleSearchRetrieval
// tool to any model whose id lacks "gemini-2", which breaks Gemini 3 grounding.
import type { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

/** USD per 1M tokens, paid tier, <=200k prompt. Source: ai.google.dev/gemini-api/docs/pricing (read 2026-12-20). */
export const PRICES: Record<string, { in: number; out: number; cachedIn: number; searchPer1k: number; searchPerPrompt: boolean }> = {
  'gemini-2.5-pro': { in: 1.25, out: 10, cachedIn: 0.125, searchPer1k: 35, searchPerPrompt: true },
  'gemini-2.5-flash': { in: 0.3, out: 2.5, cachedIn: 0.03, searchPer1k: 35, searchPerPrompt: true },
  'gemini-2.5-flash-lite': { in: 0.1, out: 0.4, cachedIn: 0.01, searchPer1k: 35, searchPerPrompt: true },
  'gemini-3-flash-preview': { in: 0.5, out: 3, cachedIn: 0.05, searchPer1k: 14, searchPerPrompt: false },
  'gemini-3.1-flash-lite': { in: 0.25, out: 1.5, cachedIn: 0.025, searchPer1k: 14, searchPerPrompt: false },
  'gemini-3.5-flash': { in: 1.5, out: 9, cachedIn: 0.15, searchPer1k: 14, searchPerPrompt: false },
  'gemini-3.1-pro-preview': { in: 2, out: 12, cachedIn: 0.2, searchPer1k: 14, searchPerPrompt: false },
  'gemini-3.1-flash-image': { in: 0.5, out: 60, cachedIn: 0.05, searchPer1k: 14, searchPerPrompt: false },
  // REMOVE WITH TRYON_BLIND_GRADING: Nano Banana 3 (~$0.034 per 1K image; $30/1M output image tokens)
  'gemini-nano-banana-3': { in: 0.5, out: 30, cachedIn: 0.05, searchPer1k: 14, searchPerPrompt: false },
};

export interface GeminiUsage {
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number; // visible output only
  thoughtTokens: number; // billed as output
  toolTokens: number; // tool-use prompt tokens (search results), billed as input
  searchQueries: number;
}

export function emptyUsage(): GeminiUsage {
  return { inputTokens: 0, cachedTokens: 0, outputTokens: 0, thoughtTokens: 0, toolTokens: 0, searchQueries: 0 };
}

export function addUsage(a: GeminiUsage, b: GeminiUsage): GeminiUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    cachedTokens: a.cachedTokens + b.cachedTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    thoughtTokens: a.thoughtTokens + b.thoughtTokens,
    toolTokens: a.toolTokens + b.toolTokens,
    searchQueries: a.searchQueries + b.searchQueries,
  };
}

/** Estimated USD for one call. Search fee ignores the free daily allowance (worst case). */
export function costUsd(model: string, u: GeminiUsage, grounded = false): number {
  const known = PRICES[model];
  if (!known) {
    const msg = `[gemini] Unknown model "${model}" missing from PRICES; falling back to gemini-2.5-pro rates.`;
    if (process.env.STRICT_PRICING === '1') throw new Error(msg);
    console.warn(msg);
  }
  const p = known ?? PRICES['gemini-2.5-pro'];
  const freshIn = Math.max(0, u.inputTokens - u.cachedTokens) + u.toolTokens;
  let usd = (freshIn * p.in + u.cachedTokens * p.cachedIn + (u.outputTokens + u.thoughtTokens) * p.out) / 1e6;
  if (grounded) usd += ((p.searchPerPrompt ? 1 : Math.max(1, u.searchQueries)) * p.searchPer1k) / 1000;
  return usd;
}

export type Thinking =
  | { budget: number } // Gemini 2.5: 0 disables on Flash/Flash-Lite, Pro min 128
  | { level: 'minimal' | 'low' | 'medium' | 'high' } // Gemini 3+
  | undefined;

export interface CallOptions {
  model: string;
  system?: string;
  prompt: string;
  temperature?: number;
  thinking?: Thinking;
  search?: boolean;
  urlContext?: boolean;
  maxOutputTokens?: number;
  apiKey?: string;
  inlineImages?: { mimeType: string; data: string }[];
}

function cleanSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === '$schema' || k === 'default' || k === 'additionalProperties') continue;
    out[k] = cleanSchema(v);
  }
  return out;
}

export function toGeminiSchema(schema: z.ZodTypeAny): unknown {
  return cleanSchema(zodToJsonSchema(schema, { $refStrategy: 'none', target: 'jsonSchema7' }));
}

interface RawResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } }[] };
    finishReason?: string;
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
    };
  }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
    toolUsePromptTokenCount?: number;
  };
  promptFeedback?: { blockReason?: string };
}

export class GeminiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function post(model: string, body: unknown, apiKey: string): Promise<RawResponse> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return (await res.json()) as RawResponse;
      const text = await res.text();
      const err = new GeminiError(res.status, `Gemini ${model} ${res.status}: ${text.slice(0, 1500)}`);
      if (res.status !== 429 && res.status < 500) throw err;
      lastErr = err;
    } catch (e) {
      if (e instanceof GeminiError && e.status !== 429 && e.status < 500) throw e;
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function buildBody(opts: CallOptions, json?: unknown) {
  const generationConfig: Record<string, unknown> = {};
  if (opts.temperature !== undefined) generationConfig.temperature = opts.temperature;
  if (opts.maxOutputTokens) generationConfig.maxOutputTokens = opts.maxOutputTokens;
  if (opts.thinking && 'budget' in opts.thinking) generationConfig.thinkingConfig = { thinkingBudget: opts.thinking.budget };
  if (opts.thinking && 'level' in opts.thinking) generationConfig.thinkingConfig = { thinkingLevel: opts.thinking.level };
  if (json) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseJsonSchema = json;
  }
  const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [
    { text: opts.prompt },
    ...(opts.inlineImages ?? []).map((img) => ({
      inlineData: { mimeType: img.mimeType, data: img.data },
    })),
  ];
  const tools: Record<string, unknown>[] = [];
  if (opts.search) tools.push({ googleSearch: {} });
  if (opts.urlContext) tools.push({ urlContext: {} });
  return {
    ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
    contents: [{ role: 'user', parts }],
    generationConfig,
    ...(tools.length ? { tools } : {}),
  };
}

function usageOf(r: RawResponse): GeminiUsage {
  const m = r.usageMetadata ?? {};
  return {
    inputTokens: m.promptTokenCount ?? 0,
    cachedTokens: m.cachedContentTokenCount ?? 0,
    outputTokens: m.candidatesTokenCount ?? 0,
    thoughtTokens: m.thoughtsTokenCount ?? 0,
    toolTokens: m.toolUsePromptTokenCount ?? 0,
    searchQueries: r.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length ?? 0,
  };
}

function textOf(r: RawResponse): string {
  return (r.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
}

function key(opts: CallOptions): string {
  const k = opts.apiKey ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? process.env.GEMINI_API_KEY;
  if (!k) throw new Error('Gemini API key is not configured');
  return k;
}

export async function generateJson<T extends z.ZodTypeAny>(
  opts: CallOptions & { schema: T },
): Promise<{ object: z.infer<T>; usage: GeminiUsage; costUsd: number; raw: string }> {
  const raw = await post(opts.model, buildBody(opts, toGeminiSchema(opts.schema)), key(opts));
  const usage = usageOf(raw);
  const text = textOf(raw);
  const cost = costUsd(opts.model, usage, !!opts.search);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw Object.assign(new Error(`Gemini returned non-JSON (${raw.candidates?.[0]?.finishReason ?? raw.promptFeedback?.blockReason ?? 'unknown'})`), { usage, costUsd: cost });
  }
  const result = opts.schema.safeParse(parsed);
  if (!result.success) {
    throw Object.assign(new Error(`Gemini JSON failed schema: ${result.error.issues[0]?.message}`), { usage, costUsd: cost });
  }
  return { object: result.data, usage, costUsd: cost, raw: text };
}

export async function generateGroundedText(opts: CallOptions): Promise<{
  text: string;
  sources: { uri: string; title: string }[];
  usage: GeminiUsage;
  costUsd: number;
}> {
  const raw = await post(opts.model, buildBody({ ...opts, search: true }), key(opts));
  const usage = usageOf(raw);
  const sources = (raw.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
    .map((c) => ({ uri: c.web?.uri ?? '', title: c.web?.title ?? '' }))
    .filter((s) => s.uri);
  return { text: textOf(raw), sources, usage, costUsd: costUsd(opts.model, usage, true) };
}

export async function modelExists(model: string, apiKey?: string): Promise<boolean> {
  const res = await fetch(`${API}/${encodeURIComponent(model)}`, {
    headers: { 'x-goog-api-key': key({ model, prompt: '', apiKey }) },
  });
  return res.ok;
}
