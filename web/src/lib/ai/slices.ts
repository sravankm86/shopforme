// Shared canonical slice tags used across production telemetry (recordAiOutput),
// synthetic evals (web/evals/manifest.ts), and harvested private eval cases (eval_cases).
// Pure module: no DB imports so node --test and eval scripts can import directly.

export interface SliceTagInput {
  job: string;
  occasion?: string | null;
  weather?: string | null;
  category?: string | null;
  layer?: string | null;
  priceCents?: number | null;
  priceBand?: string | null;
  patternType?: string | null;
  recommendation?: string | null;
}

export interface SliceTags {
  job: string;
  occasion: string | null;
  weather: string | null;
  category: string | null;
  layer: string | null;
  price_band: string | null;
  pattern_type: string | null;
  recommendation: string | null;
}

export const SLICE_DIMENSIONS = [
  'occasion',
  'weather',
  'category',
  'layer',
  'price_band',
  'pattern_type',
  'recommendation',
] as const;

export type SliceDimension = (typeof SLICE_DIMENSIONS)[number];

export function computePriceBand(priceCents: number | null | undefined): string {
  if (priceCents === null || priceCents === undefined || !Number.isFinite(priceCents)) return 'unknown';
  const dollars = priceCents / 100;
  if (dollars < 25) return '<$25';
  if (dollars < 50) return '$25-$50';
  if (dollars < 100) return '$50-$100';
  if (dollars < 200) return '$100-$200';
  return '$200+';
}

function norm(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Turns a production output or eval case into canonical slice tags:
 * { job, occasion, weather, category, layer, price_band, pattern_type, recommendation }.
 */
export function buildSliceTags(input: SliceTagInput): SliceTags {
  const pb = norm(input.priceBand) ?? (input.priceCents !== undefined ? computePriceBand(input.priceCents) : null);
  return {
    job: input.job.trim(),
    occasion: norm(input.occasion),
    weather: norm(input.weather),
    category: norm(input.category),
    layer: norm(input.layer),
    price_band: pb,
    pattern_type: norm(input.patternType),
    recommendation: norm(input.recommendation),
  };
}

export function inferPatternType(text: string | null | undefined): 'print' | 'plain' {
  if (!text) return 'plain';
  return /\b(stripe|striped|plaid|check|floral|print|printed|dot|polka|camo|tie[- ]?dye|graphic|logo|pattern|gingham|houndstooth|chevron|breton|motif|embroider|embroid|anchor|dino)\b/i.test(
    text,
  )
    ? 'print'
    : 'plain';
}

/** Stable string key for a single dimension slice, e.g. "judge_watchlist|category=Shirts". */
export function sliceDimensionKey(job: string, dim: SliceDimension, value: string): string {
  return `${job}|${dim}=${value}`;
}

/** Explodes a SliceTags object into all populated (dimension, value, key) entries. */
export function explodeSliceKeys(tags: SliceTags): { dimension: SliceDimension; value: string; key: string }[] {
  const out: { dimension: SliceDimension; value: string; key: string }[] = [];
  for (const dim of SLICE_DIMENSIONS) {
    const val = tags[dim];
    if (val) {
      out.push({ dimension: dim, value: val, key: sliceDimensionKey(tags.job, dim, val) });
    }
  }
  return out;
}
