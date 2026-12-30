// Unified try-on candidate provider interface so Gemini, Meta Muse, and future
// fallbacks (e.g. gemini-3-pro-image) slot in cleanly.
import { costUsd, type GeminiUsage } from './gemini.ts';
import { readImageDimensions } from './image-dimensions.ts';
import { generateMetaImageEdit, selectMetaInputImages, type MetaInputImage } from './meta.ts';
import type { TryonRequestPart } from './prompt-registry.ts';

export type TryonProviderName = 'gemini' | 'meta';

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

/** A provider's error as one short line, with any key hidden. */
export function summarizeProviderError(error: string | null | undefined): string {
  if (!error) return 'No reason was recorded.';
  let text = error;
  // Pull the message out of a JSON error body when there is one.
  const jsonStart = text.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart)) as { error?: { message?: string; code?: string; type?: string } };
      const e = parsed.error;
      if (e?.message) {
        text = `${text.slice(0, jsonStart).trim()} ${e.message}${e.code ? ` (${e.code})` : e.type ? ` (${e.type})` : ''}`.trim();
      }
    } catch {
      // keep the raw text
    }
  }
  text = text.replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{8,}/g, '[key]').replace(/Bearer\s+\S+/gi, 'Bearer [key]');
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
