// REMOVE WITH TRYON_BLIND_GRADING
// OpenAI GPT Image 2.6 edits client for temporary blind try-on grading.
import { createHash } from 'node:crypto';
import type { MetaInputImage } from './meta.ts';

export const OPENAI_IMAGES_EDITS_URL = 'https://api.openai.com/v1/images/edits';
export const DEFAULT_GPT_IMAGE_MODEL = 'gpt-image-2.6-sunburst';
export const OPENAI_IMAGE_SIZE = '1024x1536';
export const OPENAI_DEFAULT_QUALITY = 'medium';
/** OpenAI's images/edits accepts up to 16 input images per standard edit. */
export const OPENAI_MAX_INPUT_IMAGES = 16;

// Pricing per 1M tokens (OpenAI GPT Image 2.6 docs, Dec 2026)
export const OPENAI_TEXT_INPUT_PER_1M = 5;
export const OPENAI_IMAGE_INPUT_PER_1M = 8;
export const OPENAI_IMAGE_OUTPUT_PER_1M = 30;

export interface OpenAiImageUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  input_tokens_details?: {
    text_tokens?: number;
    image_tokens?: number;
  };
}

export interface OpenAiImageEditResult {
  imageBuffer: Buffer;
  mimeType: string;
  usage: {
    inputTokens: number;
    textInputTokens: number;
    imageInputTokens: number;
    outputTokens: number;
  };
  costUsd: number;
  latencyMs: number;
}

export function hashSafetyIdentifier(householdId: string): string {
  return createHash('sha256').update(householdId).digest('hex').slice(0, 128);
}

export function openaiImageCostUsd(usage?: OpenAiImageUsage | null): number {
  if (!usage) return 0;
  const textIn = usage.input_tokens_details?.text_tokens ?? 0;
  const imageIn = usage.input_tokens_details?.image_tokens ?? 0;
  const fallbackIn = !usage.input_tokens_details && usage.input_tokens ? usage.input_tokens : 0;
  const out = usage.output_tokens ?? 0;
  const cost =
    ((textIn + fallbackIn) / 1_000_000) * OPENAI_TEXT_INPUT_PER_1M +
    (imageIn / 1_000_000) * OPENAI_IMAGE_INPUT_PER_1M +
    (out / 1_000_000) * OPENAI_IMAGE_OUTPUT_PER_1M;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function buildOpenAiImageEditBody(input: {
  model: string;
  prompt: string;
  images: MetaInputImage[];
  size?: string;
  quality?: string;
  safetyIdentifier?: string;
}) {
  return {
    model: input.model,
    prompt: input.prompt,
    images: input.images.map((img) => ({
      image_url: `data:${img.mimeType};base64,${img.data}`,
    })),
    size: input.size ?? OPENAI_IMAGE_SIZE,
    quality: input.quality ?? OPENAI_DEFAULT_QUALITY,
    output_format: 'png' as const,
    n: 1 as const,
    ...(input.safetyIdentifier ? { safety_identifier: input.safetyIdentifier.slice(0, 128) } : {}),
  };
}

export async function generateOpenAiImageEdit(input: {
  model?: string;
  prompt: string;
  images: MetaInputImage[];
  size?: string;
  quality?: string;
  safetyIdentifier?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<OpenAiImageEditResult> {
  const apiKey = (input.apiKey ?? process.env.OPENAI_API_KEY ?? '').trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');

  const model = (input.model ?? process.env.TRYON_GRADE_MODEL_GPT ?? DEFAULT_GPT_IMAGE_MODEL).trim();
  const quality = (input.quality ?? process.env.TRYON_GPT_QUALITY ?? OPENAI_DEFAULT_QUALITY).trim();
  const body = buildOpenAiImageEditBody({
    model,
    prompt: input.prompt,
    images: input.images,
    size: input.size ?? OPENAI_IMAGE_SIZE,
    quality,
    safetyIdentifier: input.safetyIdentifier,
  });

  const fetchFn = input.fetchImpl ?? fetch;
  const maxAttempts = 2; // Retry once on 5xx or timeout only.
  let lastError: Error | null = null;
  const t0 = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(OPENAI_IMAGES_EDITS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });

      if (!res.ok) {
        const errText = await res.text();
        const err = new Error(`OpenAI image API (${res.status}): ${errText.slice(0, 240)}`);
        if (res.status >= 500 && attempt < maxAttempts) {
          lastError = err;
          continue;
        }
        throw err;
      }

      const json = (await res.json()) as {
        data?: { b64_json?: string }[];
        usage?: OpenAiImageUsage;
      };
      const b64 = json.data?.[0]?.b64_json;
      if (!b64) {
        throw new Error(`OpenAI ${model} returned no b64_json image data`);
      }

      const textIn = json.usage?.input_tokens_details?.text_tokens ?? 0;
      const imageIn = json.usage?.input_tokens_details?.image_tokens ?? 0;
      const inputTokens = json.usage?.input_tokens ?? textIn + imageIn;
      const outputTokens = json.usage?.output_tokens ?? 0;

      return {
        imageBuffer: Buffer.from(b64, 'base64'),
        mimeType: 'image/png',
        usage: {
          inputTokens,
          textInputTokens: textIn,
          imageInputTokens: imageIn,
          outputTokens,
        },
        costUsd: openaiImageCostUsd(json.usage),
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      const isTimeout = e.name === 'TimeoutError' || e.name === 'AbortError' || /timeout|aborted/i.test(e.message);
      if (isTimeout && attempt < maxAttempts) {
        lastError = e;
        continue;
      }
      throw e;
    }
  }

  throw lastError ?? new Error('OpenAI image edit failed');
}
