// REMOVE WITH TRYON_BLIND_GRADING
// Unified try-on candidate provider interface so Gemini, Meta Muse, and future
// fallbacks (e.g. gemini-3-pro-image, OpenAI GPT Image 2.6) slot in cleanly.
import { costUsd, type GeminiUsage } from './gemini.ts';
import { readImageDimensions } from './image-dimensions.ts';
import { generateMetaImageEdit, selectMetaInputImages, type MetaInputImage } from './meta.ts';
import { OPENAI_MAX_INPUT_IMAGES, generateOpenAiImageEdit } from './openai-image.ts';
import type { TryonRequestPart } from './prompt-registry.ts';

export type TryonProviderName = 'gemini' | 'meta' | 'openai';

export interface TryonCandidateInput {
  provider: TryonProviderName;
  model: string;
  prompt: string;
  parts?: TryonRequestPart[];
  images: MetaInputImage[];
  apiKey?: string;
  safetyIdentifier?: string;
  quality?: string;
  fetchImpl?: typeof fetch;
}

export interface TryonCandidateResult {
  imageBuffer: Buffer;
  mimeType: string;
  width: number | null;
  height: number | null;
  usage: GeminiUsage;
  costUsd: number;
  latencyMs: number;
  droppedImages: string[];
}

/**
 * Shared wording naming each image by 1-based position so providers that take a
 * single prompt plus an ordered image list (e.g. Meta Muse, OpenAI GPT Image)
 * stay aligned with inline-labeled providers (Gemini).
 */
export function formatTryonPositionLine(images: Pick<MetaInputImage, 'role' | 'label'>[]): string {
  const refIndices: number[] = [];
  const pieces: string[] = [];
  images.forEach((img, idx) => {
    const pos = idx + 1;
    if (img.role === 'reference') refIndices.push(pos);
    else pieces.push(`Image ${pos}: ${img.label}.`);
  });
  const segments: string[] = [];
  if (refIndices.length === 1) segments.push(`Image ${refIndices[0]}: the person.`);
  else if (refIndices.length > 1) {
    segments.push(`Image ${refIndices[0]} to ${refIndices[refIndices.length - 1]}: the person.`);
  }
  segments.push(...pieces);
  return segments.join(' ');
}

export async function generateTryonCandidate(
  input: TryonCandidateInput,
): Promise<TryonCandidateResult> {
  if (input.provider === 'meta') {
    const { kept } = selectMetaInputImages(input.images);
    const posLine = formatTryonPositionLine(kept);
    const combinedPrompt = [posLine, input.prompt].filter(Boolean).join('\n\n');
    const res = await generateMetaImageEdit({
      model: input.model,
      prompt: combinedPrompt,
      images: input.images,
      size: '768x1024',
      apiKey: input.apiKey,
    });
    const dims = readImageDimensions(res.imageBuffer);
    return {
      imageBuffer: res.imageBuffer,
      mimeType: res.mimeType,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      usage: { inputTokens: 0, cachedTokens: 0, outputTokens: 0, thoughtTokens: 0, toolTokens: 0, searchQueries: 0 },
      costUsd: res.costUsd,
      latencyMs: res.latencyMs,
      droppedImages: res.droppedImages,
    };
  }

  if (input.provider === 'openai') {
    // OpenAI edits take at most 16 input images: keep reference photos first, then garments.
    const { kept, dropped } = selectMetaInputImages(input.images, OPENAI_MAX_INPUT_IMAGES);
    const posLine = formatTryonPositionLine(kept);
    const combinedPrompt = [posLine, input.prompt].filter(Boolean).join('\n\n');
    const res = await generateOpenAiImageEdit({
      model: input.model,
      prompt: combinedPrompt,
      images: kept,
      quality: input.quality,
      safetyIdentifier: input.safetyIdentifier,
      apiKey: input.apiKey,
      fetchImpl: input.fetchImpl,
    });
    const dims = readImageDimensions(res.imageBuffer);
    return {
      imageBuffer: res.imageBuffer,
      mimeType: res.mimeType,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      usage: {
        inputTokens: res.usage.inputTokens,
        cachedTokens: 0,
        outputTokens: res.usage.outputTokens,
        thoughtTokens: 0,
        toolTokens: 0,
        searchQueries: 0,
      },
      costUsd: res.costUsd,
      latencyMs: res.latencyMs,
      droppedImages: dropped.map((img) => img.label),
    };
  }

  const apiKey = (
    input.apiKey ??
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ??
    process.env.GEMINI_API_KEY ??
    ''
  ).trim();
  if (!apiKey) throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is not configured');

  const parts: TryonRequestPart[] =
    input.parts && input.parts.length > 0
      ? input.parts
      : [
          { text: [formatTryonPositionLine(input.images), input.prompt].filter(Boolean).join('\n\n') },
          ...input.images.map((img) => ({
            inline_data: { mime_type: img.mimeType, data: img.data },
          })),
        ];

  const t0 = Date.now();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
          imageConfig: { aspectRatio: '3:4' },
        },
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  const latencyMs = Date.now() - t0;

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini try-on API (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const usage: GeminiUsage = {
    inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
    cachedTokens: 0,
    outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
    thoughtTokens: json.usageMetadata?.thoughtsTokenCount ?? 0,
    toolTokens: 0,
    searchQueries: 0,
  };
  const imgPart = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!imgPart?.inlineData?.data) {
    throw new Error(`Gemini ${input.model} returned no image data`);
  }
  const imageBuffer = Buffer.from(imgPart.inlineData.data, 'base64');
  const dims = readImageDimensions(imageBuffer);
  return {
    imageBuffer,
    mimeType: imgPart.inlineData.mimeType || 'image/png',
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    usage,
    costUsd: costUsd(input.model, usage, false),
    latencyMs,
    droppedImages: [],
  };
}
