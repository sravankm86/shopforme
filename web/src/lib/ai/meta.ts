// Meta Muse image client: the production try-on model since Dec 21 (Muse Image 2).
// Meta Model API image edit provider for Muse Image 2 (`muse-image-2.0`).
// Server-only: META_MODEL_API_KEY is never logged or exposed to the client.

export const META_IMAGES_EDITS_URL = 'https://api.meta.ai/v1/images/edits';
export const META_DEFAULT_MUSE_MODEL = 'muse-image-2.0';
export const META_MAX_INPUT_IMAGES = 10;

/** Reported Muse Image price: flat $0.01 per generated image; input and failed images unbilled. */
export const MUSE_FLAT_COST_USD = 0.01;

export interface MetaInputImage {
  role: 'reference' | 'garment' | 'previous';
  label: string;
  mimeType: string;
  data: string; // base64
}

export interface MetaEditResult {
  imageBuffer: Buffer;
  mimeType: string;
  costUsd: number;
  latencyMs: number;
  droppedImages: string[];
}

export class MetaImageError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Enforce Meta's 10-image input cap: always preserve reference photos first,
 * then garment photos in priority order (warm layer is already ordered first),
 * then any previous attempt image if space remains.
 */
/** True for Meta Muse image models (e.g. muse-image-2.0), which the try-on job sends to Meta. */
export function isMetaImageModel(model: string): boolean {
  return /^muse-image-/.test(model.trim());
}

export function selectMetaInputImages(
  images: MetaInputImage[],
  max = META_MAX_INPUT_IMAGES,
): { kept: MetaInputImage[]; dropped: MetaInputImage[] } {
  if (images.length <= max) return { kept: images, dropped: [] };

  const refs = images.filter((i) => i.role === 'reference');
  const garments = images.filter((i) => i.role === 'garment');
  const prevs = images.filter((i) => i.role === 'previous');

  const kept: MetaInputImage[] = [];
  const dropped: MetaInputImage[] = [];

  for (const img of [...refs, ...garments, ...prevs]) {
    if (kept.length < max) kept.push(img);
    else dropped.push(img);
  }
  return { kept, dropped };
}

function parseMetaErrorCode(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as { error?: { code?: string; type?: string } };
    return parsed.error?.code ?? parsed.error?.type ?? null;
  } catch {
    if (text.includes('content_policy_violation')) return 'content_policy_violation';
    return null;
  }
}

/**
 * Calls POST https://api.meta.ai/v1/images/edits with up to 10 ordered input images.
 * Retries once on 5xx or timeout only; 4xx (including content_policy_violation) fails immediately.
 */
export async function generateMetaImageEdit(input: {
  model: string;
  prompt: string;
  images: MetaInputImage[];
  size?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<MetaEditResult> {
  const apiKey = (input.apiKey ?? process.env.META_MODEL_API_KEY ?? '').trim();
  if (!apiKey) throw new MetaImageError(401, 'META_MODEL_API_KEY is not configured');

  const { kept, dropped } = selectMetaInputImages(input.images, META_MAX_INPUT_IMAGES);
  const fetchFn = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 120_000;

  const body = JSON.stringify({
    model: input.model,
    prompt: input.prompt,
    images: kept.map((img) => ({
      image_url: `data:${img.mimeType};base64,${img.data}`,
    })),
    n: 1,
    size: input.size ?? '768x1024',
    response_format: 'b64_json',
    output_format: 'png',
  });

  const t0 = Date.now();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchFn(META_IMAGES_EDITS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { b64_json?: string; mime_type?: string }[] };
        const first = json.data?.[0];
        if (!first?.b64_json) {
          throw new MetaImageError(502, 'Meta Model API returned no image data');
        }
        return {
          imageBuffer: Buffer.from(first.b64_json, 'base64'),
          mimeType: first.mime_type || 'image/png',
          costUsd: MUSE_FLAT_COST_USD,
          latencyMs: Date.now() - t0,
          droppedImages: dropped.map((d) => d.label),
        };
      }
      const errText = await res.text();
      const code = parseMetaErrorCode(errText);
      const err = new MetaImageError(
        res.status,
        `Meta image API (${res.status}${code ? ` ${code}` : ''}): ${errText.slice(0, 240)}`,
        code,
      );
      if (res.status < 500 || attempt === 1) throw err;
      lastErr = err;
    } catch (err) {
      if (err instanceof MetaImageError && err.status < 500) throw err;
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      if (attempt === 1 || (!isTimeout && !(err instanceof MetaImageError))) throw err;
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
